"""Wanga VFX Studio — Unreal Engine 5 Live MCP Bridge (127.0.0.1:47701).

Run inside Unreal Engine's Python Editor Console (`py WangaMcpBridge.py`) or register
as an Editor Startup Script. Receives newline-delimited JSON-RPC 2.0 commands from
`wanga mcp` / `wanga bridge unreal ...`.

Socket accept/read/write and all file work (writing `.wfx.json`/`.usf` files, copying
baked PNG maps) run on background threads. The Slate post-tick callback only drains
prepared jobs and runs Unreal API calls on the game thread, so a slow client or a large
map push never stalls the editor UI. Each connection buffers partial lines and answers
every newline-delimited request in order (pipelined requests are supported).

Methods: ping, push_effect, push_material, set_param, trigger_event.
"""

import argparse
import json
import os
import queue
import shutil
import socket
import threading
import time
import traceback

try:
    import unreal
except ImportError:
    unreal = None

def _resolve_endpoint() -> tuple:
    """WANGA_BRIDGE_UNREAL_ADDR (loopback host:port) wins over WANGA_BRIDGE_UNREAL_PORT."""
    host = "127.0.0.1"
    port = 47701
    port_env = os.environ.get("WANGA_BRIDGE_UNREAL_PORT", "").strip()
    if port_env.isdigit() and 0 < int(port_env) <= 65535:
        port = int(port_env)
    addr = os.environ.get("WANGA_BRIDGE_UNREAL_ADDR", "").strip()
    if addr:
        if addr.startswith("["):
            host_part, _, port_part = addr.partition("]")
            host_part = host_part[1:]
            port_part = port_part.lstrip(":")
        else:
            host_part, _, port_part = addr.rpartition(":")
        if host_part.strip().lower() in ("127.0.0.1", "localhost", "::1") and port_part.isdigit() and 0 < int(port_part) <= 65535:
            return host, int(port_part)
        print(f"[WangaMCP] Ignoring WANGA_BRIDGE_UNREAL_ADDR '{addr}' (loopback 127.0.0.1:port only)", flush=True)
    return host, port


HOST, PORT = _resolve_endpoint()
_MAX_REQUEST_BYTES = 8 * 1024 * 1024
_SHADER_EXTS = ("wgsl", "frag", "glsl", "hlsl", "shader", "usf", "gdshader", "mjs", "js")
_PLAYBACK_EVENTS = ("play", "pause", "toggle", "stop", "restart", "seek", "prewarm", "loop", "set_loop", "tier", "set_tier")
_REPLY_TIMEOUT_SECONDS = 30.0

_SERVER = None
_TICK_HANDLE = None
_PROJECT_DIR_OVERRIDE = None
_PROJECT_DIR = None
_ENGINE_VERSION = "offline-python"
_STOP = threading.Event()
_ACCEPT_THREAD = None
_JOBS = queue.Queue()
_WARNINGS = queue.Queue()


class _RpcError(Exception):
    def __init__(self, message: str, code: int = -32000):
        super().__init__(message)
        self.code = code


class _Job:
    __slots__ = ("req_id", "method", "args", "reply", "done")

    def __init__(self, req_id, method: str, args: dict):
        self.req_id = req_id
        self.method = method
        self.args = args
        self.reply = ""
        self.done = threading.Event()


def _project_dir() -> str:
    if _PROJECT_DIR:
        return _PROJECT_DIR
    if _PROJECT_DIR_OVERRIDE:
        return _PROJECT_DIR_OVERRIDE
    if unreal is not None:
        return os.fspath(unreal.Paths.project_dir())
    return os.getcwd()


def _safe_id(raw) -> str:
    if raw is None or (isinstance(raw, str) and not raw.strip()):
        raise _RpcError("missing id", -32602)
    if not isinstance(raw, str):
        raise _RpcError("id may contain only letters, digits, '_' and '-'", -32602)
    for c in raw:
        if not (("a" <= c <= "z") or ("A" <= c <= "Z") or ("0" <= c <= "9") or c in "_-"):
            raise _RpcError("id may contain only letters, digits, '_' and '-'", -32602)
    return raw


def _safe_ext(raw, fallback: str) -> str:
    text = "" if raw is None else str(raw).strip().lower().lstrip(".")
    if not text:
        return fallback
    if text not in _SHADER_EXTS:
        raise _RpcError(
            f"unsupported shader_ext '{raw}' (allowed: wgsl, frag, glsl, hlsl, shader, usf, gdshader, mjs, js)",
            -32602,
        )
    return text


def _effect_id_from_path(path) -> str:
    name = os.path.basename(str(path or "").replace("\\", "/"))
    low = name.lower()
    if low.endswith(".wfx.json"):
        return name[:-9]
    if low.endswith(".json"):
        return name[:-5]
    return os.path.splitext(name)[0]


def _number(value, fallback: float) -> float:
    if isinstance(value, bool):
        return 1.0 if value else 0.0
    if isinstance(value, (int, float)):
        return float(value)
    if isinstance(value, str):
        try:
            return float(value.strip())
        except ValueError:
            return fallback
    return fallback


def _bool_payload(value, fallback: bool) -> bool:
    if isinstance(value, bool):
        return value
    if isinstance(value, (int, float)):
        return value != 0
    if isinstance(value, str):
        text = value.strip().lower()
        if text in ("true", "1", "on", "yes"):
            return True
        if text in ("false", "0", "off", "no"):
            return False
    return fallback


def _parse_param_value(value):
    """Map a JSON value to (kind, payload): float, or color [r,g,b,a] / [r,g,b].

    ABI 3 active parameters are only `intensity` (float) and `tint` (colour); vec3
    parameters were removed.
    """
    if isinstance(value, bool):
        return "float", 1.0 if value else 0.0
    if isinstance(value, (int, float)):
        return "float", float(value)
    if isinstance(value, (list, tuple)):
        if len(value) in (3, 4) and all(isinstance(v, (int, float)) and not isinstance(v, bool) for v in value):
            nums = [float(v) for v in value]
            if len(nums) == 3:
                nums.append(1.0)
            return "color", nums
    if isinstance(value, dict):
        if all(k in value for k in ("r", "g", "b")) and all(
            isinstance(value[k], (int, float)) and not isinstance(value[k], bool) for k in ("r", "g", "b")
        ):
            alpha = value.get("a", 1.0)
            if isinstance(alpha, (int, float)) and not isinstance(alpha, bool):
                return "color", [float(value["r"]), float(value["g"]), float(value["b"]), float(alpha)]
    raise _RpcError(
        "value must be a number (float) or [r,g,b,a] / [r,g,b] / {r,g,b,a} (color)",
        -32602,
    )


# ---------------------------------------------------------------------------
# Worker-thread work: validation + file IO (no Unreal API calls)
# ---------------------------------------------------------------------------

def _copy_maps(src_dir: str, dest_dir: str, key: str):
    """Copy PNG maps from src_dir into dest_dir; returns (copied_names, error_message)."""
    if not os.path.isdir(src_dir):
        return [], f"maps_dir does not exist: {src_dir}"
    copied = []
    try:
        os.makedirs(dest_dir, exist_ok=True)
        for name in sorted(os.listdir(src_dir)):
            if not name.lower().endswith(".png"):
                continue
            src_path = os.path.join(src_dir, name)
            if not os.path.isfile(src_path):
                continue
            shutil.copy2(src_path, os.path.join(dest_dir, name))
            copied.append(name)
    except OSError as exc:
        return copied, f"cannot copy {key} maps: {exc}"
    if not copied:
        return [], f"maps_dir contains no PNG maps: {src_dir}"
    return copied, ""


def _prepare_push_effect(params: dict) -> dict:
    effect_id = _safe_id(params.get("id"))
    wfx_json = params.get("wfx_json", "{}")
    if not isinstance(wfx_json, str) or not wfx_json.strip():
        raise _RpcError("missing wfx_json", -32602)
    spawn = _bool_payload(params.get("spawn"), True)
    out_dir = os.path.join(_project_dir(), "Content", "WangaVFX", "Effects")
    out_path = os.path.join(out_dir, f"{effect_id}.wfx.json")
    try:
        os.makedirs(out_dir, exist_ok=True)
        with open(out_path, "w", encoding="utf-8") as f:
            f.write(wfx_json)
    except OSError as exc:
        raise _RpcError(f"cannot write effect file: {exc}")
    return {
        "effect_id": effect_id,
        "written": out_path,
        "rel_path": f"WangaVFX/Effects/{effect_id}.wfx.json",
        "spawn": spawn,
    }


def _prepare_push_material(params: dict) -> dict:
    """Pure file work: write the shader and copy PNG maps. Runs on the worker thread."""
    mat_id = _safe_id(params.get("id"))
    ext = _safe_ext(params.get("shader_ext"), "usf")
    code = params.get("shader_code", "")
    if not isinstance(code, str) or not code.strip():
        raise _RpcError("missing shader_code", -32602)
    maps_dest = None
    copied = []
    raw_maps = params.get("maps_dir")
    if isinstance(raw_maps, str) and raw_maps.strip():
        dest_dir = os.path.join(_project_dir(), "Content", "WangaVFX", "Generated", "Textures", mat_id)
        copied, err = _copy_maps(raw_maps, dest_dir, mat_id)
        if err:
            raise _RpcError(err, -32602)
        maps_dest = dest_dir
    out_dir = os.path.join(_project_dir(), "Plugins", "WangaVFX", "Shaders", "Generated")
    out_path = os.path.join(out_dir, f"WangaMat_{mat_id}.{ext}")
    try:
        os.makedirs(out_dir, exist_ok=True)
        with open(out_path, "w", encoding="utf-8") as f:
            f.write(code)
    except OSError as exc:
        raise _RpcError(f"cannot write shader file: {exc}")
    return {
        "ok": True,
        "written": out_path,
        "shader_ext": ext,
        "maps_dir": maps_dest,
        "maps_copied": copied,
    }


def _prepare_set_param(params: dict) -> dict:
    name = params.get("name")
    if not isinstance(name, str) or not name.strip():
        raise _RpcError("missing 'name'", -32602)
    if "value" not in params or params.get("value") is None:
        raise _RpcError("missing 'value'", -32602)
    kind, value = _parse_param_value(params.get("value"))
    return {"effect_id": params.get("effect_id"), "name": name, "kind": kind, "value": value}


def _prepare_trigger_event(params: dict) -> dict:
    event_name = params.get("event")
    if not isinstance(event_name, str) or not event_name.strip():
        raise _RpcError("missing 'event'", -32602)
    payload = params.get("payload")
    key = event_name.strip().lower()
    if key in _PLAYBACK_EVENTS:
        arg = None
        if key == "seek":
            arg = _number(payload, 0.0)
        elif key == "prewarm":
            arg = int(_number(payload, 0))
        elif key in ("loop", "set_loop"):
            arg = _bool_payload(payload, True)
        elif key in ("tier", "set_tier"):
            arg = int(_number(payload, 0))
        return {
            "effect_id": params.get("effect_id"),
            "event": event_name,
            "key": key,
            "mode": "playback",
            "arg": arg,
            "payload_text": "",
        }
    if isinstance(payload, str):
        payload_text = payload
    elif payload is None:
        payload_text = ""
    else:
        payload_text = json.dumps(payload, separators=(",", ":"))
    return {
        "effect_id": params.get("effect_id"),
        "event": event_name,
        "key": key,
        "mode": "custom",
        "arg": None,
        "payload_text": payload_text,
    }


# ---------------------------------------------------------------------------
# Game-thread work: Unreal editor API (called from _poll only)
# ---------------------------------------------------------------------------

def _all_level_actors():
    if unreal is None:
        return []
    try:
        subsystem = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
        if subsystem is not None:
            return list(subsystem.get_all_level_actors())
    except Exception:
        pass
    try:
        return list(unreal.EditorLevelLibrary.get_all_level_actors())
    except Exception:
        return []


def _all_level_components():
    if unreal is None:
        return []
    try:
        subsystem = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
        if subsystem is not None and hasattr(subsystem, "get_all_level_actors_components"):
            return list(subsystem.get_all_level_actors_components())
    except Exception:
        pass
    out = []
    comp_cls = getattr(unreal, "WangaEffectComponent", None)
    if comp_cls is None:
        return out
    for actor in _all_level_actors():
        try:
            comp = actor.get_component_by_class(comp_cls)
            if comp is not None:
                out.append(comp)
        except Exception:
            continue
    return out


def _wanga_actors():
    """Return [(actor, UWangaEffectComponent)] for every live Wanga component in the level."""
    pairs = []
    for comp in _all_level_components():
        try:
            if "WangaEffect" not in comp.get_class().get_name():
                continue
            actor = comp.get_owner()
        except Exception:
            continue
        if actor is None:
            continue
        if any(actor == existing for existing, _ in pairs):
            continue
        pairs.append((actor, comp))
    return pairs


def _component_effect_path(comp) -> str:
    try:
        return str(comp.get_editor_property("effect_json_path") or "")
    except Exception:
        return ""


def _component_is_loaded(comp) -> bool:
    try:
        return bool(comp.is_loaded())
    except Exception:
        return False


def _reload_component(comp, rel_path: str) -> bool:
    # UWangaEffectComponent::LoadEffect parses the new document before replacing the live
    # runtime and only updates EffectJsonPath after a successful load, so do not set the
    # path property ahead of the call (a rejected reload keeps the old path and effect).
    try:
        return bool(comp.load_effect(rel_path))
    except Exception as exc:
        _WARNINGS.put(f"[WangaMCP] reload failed for '{rel_path}': {exc}")
        return False


def _ensure_loaded(comp) -> bool:
    if _component_is_loaded(comp):
        return True
    path = _component_effect_path(comp)
    if not path:
        return False
    try:
        return bool(comp.load_effect(path))
    except Exception:
        return False


def _matching_components(effect_id):
    wanted = "" if effect_id is None else str(effect_id).strip().lower()
    out = []
    for _actor, comp in _wanga_actors():
        if wanted in ("", "*") or _effect_id_from_path(_component_effect_path(comp)).lower() == wanted:
            out.append(comp)
    return out


def _spawn_effect_actor():
    if unreal is None:
        return None
    actor_cls = getattr(unreal, "WangaEffectActor", None)
    if actor_cls is None:
        raise _RpcError("WangaEffectActor is not available; enable the WangaVFX plugin and restart the bridge", -32000)
    location = unreal.Vector(0.0, 0.0, 0.0)
    try:
        subsystem = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
        if subsystem is not None:
            return subsystem.spawn_actor_from_class(actor_cls, location)
    except Exception:
        pass
    return unreal.EditorLevelLibrary.spawn_actor_from_class(actor_cls, location)


def _actor_effect_component(actor):
    try:
        comp = actor.get_editor_property("effect")
        if comp is not None:
            return comp
    except Exception:
        pass
    try:
        comp_cls = getattr(unreal, "WangaEffectComponent", None)
        if comp_cls is not None:
            return actor.get_component_by_class(comp_cls)
    except Exception:
        pass
    return None


def _apply_push_effect(args: dict) -> dict:
    effect_id = args["effect_id"]
    rel_path = args["rel_path"]
    spawn = args["spawn"]
    spawned = 0
    reloaded = 0
    if unreal is not None:
        matched = 0
        for _actor, comp in _wanga_actors():
            if _effect_id_from_path(_component_effect_path(comp)).lower() != effect_id.lower():
                continue
            matched += 1
            if _reload_component(comp, rel_path):
                reloaded += 1
        if matched > 0 and reloaded < matched:
            raise _RpcError(
                f"pushed effect '{effect_id}' was written but failed to reload in {matched - reloaded} of {matched} live component(s)",
                -32000,
            )
        if spawn and matched == 0:
            actor = _spawn_effect_actor()
            if actor is not None:
                try:
                    actor.set_actor_label(f"WangaEffect_{effect_id}")
                except Exception:
                    pass
                comp = _actor_effect_component(actor)
                if comp is None or not _reload_component(comp, rel_path):
                    raise _RpcError(f"spawned actor for '{effect_id}' but could not load the effect")
                spawned = 1
    return {
        "ok": True,
        "written": args["written"],
        "effect_id": effect_id,
        "spawned": spawned,
        "reloaded": reloaded,
    }


def _apply_set_param(args: dict) -> dict:
    if unreal is None:
        raise _RpcError("Unreal is not available (standalone offline bridge)", -32000)
    effect_id = args["effect_id"]
    name = args["name"]
    kind = args["kind"]
    value = args["value"]
    targets = _matching_components(effect_id)
    if not targets:
        raise _RpcError(f"no live Wanga effect matches effect_id '{effect_id}'", -32000)
    updated = 0
    for comp in targets:
        _ensure_loaded(comp)
        try:
            if kind == "float":
                ok = comp.set_float_parameter(name, float(value))
            elif kind == "color":
                ok = comp.set_color_parameter(name, unreal.LinearColor(value[0], value[1], value[2], value[3]))
            else:
                ok = False
        except Exception:
            ok = False
        if ok:
            updated += 1
    if updated == 0:
        raise _RpcError(f"parameter '{name}' was rejected (unknown name or type mismatch)", -32000)
    return {"ok": True, "effect_id": effect_id, "name": name, "value_type": kind, "updated": updated}


def _apply_trigger_event(args: dict) -> dict:
    if unreal is None:
        raise _RpcError("Unreal is not available (standalone offline bridge)", -32000)
    effect_id = args["effect_id"]
    event_name = args["event"]
    targets = _matching_components(effect_id)
    if not targets:
        raise _RpcError(f"no live Wanga effect matches effect_id '{effect_id}'", -32000)
    if args["mode"] == "playback":
        key = args["key"]
        arg = args["arg"]
        for comp in targets:
            _ensure_loaded(comp)
            try:
                if key == "play":
                    comp.play()
                elif key == "pause":
                    comp.pause()
                elif key == "toggle":
                    comp.toggle_playback()
                elif key == "stop":
                    comp.stop()
                elif key == "restart":
                    comp.restart()
                elif key == "seek":
                    comp.seek(float(arg))
                elif key == "prewarm":
                    comp.prewarm(int(arg))
                elif key in ("loop", "set_loop"):
                    comp.set_looping(bool(arg))
                elif key in ("tier", "set_tier"):
                    comp.set_scalability_tier(int(arg))
            except Exception as exc:
                raise _RpcError(f"event '{event_name}' failed: {exc}", -32000)
        return {"ok": True, "effect_id": effect_id, "event": event_name, "mode": "playback", "updated": len(targets)}
    for comp in targets:
        try:
            comp.broadcast_event(event_name, args["payload_text"])
        except Exception as exc:
            raise _RpcError(f"event '{event_name}' failed: {exc}", -32000)
    return {"ok": True, "effect_id": effect_id, "event": event_name, "mode": "custom", "updated": len(targets)}


def _apply_on_main(method: str, args: dict) -> dict:
    if method == "push_effect":
        return _apply_push_effect(args)
    if method == "set_param":
        return _apply_set_param(args)
    if method == "trigger_event":
        return _apply_trigger_event(args)
    raise _RpcError(f"unknown bridge method '{method}'", -32601)


# ---------------------------------------------------------------------------
# Reply encoding + request routing
# ---------------------------------------------------------------------------

def _ok_reply(req_id, result: dict) -> str:
    return json.dumps({"jsonrpc": "2.0", "id": req_id, "result": result})


def _error_reply(req_id, code: int, message: str) -> str:
    return json.dumps({"jsonrpc": "2.0", "id": req_id, "error": {"code": code, "message": message}})


def _dispatch_main(req_id, method: str, args: dict) -> str:
    job = _Job(req_id, method, args)
    _JOBS.put(job)
    if job.done.wait(_REPLY_TIMEOUT_SECONDS):
        return job.reply or _error_reply(req_id, -32000, "bridge returned no reply")
    return _error_reply(req_id, -32000, "bridge main thread did not answer in time")


def _serve_raw(raw: bytes) -> str:
    """Handle one request on the worker thread; only engine work goes to _JOBS."""
    req_id = None
    try:
        text = raw.decode("utf-8").strip()
        if not text:
            return ""
        req = json.loads(text)
        if not isinstance(req, dict):
            raise _RpcError("request must be a JSON object", -32600)
        req_id = req.get("id")
        params = req.get("params")
        if not isinstance(params, dict):
            params = {}
        method = str(req.get("method", ""))
        if method == "ping":
            return _ok_reply(req_id, {"engine": "unreal", "version": _ENGINE_VERSION, "host": HOST, "port": PORT})
        if method == "push_material":
            return _ok_reply(req_id, _prepare_push_material(params))
        if method == "push_effect":
            return _dispatch_main(req_id, method, _prepare_push_effect(params))
        if method == "set_param":
            return _dispatch_main(req_id, method, _prepare_set_param(params))
        if method == "trigger_event":
            return _dispatch_main(req_id, method, _prepare_trigger_event(params))
        raise _RpcError(f"unknown bridge method '{method}'", -32601)
    except json.JSONDecodeError as exc:
        return _error_reply(req_id, -32700, f"parse error: {exc}")
    except _RpcError as exc:
        return _error_reply(req_id, exc.code, str(exc))
    except Exception as exc:
        _WARNINGS.put(f"[WangaMCP] {traceback.format_exc()}")
        return _error_reply(req_id, -32000, str(exc))


def _drain_warnings():
    while True:
        try:
            message = _WARNINGS.get_nowait()
        except queue.Empty:
            return
        if unreal is not None:
            try:
                unreal.log_warning(message)
            except Exception:
                pass


def _poll(_delta_seconds=0.0):
    """Slate post-tick callback: run queued Unreal work on the game thread without blocking."""
    _drain_warnings()
    while True:
        try:
            job = _JOBS.get_nowait()
        except queue.Empty:
            return
        try:
            job.reply = _ok_reply(job.req_id, _apply_on_main(job.method, job.args))
        except _RpcError as exc:
            job.reply = _error_reply(job.req_id, exc.code, str(exc))
        except Exception as exc:
            _WARNINGS.put(f"[WangaMCP] {traceback.format_exc()}")
            job.reply = _error_reply(job.req_id, -32000, str(exc))
        finally:
            job.done.set()


# ---------------------------------------------------------------------------
# Background socket I/O
# ---------------------------------------------------------------------------

def _serve_line(conn, raw: bytes):
    reply = _serve_raw(raw)
    if reply:
        conn.sendall((reply + "\n").encode("utf-8"))


def _serve_connection(conn):
    try:
        conn.settimeout(5.0)
        buf = b""
        with conn:
            while not _STOP.is_set():
                try:
                    chunk = conn.recv(65536)
                except socket.timeout:
                    break
                except OSError:
                    break
                if not chunk:
                    break
                buf += chunk
                while b"\n" in buf:
                    line, buf = buf.split(b"\n", 1)
                    if len(line) > _MAX_REQUEST_BYTES:
                        conn.sendall((_error_reply(None, -32600, "request exceeds the 8 MiB bridge limit") + "\n").encode("utf-8"))
                        return
                    _serve_line(conn, line)
                if len(buf) > _MAX_REQUEST_BYTES:
                    conn.sendall((_error_reply(None, -32600, "request exceeds the 8 MiB bridge limit") + "\n").encode("utf-8"))
                    return
            if buf.strip() and not _STOP.is_set():
                _serve_line(conn, buf)
    except OSError:
        pass


def _accept_loop(srv):
    while not _STOP.is_set():
        try:
            conn, _ = srv.accept()
        except socket.timeout:
            continue
        except OSError:
            break
        threading.Thread(target=_serve_connection, args=(conn,), daemon=True, name="WangaBridgeClient").start()


def start():
    global _SERVER, _TICK_HANDLE, _ACCEPT_THREAD, _PROJECT_DIR, _ENGINE_VERSION
    stop()
    _STOP.clear()
    # Capture engine values on the game thread so worker threads never call the Unreal API.
    try:
        _PROJECT_DIR = _project_dir()
        _ENGINE_VERSION = unreal.SystemLibrary.get_engine_version() if unreal is not None else "offline-python"
    except Exception:
        _PROJECT_DIR = _PROJECT_DIR_OVERRIDE or os.getcwd()
        _ENGINE_VERSION = "offline-python"
    srv = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    srv.bind((HOST, PORT))
    srv.listen(8)
    srv.settimeout(0.5)
    _SERVER = srv
    _ACCEPT_THREAD = threading.Thread(target=_accept_loop, args=(srv,), daemon=True, name="WangaBridgeAccept")
    _ACCEPT_THREAD.start()
    if unreal is not None:
        _TICK_HANDLE = unreal.register_slate_post_tick_callback(_poll)
        unreal.log(f"[WangaMCP] Unreal bridge listening on {HOST}:{PORT}")
    else:
        print(f"[WangaMCP] Offline test bridge listening on {HOST}:{PORT}", flush=True)


def serve_forever():
    try:
        while _SERVER is not None and not _STOP.is_set():
            _poll()
            time.sleep(0.005)
    except KeyboardInterrupt:
        pass
    finally:
        stop()


def stop():
    global _SERVER, _TICK_HANDLE, _ACCEPT_THREAD
    _STOP.set()
    if _TICK_HANDLE is not None and unreal is not None:
        try:
            unreal.unregister_slate_post_tick_callback(_TICK_HANDLE)
        except Exception:
            pass
        _TICK_HANDLE = None
    srv = _SERVER
    _SERVER = None
    if srv is not None:
        try:
            srv.close()
        except OSError:
            pass
    thread = _ACCEPT_THREAD
    _ACCEPT_THREAD = None
    if thread is not None and thread.is_alive() and thread is not threading.current_thread():
        thread.join(timeout=1.0)
    while True:
        try:
            job = _JOBS.get_nowait()
        except queue.Empty:
            break
        job.reply = _error_reply(job.req_id, -32000, "bridge stopped")
        job.done.set()


if __name__ == "__main__":
    if unreal is None:
        parser = argparse.ArgumentParser(description="Wanga Unreal MCP Bridge (standalone test server)")
        parser.add_argument("--port", type=int, default=PORT)
        parser.add_argument("--project-dir", default=None)
        args = parser.parse_args()
        PORT = args.port
        _PROJECT_DIR_OVERRIDE = os.path.abspath(args.project_dir) if args.project_dir else None
        start()
        serve_forever()
    else:
        start()
