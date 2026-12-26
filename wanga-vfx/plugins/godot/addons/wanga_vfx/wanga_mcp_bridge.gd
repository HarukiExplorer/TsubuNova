@tool
extends Node
## Wanga VFX Studio — Godot 4 Editor Live MCP Bridge (127.0.0.1:47703, or
## WANGA_BRIDGE_GODOT_PORT). Receives newline-delimited JSON-RPC 2.0 commands from
## `wanga mcp` / `wanga bridge godot`.
##
## Socket I/O is non-blocking inside `_process`. Every connection keeps its own
## receive buffer, so partial lines wait for the rest of the request and several
## newline-delimited requests in one packet are answered in order. Replies are
## queued per connection and flushed with `put_partial_data`.
##
## Methods: ping, push_effect, push_material, set_param, trigger_event.

const HOST := "127.0.0.1"
const DEFAULT_PORT := 47703
const EFFECTS_DIR := "res://wanga_generated/effects"
const SHADERS_DIR := "res://wanga_generated/shaders"
const TEXTURES_DIR := "res://wanga_generated/textures"
const CLIENT_TIMEOUT_MS := 15000
const MAX_INPUT_BYTES := 8 * 1024 * 1024
const SHADER_EXTENSIONS := ["wgsl", "frag", "glsl", "hlsl", "shader", "usf", "gdshader", "mjs", "js"]
const PLAYBACK_EVENTS := ["play", "pause", "toggle", "stop", "restart", "seek", "prewarm", "loop", "set_loop", "tier", "set_tier"]
const VALUE_ERROR := "value must be a number (intensity), or [r,g,b,a] / {r,g,b,a} color (tint)"
const EFFECT_NODE_SCRIPT := preload("wanga_effect_node.gd")

var editor_interface: EditorInterface = null
var undo_redo: EditorUndoRedoManager = null
var _server: TCPServer = null
var _clients: Array = []
var _port: int = DEFAULT_PORT


class Client:
	var peer: StreamPeerTCP
	var in_buf := PackedByteArray()
	var out_buf := PackedByteArray()
	var out_offset := 0
	var last_seen_ms := 0

	func _init(p_peer: StreamPeerTCP) -> void:
		peer = p_peer
		last_seen_ms = Time.get_ticks_msec()


func _resolve_port() -> int:
	# Same environment contract as the MCP client: WANGA_BRIDGE_GODOT_ADDR (loopback
	# host:port) wins over WANGA_BRIDGE_GODOT_PORT, which wins over 47703.
	var addr := OS.get_environment("WANGA_BRIDGE_GODOT_ADDR").strip_edges()
	if not addr.is_empty():
		var colon := addr.rfind(":")
		if colon > 0:
			var host := addr.substr(0, colon).strip_edges().trim_prefix("[").trim_suffix("]").to_lower()
			var port_text := addr.substr(colon + 1).strip_edges()
			if host in ["127.0.0.1", "localhost", "::1"] and port_text.is_valid_int():
				var parsed := int(port_text)
				if parsed > 0 and parsed <= 65535:
					return parsed
		push_warning("[WangaMCP] Ignoring WANGA_BRIDGE_GODOT_ADDR '%s' (loopback 127.0.0.1:port only)" % addr)
	var env_port := OS.get_environment("WANGA_BRIDGE_GODOT_PORT").strip_edges()
	if env_port.is_valid_int():
		var parsed_port := int(env_port)
		if parsed_port > 0 and parsed_port <= 65535:
			return parsed_port
	return DEFAULT_PORT


func _enter_tree() -> void:
	_port = _resolve_port()
	_server = TCPServer.new()
	var err := _server.listen(_port, HOST)
	if err == OK:
		print("[WangaMCP] Godot bridge listening on %s:%d" % [HOST, _port])
	else:
		push_warning("[WangaMCP] Failed to bind %s:%d (err=%d)" % [HOST, _port, err])


func _exit_tree() -> void:
	for c in _clients:
		c.peer.disconnect_from_host()
	_clients.clear()
	if _server != null:
		_server.stop()
		_server = null


func _process(_delta: float) -> void:
	if _server == null:
		return
	while _server.is_connection_available():
		var peer := _server.take_connection()
		if peer == null:
			break
		peer.set_no_delay(true)
		_clients.append(Client.new(peer))
	if _clients.is_empty():
		return
	var now := Time.get_ticks_msec()
	for i in range(_clients.size() - 1, -1, -1):
		var c: Client = _clients[i]
		# While a reply is still queued, do not call poll(): a client may half-close after
		# sending its request, and Godot's poll() closes the socket on FIN. Finish flushing
		# the reply first and poll for more input (or FIN) on a later frame.
		if c.out_offset < c.out_buf.size():
			if not _flush(c, now) or now - c.last_seen_ms > CLIENT_TIMEOUT_MS:
				c.peer.disconnect_from_host()
				_clients.remove_at(i)
			continue
		c.peer.poll()
		if c.peer.get_status() != StreamPeerTCP.STATUS_CONNECTED:
			_clients.remove_at(i)
			continue
		var avail := c.peer.get_available_bytes()
		if avail > 0:
			var got: Array = c.peer.get_data(avail)
			if got[0] == OK:
				var chunk: PackedByteArray = got[1]
				if chunk.size() > 0:
					c.in_buf.append_array(chunk)
					c.last_seen_ms = now
		if c.in_buf.size() > MAX_INPUT_BYTES:
			c.peer.disconnect_from_host()
			_clients.remove_at(i)
			continue
		_consume_lines(c)
		if c.out_offset < c.out_buf.size():
			if not _flush(c, now):
				c.peer.disconnect_from_host()
				_clients.remove_at(i)
				continue
			c.last_seen_ms = now
		elif now - c.last_seen_ms > CLIENT_TIMEOUT_MS:
			c.peer.disconnect_from_host()
			_clients.remove_at(i)


func _consume_lines(c: Client) -> void:
	while true:
		var nl := c.in_buf.find(10)
		if nl < 0:
			break
		var raw := c.in_buf.slice(0, nl)
		c.in_buf = c.in_buf.slice(nl + 1)
		var line := raw.get_string_from_utf8().strip_edges()
		if line.is_empty():
			continue
		var reply := _handle_json(line)
		c.out_buf.append_array((reply + "\n").to_utf8_buffer())


func _flush(c: Client, now: int) -> bool:
	var guard := 0
	while c.out_offset < c.out_buf.size() and guard < 16:
		guard += 1
		var res: Array = c.peer.put_partial_data(c.out_buf.slice(c.out_offset))
		if res[0] != OK:
			return false
		var sent := int(res[1])
		if sent <= 0:
			break
		c.out_offset += sent
		c.last_seen_ms = now
	if c.out_offset >= c.out_buf.size():
		c.out_buf = PackedByteArray()
		c.out_offset = 0
	return true


# ---------------------------------------------------------------------------
# JSON-RPC methods
# ---------------------------------------------------------------------------

func _handle_json(text: String) -> String:
	var parsed = JSON.parse_string(text)
	if typeof(parsed) != TYPE_DICTIONARY:
		return _error_reply(null, -32700, "parse error")
	var req: Dictionary = parsed
	var id = req.get("id", null)
	var method := _as_string(req.get("method"))
	var params: Dictionary = {}
	if typeof(req.get("params")) == TYPE_DICTIONARY:
		params = req["params"]
	var result: Dictionary
	match method:
		"ping":
			result = {
				"engine": "godot",
				"version": str(Engine.get_version_info().get("string", "4.x")),
				"port": _port,
			}
		"push_effect":
			result = _push_effect(params)
		"push_material":
			result = _push_material(params)
		"set_param":
			result = _set_param(params)
		"trigger_event":
			result = _trigger_event(params)
		_:
			return _error_reply(id, -32601, "unknown method " + method)
	if result.has("__error"):
		return _error_reply(id, int(result.get("__code", -32000)), str(result["__error"]))
	return JSON.stringify({"jsonrpc": "2.0", "id": id, "result": result})


func _ok(result: Dictionary) -> Dictionary:
	result["ok"] = true
	return result


func _error_reply(id, code: int, message: String) -> String:
	return JSON.stringify({"jsonrpc": "2.0", "id": id, "error": {"code": code, "message": message}})


func _fail(message: String, code: int = -32602) -> Dictionary:
	return {"__error": message, "__code": code}


func _push_effect(params: Dictionary) -> Dictionary:
	var eff_id := _safe_id(params.get("id"))
	if eff_id.is_empty():
		return _fail("id must be non-empty and use only letters, digits, '_' or '-'")
	var wfx_json := _as_string(params.get("wfx_json"))
	if wfx_json.strip_edges().is_empty():
		return _fail("missing wfx_json")
	var spawn := _bool_value(params.get("spawn"), true)
	DirAccess.make_dir_recursive_absolute(EFFECTS_DIR)
	var path := "%s/%s.wfx.json" % [EFFECTS_DIR, eff_id]
	if not _write_text(path, wfx_json):
		return _fail("cannot write %s (err=%d)" % [path, FileAccess.get_open_error()], -32000)
	_scan_filesystem()
	var nodes := _effect_nodes_matching(eff_id)
	var reloaded := 0
	for node in nodes:
		var old_path = node.get("effect_json_path")
		if old_path != path:
			node.set("effect_json_path", path)
		if node.call("reload"):
			reloaded += 1
		elif old_path != path:
			# reload() kept the old live effect; restore its path property too.
			node.set("effect_json_path", old_path)
	if not nodes.is_empty() and reloaded < nodes.size():
		return _fail("pushed effect '%s' was written but failed to reload in %d of %d live node(s)" % [eff_id, nodes.size() - reloaded, nodes.size()], -32000)
	var spawned := 0
	if spawn and nodes.is_empty():
		var root := _edited_scene_root()
		if root == null:
			return _fail("cannot spawn '%s': no scene is open in the editor" % eff_id, -32000)
		var node: Node3D = Node3D.new()
		node.set_script(EFFECT_NODE_SCRIPT)
		node.name = "WangaEffect_%s" % eff_id
		node.set("effect_json_path", path)
		# Validate before adding to the scene so a missing GDExtension or bad document is an
		# error, not a spawned node with no effect. _ready() skips a second reload.
		if not node.call("reload"):
			var err := str(node.get("last_error"))
			node.free()
			return _fail("cannot spawn '%s': %s" % [eff_id, err], -32000)
		_add_node_to_scene(root, node)
		spawned = 1
	return _ok({"written": path, "effect_id": eff_id, "spawned": spawned, "reloaded": reloaded})


func _push_material(params: Dictionary) -> Dictionary:
	var mat_id := _safe_id(params.get("id"))
	if mat_id.is_empty():
		return _fail("id must be non-empty and use only letters, digits, '_' or '-'")
	var raw_ext := _as_string(params.get("shader_ext")).strip_edges().to_lower().trim_prefix(".")
	var ext := _safe_ext(raw_ext, "gdshader")
	if ext.is_empty():
		return _fail("unsupported shader_ext '%s' (allowed: wgsl, frag, glsl, hlsl, shader, usf, gdshader, mjs, js)" % raw_ext)
	var code := _as_string(params.get("shader_code"))
	if code.strip_edges().is_empty():
		return _fail("missing shader_code")
	var maps_src := _as_string(params.get("maps_dir")).replace("\\", "/")
	var maps_dest := ""
	var copied: Array = []
	if not maps_src.is_empty():
		if not DirAccess.dir_exists_absolute(maps_src):
			return _fail("maps_dir does not exist: %s" % maps_src, -32602)
		var res_dest := "%s/%s" % [TEXTURES_DIR, mat_id]
		DirAccess.make_dir_recursive_absolute(res_dest)
		var dest_abs := ProjectSettings.globalize_path(res_dest)
		var dir := DirAccess.open(maps_src)
		if dir == null:
			return _fail("cannot open maps_dir: %s" % maps_src, -32602)
		for file_name in dir.get_files():
			if file_name.get_extension().to_lower() != "png":
				continue
			var err := DirAccess.copy_absolute(maps_src.path_join(file_name), dest_abs.path_join(file_name))
			if err != OK:
				return _fail("cannot copy %s (err=%d)" % [file_name, err], -32000)
			copied.append(file_name)
		copied.sort()
		if copied.is_empty():
			return _fail("maps_dir contains no PNG maps: %s" % maps_src, -32602)
		maps_dest = res_dest
	DirAccess.make_dir_recursive_absolute(SHADERS_DIR)
	var path := "%s/%s.%s" % [SHADERS_DIR, mat_id, ext]
	if not _write_text(path, code):
		return _fail("cannot write %s (err=%d)" % [path, FileAccess.get_open_error()], -32000)
	_scan_filesystem()
	return _ok({"written": path, "shader_ext": ext, "maps_dir": maps_dest, "maps_copied": copied})


func _set_param(params: Dictionary) -> Dictionary:
	var effect_id := _as_string(params.get("effect_id"))
	var param_name := _as_string(params.get("name"))
	if param_name.is_empty():
		return _fail("missing 'name'")
	if not params.has("value") or params.get("value") == null:
		return _fail("missing 'value'")
	var parsed := _parse_value(params.get("value"))
	if parsed.has("__error"):
		return parsed
	var nodes := _effect_nodes_matching(effect_id)
	if nodes.is_empty():
		return _fail("no live Wanga effect matches effect_id '%s'" % effect_id, -32000)
	var kind := str(parsed["kind"])
	var updated := 0
	for node in nodes:
		if node.call("get_effect") == null and _as_string(node.get("effect_json_path")) != "":
			node.call("reload")
		var ok: bool = false
		if kind == "float":
			ok = node.call("set_float", param_name, parsed["value"])
		else:
			ok = node.call("set_color", param_name, parsed["value"])
		if ok:
			updated += 1
	if updated == 0:
		return _fail("parameter '%s' was rejected (unknown name or type mismatch)" % param_name, -32000)
	return _ok({"effect_id": effect_id, "name": param_name, "value_type": kind, "updated": updated})


func _trigger_event(params: Dictionary) -> Dictionary:
	var effect_id := _as_string(params.get("effect_id"))
	var event_name := _as_string(params.get("event"))
	if event_name.is_empty():
		return _fail("missing 'event'")
	var nodes := _effect_nodes_matching(effect_id)
	if nodes.is_empty():
		return _fail("no live Wanga effect matches effect_id '%s'" % effect_id, -32000)
	var payload = params.get("payload")
	var key := event_name.strip_edges().to_lower()
	if key in PLAYBACK_EVENTS:
		var updated := 0
		for node in nodes:
			if node.call("get_effect") == null and _as_string(node.get("effect_json_path")) != "":
				node.call("reload")
			match key:
				"play":
					node.call("play")
				"pause":
					node.call("pause")
				"toggle":
					node.call("toggle")
				"stop":
					node.call("stop")
				"restart":
					node.call("restart")
				"seek":
					node.call("seek", _number(payload, 0.0))
				"prewarm":
					node.call("prewarm", int(_number(payload, 0.0)))
				"loop", "set_loop":
					node.call("set_loop", _bool_value(payload, true))
				"tier", "set_tier":
					node.call("set_tier", int(_number(payload, 0.0)))
			if node.call("get_effect") != null:
				updated += 1
		if updated == 0:
			return _fail("no live Wanga effect could be loaded for effect_id '%s'" % effect_id, -32000)
		return _ok({"effect_id": effect_id, "event": event_name, "mode": "playback", "updated": updated})
	var payload_text := ""
	if typeof(payload) == TYPE_STRING:
		payload_text = payload
	elif payload != null:
		payload_text = JSON.stringify(payload)
	for node in nodes:
		node.call("emit_custom_event", event_name, payload_text)
	return _ok({"effect_id": effect_id, "event": event_name, "mode": "custom", "updated": nodes.size()})


# ---------------------------------------------------------------------------
# Scene, file and value helpers
# ---------------------------------------------------------------------------

func _edited_scene_root() -> Node:
	if editor_interface != null:
		return editor_interface.get_edited_scene_root()
	return null


func _scan_filesystem() -> void:
	if editor_interface != null:
		editor_interface.get_resource_filesystem().scan()


func _add_node_to_scene(root: Node, node: Node) -> void:
	if undo_redo != null:
		undo_redo.create_action("Wanga: Spawn Effect")
		undo_redo.add_do_method(root, "add_child", node, true)
		undo_redo.add_do_method(node, "set_owner", root)
		undo_redo.add_do_reference(node)
		undo_redo.add_undo_method(root, "remove_child", node)
		undo_redo.commit_action()
	else:
		root.add_child(node, true)
		node.owner = root


func _all_scene_nodes() -> Array:
	var out: Array = []
	var root := _edited_scene_root()
	if root != null:
		out.append(root)
		out.append_array(root.find_children("*", "", true, false))
	return out


func _is_effect_node(node) -> bool:
	return node != null and node.has_method("reload") and node.has_method("get_effect") and node.has_method("emit_custom_event") and node.has_method("get_effect_id")


func _effect_nodes_matching(effect_id: String) -> Array:
	var wanted := effect_id.strip_edges().to_lower()
	var out: Array = []
	for node in _all_scene_nodes():
		if not _is_effect_node(node):
			continue
		if wanted in ["", "*"] or str(node.call("get_effect_id")).to_lower() == wanted:
			out.append(node)
	return out


func _write_text(path: String, text: String) -> bool:
	var f := FileAccess.open(path, FileAccess.WRITE)
	if f == null:
		return false
	f.store_string(text)
	f.close()
	return true


func _parse_value(value) -> Dictionary:
	var t := typeof(value)
	if t == TYPE_BOOL:
		return {"kind": "float", "value": 1.0 if value else 0.0}
	if t == TYPE_INT or t == TYPE_FLOAT:
		return {"kind": "float", "value": float(value)}
	if t == TYPE_ARRAY:
		var nums: Array = []
		for v in value:
			if not _is_number(v):
				return _fail(VALUE_ERROR)
			nums.append(float(v))
		if nums.size() == 4:
			return {"kind": "color", "value": Color(nums[0], nums[1], nums[2], nums[3])}
		return _fail(VALUE_ERROR)
	if t == TYPE_DICTIONARY:
		if value.has("r") and value.has("g") and value.has("b"):
			var a = value.get("a", 1.0)
			if _is_number(value["r"]) and _is_number(value["g"]) and _is_number(value["b"]) and _is_number(a):
				return {"kind": "color", "value": Color(float(value["r"]), float(value["g"]), float(value["b"]), float(a))}
	return _fail(VALUE_ERROR)


func _is_number(v) -> bool:
	var t := typeof(v)
	return t == TYPE_INT or t == TYPE_FLOAT


func _number(value, fallback: float) -> float:
	if _is_number(value):
		return float(value)
	if typeof(value) == TYPE_BOOL:
		return 1.0 if value else 0.0
	if typeof(value) == TYPE_STRING and String(value).is_valid_float():
		return String(value).to_float()
	return fallback


func _bool_value(value, fallback: bool) -> bool:
	var t := typeof(value)
	if t == TYPE_BOOL:
		return value
	if _is_number(value):
		return float(value) != 0.0
	if t == TYPE_STRING:
		var text := String(value).strip_edges().to_lower()
		if text in ["true", "1", "on", "yes"]:
			return true
		if text in ["false", "0", "off", "no"]:
			return false
	return fallback


func _as_string(value) -> String:
	return value if typeof(value) == TYPE_STRING else ""


func _safe_id(raw) -> String:
	if typeof(raw) != TYPE_STRING:
		return ""
	var text: String = raw
	if text.strip_edges().is_empty():
		return ""
	for ch in text:
		if (ch >= "a" and ch <= "z") or (ch >= "A" and ch <= "Z") or (ch >= "0" and ch <= "9") or ch == "_" or ch == "-":
			continue
		return ""
	return text


func _safe_ext(raw: String, fallback: String) -> String:
	if raw.is_empty():
		return fallback
	if raw in SHADER_EXTENSIONS:
		return raw
	return ""
