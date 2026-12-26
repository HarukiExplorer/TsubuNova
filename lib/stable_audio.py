"""Offline Stable Audio 3 bridge. One job by default, a reusable model on request."""

import io
import json
import os
import queue
import sys
import threading
import wave


def watch_editor(fd, inbox):
    # A Windows venv may use an intermediate launcher. Exit on a broken
    # parent pipe even while the real interpreter is loading a checkpoint.
    try:
        if os.name == "nt":
            # Avoid a blocking CRT read during native package imports.
            import ctypes
            import msvcrt
            import time

            handle = ctypes.c_void_p(msvcrt.get_osfhandle(fd))
            peek = ctypes.windll.kernel32.PeekNamedPipe
            pending = ctypes.c_ulong()
        while True:
            if os.name == "nt":
                if not peek(handle, None, 0, None, ctypes.byref(pending), None):
                    break
                if not pending.value:
                    time.sleep(0.1)
                    continue
            raw = sys.stdin.buffer.readline(16384)
            if not raw or not raw.endswith(b"\n") or inbox is None:
                break
            inbox.put_nowait(json.loads(raw))
            del raw
    finally:
        os._exit(1)


def diagnose(model_id):
    import platform
    import re
    from importlib import metadata

    def version(name):
        try:
            return re.match(r"\d+(?:\.\d+){0,3}", metadata.version(name))[0]
        except Exception:
            return None

    info = dict(python=platform.python_version(), torch=version("torch"),
                sdk=version("stable-audio-3"), cuda=None, device="unknown",
                gpu="", free=0, total=0, cached=False)
    try:
        from huggingface_hub import try_to_load_from_cache

        repo = "stabilityai/stable-audio-3-" + model_id
        files = ("model_config.json", "model.safetensors")
        info["cached"] = all(isinstance(try_to_load_from_cache(repo, f), str) for f in files)
    except Exception:
        pass
    try:
        import torch

        if torch.cuda.is_available():
            free, total = torch.cuda.mem_get_info()
            gpu = re.sub(r"[^A-Za-z0-9 ().+_-]", "", torch.cuda.get_device_name(0))[:80]
            info.update(device="cuda", gpu=gpu, cuda=torch.version.cuda,
                        free=free // 1048576, total=total // 1048576)
        else:
            info["device"] = "mps" if torch.backends.mps.is_available() else "cpu"
    except Exception:
        pass
    return json.dumps(info).encode("ascii")


def medium_audio(model, prompt, seconds, seed):
    import torch

    # Medium is a general-purpose model. Use the official sound-effect tag once.
    if not prompt.casefold().startswith("tracktype:"):
        prompt = "TrackType: SFX, " + prompt
    # Decode before the SDK clamps peaks. A single gain on both channels
    # preserves the shape and stereo placement of sharp impacts.
    with torch.inference_mode():
        latents = model.generate(prompt=prompt, duration=seconds, seed=seed, return_latents=True)
        decoder = model.model.pretransform
        return decoder.decode(latents.to(next(decoder.parameters()).dtype), chunked=None)


def render(model, request, np):
    seconds = request["seconds"]
    medium = request.get("model") == "medium"
    if medium:
        audio = medium_audio(model, request["prompt"], seconds, request["seed"])
    else:
        audio = model.generate(prompt=request["prompt"], duration=seconds, seed=request["seed"])
    rate = int(model.model.sample_rate)
    frames = int(seconds * rate)
    if not 8000 <= rate <= 96000 or audio.ndim != 3 or audio.shape[0] != 1:
        raise ValueError()
    channels = audio.shape[1]
    if channels not in (1, 2) or audio.shape[2] < frames:
        raise ValueError()
    data = audio[0, :, :frames].detach().cpu().float().numpy().T
    peak = np.max(np.abs(data))
    if not np.isfinite(peak) or peak < 1e-6:
        raise ValueError()
    if medium and peak > 0.98:
        data = data * (0.98 / peak)
    # Pack signed PCM from the low three bytes of each little-endian word.
    words = np.rint(np.clip(data, -1, 1) * 8388607).astype("<i4", order="C")
    pcm = words.view("u1").reshape(-1, 4)[:, :3].tobytes()
    output = io.BytesIO()
    with wave.open(output, "wb") as writer:
        writer.setnchannels(channels)
        writer.setsampwidth(3)
        writer.setframerate(rate)
        writer.writeframes(pcm)
    return output.getvalue()


def respond(model, request, np):
    if request.get("check"):
        return 0, b"ready"
    count = request.get("count", 1)
    if type(count) is not int or not 1 <= count <= 4 or not 0.5 <= request["seconds"] <= 30 / count:
        return 23, None
    seed = request["seed"]
    waves = []
    for i in range(count):
        request["seed"] = (seed + i) % (2 ** 31)
        try:
            waves.append(render(model, request, np))
        except ValueError:
            return 23, None
        except Exception:
            return 22, None
    return 0, b"".join(waves)


def main():
    # Native calls, progress bars and warnings never enter the reply.
    stream = os.fdopen(os.dup(sys.stdout.fileno()), "wb")
    os.dup2(sys.stderr.fileno(), sys.stdout.fileno())
    request = json.loads(sys.stdin.buffer.readline(16384))
    model_id = request.get("model", "small-sfx")
    if model_id not in ("small-sfx", "medium"):
        return 24
    keep = request.get("keep") is True
    inbox = queue.Queue(maxsize=1) if keep else None
    threading.Thread(target=watch_editor, args=(sys.stdin.fileno(), inbox), daemon=True).start()
    if request.get("diagnose"):
        with stream:
            stream.write(diagnose(model_id))
        return 0
    try:
        import numpy as np
        from stable_audio_3 import StableAudioModel
    except Exception:
        return 20
    try:
        model = StableAudioModel.from_pretrained(model_id)
    except Exception:
        return 21
    with stream:
        while True:
            code, payload = respond(model, request, np)
            if code:
                return code
            if keep:
                stream.write(len(payload).to_bytes(4, "little"))
            stream.write(payload)
            stream.flush()
            if not keep:
                return 0
            del payload, request
            try:
                request = inbox.get(timeout=150)
            except queue.Empty:
                return 0
            if request.get("model") != model_id or request.get("keep") is not True:
                return 24


if __name__ == "__main__":
    sys.exit(main())
