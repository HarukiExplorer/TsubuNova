@tool
extends Node3D
## Full Wanga VFX renderer node (runtime ABI 3).
##
## Owns one `WangaEffect` (RefCounted GDExtension class), advances it, and draws:
##   * sprites (renderer_kind 0): camera-facing billboard quads with HDR vertex color,
##     additive/alpha blending, and the procedural shape code in UV2.x (seed in UV2.y).
##   * ribbons and beams (renderer_kind 1/2): camera-facing strips built from the runtime's
##     world-space `trail_points()` (16 floats per sample), grouped by (emitter, strand).
##   * mesh particles (renderer_kind 3): cached procedural meshes (7 kinds) drawn with a
##     MultiMesh per (emitter, mesh_kind, blend); instance transforms use the emitter's
##     world_matrix rotation/scale and each particle's world position/size.
## Particle and trail positions are already world-space (the runtime applies the emitter
## hierarchy), so the draw children use `top_level = true`.
##
## Runtime events and custom events arrive on the `wanga_event` signal.
##
## NOTE: this script is written for Godot 4.x (4.2+) but was not run in-engine here because
## Godot is not installed in the build environment.

signal wanga_event(event_name: String, payload: String)

@export_file("*.json") var effect_json_path: String = ""
@export var auto_play: bool = true
@export var prewarm_steps: int = 0
## Simulation tier: 0 ultra, 1 standard, 2 mobile, 3 fallback. Changing it rebuilds the
## runtime at t = 0 with proportionally clamped capacities.
@export_range(0, 3, 1) var tier: int = 0
@export var speed: float = 1.0

## The live WangaEffect instance (null until a valid effect is loaded).
var effect = null
var last_error: String = ""

var _applied_tier: int = 0
var _emitters: Dictionary = {}
var _mesh_cache: Dictionary = {}
var _mesh_instances: Dictionary = {}
var _materials: Dictionary = {}

var _sprite_add: MeshInstance3D = null
var _sprite_alpha: MeshInstance3D = null
var _trail_add: MeshInstance3D = null
var _trail_alpha: MeshInstance3D = null
var _nodes_ready: bool = false


func _ready() -> void:
	_ensure_render_nodes()
	# The bridge validates a spawned node by calling reload() before adding it to the scene.
	if effect == null and effect_json_path != "":
		reload()


func _ensure_render_nodes() -> void:
	if _nodes_ready:
		return
	_nodes_ready = true
	_sprite_add = _make_immediate_node("WangaSpritesAdditive", false)
	_sprite_alpha = _make_immediate_node("WangaSpritesAlpha", true)
	_trail_add = _make_immediate_node("WangaTrailsAdditive", false)
	_trail_alpha = _make_immediate_node("WangaTrailsAlpha", true)


func _make_immediate_node(node_name: String, alpha_blend: bool) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	mi.name = node_name
	var im := ImmediateMesh.new()
	mi.mesh = im
	mi.material_override = _material_for_additive(not alpha_blend)
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	mi.top_level = true
	add_child(mi)
	return mi


func _material_for_additive(additive: bool) -> StandardMaterial3D:
	var key := "add" if additive else "alpha"
	if _materials.has(key):
		return _materials[key]
	var mat := StandardMaterial3D.new()
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mat.vertex_color_use_as_albedo = true
	mat.albedo_color = Color(1.0, 1.0, 1.0, 1.0)
	mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	if additive:
		mat.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
	else:
		mat.blend_mode = BaseMaterial3D.BLEND_MODE_MIX
	mat.cull_mode = BaseMaterial3D.CULL_DISABLED
	mat.disable_receive_shadows = true
	_materials[key] = mat
	return mat


## Parse `.wfx.json` text and build the effect. Returns false on invalid input.
func load_json(text: String) -> bool:
	last_error = ""
	if not ClassDB.class_exists("WangaEffect"):
		last_error = "WangaEffect class is not registered (is the Wanga VFX GDExtension enabled?)"
		push_warning("[WangaVFX] " + last_error)
		return false
	var fx = ClassDB.instantiate("WangaEffect")
	if fx == null:
		last_error = "could not instantiate WangaEffect"
		push_warning("[WangaVFX] " + last_error)
		return false
	if not fx.load_json(text):
		last_error = "WangaEffect.load_json rejected the document"
		push_warning("[WangaVFX] " + last_error)
		return false
	return _accept_effect(fx)


## Load a `.wfx.json` file from disk (or res://) and build the effect.
func load_file(path: String) -> bool:
	effect_json_path = path
	return reload()


## Rebuild the runtime effect from `effect_json_path`. Returns true on success.
## Parses into a local instance first, so a rejected reload keeps the previous live
## effect (and its playback time) instead of clearing it.
func reload() -> bool:
	last_error = ""
	if effect_json_path.strip_edges().is_empty():
		last_error = "effect_json_path is empty"
		push_warning("[WangaVFX] " + last_error)
		return false
	if not ClassDB.class_exists("WangaEffect"):
		last_error = "WangaEffect class is not registered (is the Wanga VFX GDExtension enabled?)"
		push_warning("[WangaVFX] " + last_error)
		return false
	var text := FileAccess.get_file_as_string(effect_json_path)
	if text.is_empty():
		last_error = "could not read effect file '%s'" % effect_json_path
		push_warning("[WangaVFX] " + last_error)
		return false
	var fx = ClassDB.instantiate("WangaEffect")
	if fx == null:
		last_error = "could not instantiate WangaEffect"
		push_warning("[WangaVFX] " + last_error)
		return false
	if not fx.load_json(text):
		last_error = "WangaEffect.load_json rejected '%s'" % effect_json_path
		push_warning("[WangaVFX] " + last_error)
		return false
	# Swap only after the new document is accepted; the old effect was untouched until here.
	return _accept_effect(fx)


func _accept_effect(fx) -> bool:
	_ensure_render_nodes()
	effect = fx
	_applied_tier = 0
	if tier != 0 and effect.has_method("set_tier"):
		if effect.set_tier(tier):
			_applied_tier = tier
		else:
			push_warning("[WangaVFX] tier %d was rejected by the runtime; using tier 0" % tier)
	if prewarm_steps > 0:
		# Prewarm fills the scene at t > 0. restart() would reset it and wipe the prewarm;
		# play() starts from the warmed state (a freshly loaded runtime is Stopped).
		effect.prewarm(prewarm_steps)
		if auto_play:
			effect.play()
	elif auto_play:
		effect.restart()
	_refresh_emitters()
	_clear_render_state()
	return true


func _refresh_emitters() -> void:
	_emitters.clear()
	if effect == null or not effect.has_method("emitters_json"):
		return
	var parsed = JSON.parse_string(effect.emitters_json())
	if typeof(parsed) != TYPE_DICTIONARY:
		return
	var arr = parsed.get("emitters", [])
	if typeof(arr) != TYPE_ARRAY:
		return
	for i in range(arr.size()):
		if typeof(arr[i]) == TYPE_DICTIONARY:
			_emitters[i] = arr[i]


func _clear_render_state() -> void:
	_clear_immediate()
	for key in _mesh_instances.keys():
		var inst: MultiMeshInstance3D = _mesh_instances[key]
		if inst != null:
			inst.visible = false


func _clear_immediate() -> void:
	for mi in [_sprite_add, _sprite_alpha, _trail_add, _trail_alpha]:
		if mi != null and mi.mesh != null:
			var im: ImmediateMesh = mi.mesh
			im.clear_surfaces()


func get_effect():
	return effect


## Effect id parsed from the file name (`<id>.wfx.json`).
func get_effect_id() -> String:
	var file_name := effect_json_path.get_file()
	if file_name.ends_with(".wfx.json"):
		return file_name.substr(0, file_name.length() - 9)
	return file_name.get_basename()


func _process(delta: float) -> void:
	if Engine.is_editor_hint() or effect == null:
		return
	_ensure_render_nodes()
	if tier != _applied_tier:
		set_tier(tier)
	if speed > 0.0:
		effect.advance(delta * speed)
	_drain_events()
	_rebuild_render()


func _drain_events() -> void:
	if effect == null:
		return
	var events = JSON.parse_string(effect.drain_events_json())
	if typeof(events) != TYPE_ARRAY:
		return
	for ev in events:
		if typeof(ev) == TYPE_DICTIONARY:
			wanga_event.emit(str(ev.get("name", "")), str(ev.get("payload", "")))


func play() -> void:
	if effect != null:
		effect.play()


func pause() -> void:
	if effect != null:
		effect.pause()


func toggle() -> void:
	if effect != null:
		effect.toggle()


func stop() -> void:
	if effect != null:
		effect.stop()


func restart() -> void:
	if effect != null:
		effect.restart()


func seek(seconds: float) -> void:
	if effect != null:
		effect.seek(seconds)


func prewarm(steps: int) -> void:
	prewarm_steps = max(steps, 0)
	if effect != null:
		effect.prewarm(prewarm_steps)


func set_loop(looping: bool) -> void:
	if effect != null:
		effect.set_loop(looping)


## Select the simulation tier (0 ultra .. 3 fallback). Returns true when applied.
func set_tier(value: int) -> bool:
	var next := clampi(value, 0, 3)
	tier = next
	if effect == null:
		_applied_tier = next
		return true
	if not effect.has_method("set_tier") or not effect.set_tier(next):
		push_warning("[WangaVFX] runtime rejected tier %d" % next)
		return false
	_applied_tier = next
	_refresh_emitters()
	_clear_render_state()
	return true


## Current runtime tier (0..3).
func get_tier() -> int:
	if effect != null and effect.has_method("tier"):
		return int(effect.tier())
	return _applied_tier


func set_float(param_name: String, value: float) -> bool:
	return effect != null and effect.set_float(param_name, value)


func set_intensity(value: float) -> bool:
	return set_float("intensity", value)


func set_color(param_name: String, value: Color) -> bool:
	return effect != null and effect.set_color(param_name, value)


func set_tint(value: Color) -> bool:
	return set_color("tint", value)


## Deliver a custom (non-playback) event to listeners of `wanga_event`.
func emit_custom_event(event_name: String, payload: String) -> void:
	wanga_event.emit(event_name, payload)


# ---------------------------------------------------------------------------
# Rendering (rebuilt each frame from particles(), trail_points(), emitters_json())
# ---------------------------------------------------------------------------

func _rebuild_render() -> void:
	if not _nodes_ready:
		_ensure_render_nodes()
	_clear_immediate()
	for key in _mesh_instances.keys():
		var hidden: MultiMeshInstance3D = _mesh_instances[key]
		if hidden != null:
			hidden.visible = false
	if effect == null:
		return
	if _emitters.is_empty():
		_refresh_emitters()

	var cam: Camera3D = null
	var vp := get_viewport()
	if vp != null:
		cam = vp.get_camera_3d()
	var cam_pos := Vector3(0.0, 0.0, 10.0)
	var cam_right := Vector3(1.0, 0.0, 0.0)
	var cam_up := Vector3(0.0, 1.0, 0.0)
	if cam != null:
		cam_pos = cam.global_position
		var cb: Basis = cam.global_transform.basis
		var rx := cb.x
		var ry := cb.y
		if rx.length_squared() > 1.0e-10:
			cam_right = rx.normalized()
		if ry.length_squared() > 1.0e-10:
			cam_up = ry.normalized()

	var sprite_add: Array = []
	var sprite_alpha: Array = []
	var mesh_batches: Dictionary = {}
	var particles: PackedFloat32Array = effect.particles()
	var particle_count := int(particles.size() / 16)
	for i in range(particle_count):
		var base := i * 16
		var em := int(particles[base + 13])
		if not _emitters.has(em):
			continue
		var info: Dictionary = _emitters[em]
		var kind := int(info.get("renderer_kind", 0))
		if kind == 0:
			var item := {
				"pos": Vector3(float(particles[base + 0]), float(particles[base + 1]), float(particles[base + 2])),
				"size": float(particles[base + 3]),
				"color": Color(float(particles[base + 4]), float(particles[base + 5]), float(particles[base + 6]), float(particles[base + 7])),
				"sprite": int(particles[base + 14]),
				"seed": float(particles[base + 15]),
			}
			if int(info.get("blend", 0)) == 1:
				sprite_alpha.append(item)
			else:
				sprite_add.append(item)
		elif kind == 3:
			var mesh_kind := int(info.get("mesh_kind", 0))
			var blend := int(info.get("blend", 0))
			var bkey := "%d:%d:%d" % [em, mesh_kind, blend]
			var batch: Dictionary = mesh_batches.get(bkey, {"emitter": em, "mesh_kind": mesh_kind, "blend": blend, "items": []})
			var items: Array = batch["items"]
			var matrix: Array = info.get("world_matrix", [])
			var size := float(particles[base + 3])
			items.append({
				"transform": Transform3D(_basis_from_matrix(matrix, size), Vector3(float(particles[base + 0]), float(particles[base + 1]), float(particles[base + 2]))),
				"color": Color(float(particles[base + 4]), float(particles[base + 5]), float(particles[base + 6]), float(particles[base + 7])),
			})
			batch["items"] = items
			mesh_batches[bkey] = batch

	_draw_sprites_node(_sprite_add, sprite_add, cam_right, cam_up)
	_draw_sprites_node(_sprite_alpha, sprite_alpha, cam_right, cam_up)
	_rebuild_trails(cam_pos, cam_right)
	_rebuild_meshes(mesh_batches)


func _basis_from_matrix(m: Array, size: float) -> Basis:
	if m.size() < 12:
		var k0 := size * 1.2
		return Basis.IDENTITY.scaled(Vector3(k0, k0, k0))
	var bx := Vector3(float(m[0]), float(m[1]), float(m[2]))
	var by := Vector3(float(m[4]), float(m[5]), float(m[6]))
	var bz := Vector3(float(m[8]), float(m[9]), float(m[10]))
	var s: float = maxf(bx.length(), maxf(by.length(), bz.length()))
	if s < 1.0e-6:
		s = 1.0
	var k: float = (size * 1.2) / s
	return Basis(bx * k, by * k, bz * k)


func _draw_sprites_node(node: MeshInstance3D, items: Array, right: Vector3, up: Vector3) -> void:
	if node == null or node.mesh == null:
		return
	var im: ImmediateMesh = node.mesh
	im.clear_surfaces()
	if items.is_empty():
		return
	im.surface_begin(Mesh.PRIMITIVE_TRIANGLES)
	for raw in items:
		var item: Dictionary = raw
		var p: Vector3 = item["pos"]
		var size: float = item["size"]
		if size <= 0.0:
			continue
		var color: Color = item["color"]
		if color.a <= 0.0001:
			continue
		var rx: Vector3 = right * size
		var uy: Vector3 = up * size
		var a: Vector3 = p - rx - uy
		var b: Vector3 = p + rx - uy
		var c: Vector3 = p + rx + uy
		var d: Vector3 = p - rx + uy
		var shape_uv := Vector2(float(int(item["sprite"])) / 12.0, float(item["seed"]))
		_sprite_vertex(im, a, color, Vector2(0.0, 0.0), shape_uv)
		_sprite_vertex(im, b, color, Vector2(1.0, 0.0), shape_uv)
		_sprite_vertex(im, c, color, Vector2(1.0, 1.0), shape_uv)
		_sprite_vertex(im, a, color, Vector2(0.0, 0.0), shape_uv)
		_sprite_vertex(im, c, color, Vector2(1.0, 1.0), shape_uv)
		_sprite_vertex(im, d, color, Vector2(0.0, 1.0), shape_uv)
	im.surface_end()


func _sprite_vertex(im: ImmediateMesh, pos: Vector3, color: Color, uv: Vector2, uv2: Vector2) -> void:
	im.surface_set_color(color)
	im.surface_set_uv(uv)
	im.surface_set_uv2(uv2)
	im.surface_add_vertex(pos)


func _rebuild_trails(cam_pos: Vector3, cam_right: Vector3) -> void:
	if effect == null or not effect.has_method("trail_points"):
		_draw_trail_groups(_trail_add, [], cam_pos, cam_right)
		_draw_trail_groups(_trail_alpha, [], cam_pos, cam_right)
		return
	var pts: PackedFloat32Array = effect.trail_points()
	var count := int(pts.size() / 16)
	if count == 0:
		_draw_trail_groups(_trail_add, [], cam_pos, cam_right)
		_draw_trail_groups(_trail_alpha, [], cam_pos, cam_right)
		return
	var groups: Dictionary = {}
	for i in range(count):
		var b := i * 16
		var em := int(pts[b + 12])
		if not _emitters.has(em):
			continue
		var info: Dictionary = _emitters[em]
		var kind := int(info.get("renderer_kind", 0))
		if kind != 1 and kind != 2:
			continue
		var strand := int(pts[b + 13])
		var key := "%d:%d" % [em, strand]
		var g: Dictionary = groups.get(key, {"emitter": em, "points": []})
		var arr: Array = g["points"]
		arr.append({
			"pos": Vector3(float(pts[b + 0]), float(pts[b + 1]), float(pts[b + 2])),
			"color": Color(float(pts[b + 3]), float(pts[b + 4]), float(pts[b + 5]), float(pts[b + 6])),
			"u": float(pts[b + 9]),
			"width": float(pts[b + 10]),
			"mode": float(pts[b + 11]),
			"branch": float(pts[b + 15]),
		})
		g["points"] = arr
		groups[key] = g
	var add_groups: Array = []
	var alpha_groups: Array = []
	for key in groups.keys():
		var group: Dictionary = groups[key]
		var em := int(group["emitter"])
		var info: Dictionary = _emitters.get(em, {})
		if int(info.get("blend", 0)) == 1:
			alpha_groups.append(group["points"])
		else:
			add_groups.append(group["points"])
	_draw_trail_groups(_trail_add, add_groups, cam_pos, cam_right)
	_draw_trail_groups(_trail_alpha, alpha_groups, cam_pos, cam_right)


func _trail_side(points: Array, index: int, cam_pos: Vector3, fallback_right: Vector3) -> Vector3:
	var p: Vector3 = points[index]["pos"]
	var prev_p: Vector3 = p
	var next_p: Vector3 = p
	if index > 0:
		prev_p = points[index - 1]["pos"]
	if index + 1 < points.size():
		next_p = points[index + 1]["pos"]
	var tangent := next_p - prev_p
	if tangent.length_squared() < 1.0e-12:
		return fallback_right
	var to_cam := cam_pos - p
	var side := tangent.cross(to_cam)
	if side.length_squared() < 1.0e-12:
		return fallback_right
	return side.normalized()


func _draw_trail_groups(node: MeshInstance3D, groups: Array, cam_pos: Vector3, cam_right: Vector3) -> void:
	if node == null or node.mesh == null:
		return
	var im: ImmediateMesh = node.mesh
	im.clear_surfaces()
	if groups.is_empty():
		return
	im.surface_begin(Mesh.PRIMITIVE_TRIANGLES)
	for raw in groups:
		var pts: Array = raw
		var n := pts.size()
		if n < 2:
			continue
		for i in range(n - 1):
			var p0: Vector3 = pts[i]["pos"]
			var p1: Vector3 = pts[i + 1]["pos"]
			var w0: float = pts[i]["width"]
			var w1: float = pts[i + 1]["width"]
			var s0 := _trail_side(pts, i, cam_pos, cam_right)
			var s1 := _trail_side(pts, i + 1, cam_pos, cam_right)
			var l0 := p0 - s0 * w0
			var r0 := p0 + s0 * w0
			var l1 := p1 - s1 * w1
			var r1 := p1 + s1 * w1
			var c0: Color = pts[i]["color"]
			var c1: Color = pts[i + 1]["color"]
			var u0: float = pts[i]["u"]
			var u1: float = pts[i + 1]["u"]
			var uv2 := Vector2(float(pts[i]["mode"]), float(pts[i]["branch"]))
			_trail_vertex(im, l0, c0, Vector2(u0, 0.0), uv2)
			_trail_vertex(im, r0, c0, Vector2(u0, 1.0), uv2)
			_trail_vertex(im, l1, c1, Vector2(u1, 0.0), uv2)
			_trail_vertex(im, r0, c0, Vector2(u0, 1.0), uv2)
			_trail_vertex(im, r1, c1, Vector2(u1, 1.0), uv2)
			_trail_vertex(im, l1, c1, Vector2(u1, 0.0), uv2)
	im.surface_end()


func _trail_vertex(im: ImmediateMesh, pos: Vector3, color: Color, uv: Vector2, uv2: Vector2) -> void:
	im.surface_set_color(color)
	im.surface_set_uv(uv)
	im.surface_set_uv2(uv2)
	im.surface_add_vertex(pos)


func _mesh_resource(kind: int) -> Mesh:
	if _mesh_cache.has(kind):
		return _mesh_cache[kind]
	var mesh: Mesh = null
	match kind:
		0:
			var m0 := SphereMesh.new()
			m0.radius = 0.5
			m0.height = 1.0
			m0.radial_segments = 16
			m0.rings = 8
			mesh = m0
		1:
			var m1 := PrismMesh.new()
			m1.size = Vector3(0.8, 1.4, 0.8)
			mesh = m1
		2:
			var m2 := BoxMesh.new()
			m2.size = Vector3(0.8, 0.8, 0.8)
			mesh = m2
		3:
			var m3 := TorusMesh.new()
			m3.inner_radius = 0.30
			m3.outer_radius = 0.50
			m3.rings = 24
			m3.ring_segments = 8
			mesh = m3
		4:
			var m4 := CylinderMesh.new()
			m4.top_radius = 0.06
			m4.bottom_radius = 0.28
			m4.height = 1.4
			m4.radial_segments = 10
			m4.rings = 4
			mesh = m4
		5:
			var m5 := BoxMesh.new()
			m5.size = Vector3(0.5, 1.6, 0.28)
			mesh = m5
		_:
			var m6 := TorusMesh.new()
			m6.inner_radius = 0.26
			m6.outer_radius = 0.50
			m6.rings = 32
			m6.ring_segments = 12
			mesh = m6
	if mesh == null:
		var fallback := SphereMesh.new()
		fallback.radius = 0.5
		fallback.height = 1.0
		mesh = fallback
	_mesh_cache[kind] = mesh
	return mesh


func _rebuild_meshes(batches: Dictionary) -> void:
	for key in _mesh_instances.keys():
		if not batches.has(key):
			var stale: MultiMeshInstance3D = _mesh_instances[key]
			stale.visible = false
			if stale.multimesh != null:
				stale.multimesh.instance_count = 0
	for key in batches.keys():
		var batch: Dictionary = batches[key]
		var items: Array = batch["items"]
		if items.is_empty():
			continue
		var bkey: String = key
		var inst: MultiMeshInstance3D = _mesh_instances.get(bkey)
		if inst == null:
			inst = MultiMeshInstance3D.new()
			inst.name = "WangaMesh_" + bkey.replace(":", "_")
			inst.material_override = _material_for_additive(int(batch["blend"]) == 0)
			inst.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
			inst.top_level = true
			add_child(inst)
			_mesh_instances[bkey] = inst
		var mm := MultiMesh.new()
		mm.transform_format = MultiMesh.TRANSFORM_3D
		mm.use_colors = true
		mm.mesh = _mesh_resource(int(batch["mesh_kind"]))
		mm.instance_count = items.size()
		for i in range(items.size()):
			var it: Dictionary = items[i]
			mm.set_instance_transform(i, it["transform"])
			mm.set_instance_color(i, it["color"])
		inst.multimesh = mm
		inst.visible = true
