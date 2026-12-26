# Wanga VFX — Godot 4 addon (GDExtension)

The addon registers a `WangaEffect` class (extends `RefCounted`) implemented in Rust with
[gdext](https://godot-rust.github.io) (`crates/wanga-godot`, godot 0.5.6) and backed by
`wanga-runtime` **ABI revision 3**. It ships a full renderer node script
(`wanga_effect_node.gd`, extends `Node3D`) that draws sprites, ribbons, beams and mesh
particles from the runtime's render data.

> **Status:** the GDExtension crate compiles to a Windows x64 library
> (`addons/wanga_vfx/bin/wanga_godot.dll`, ABI 3, rebuilt with `set_tier`/`tier`,
> `emitters_json()` and `trail_points()`). Godot is not installed in the environment where
> this repo was assembled, so the addon and the GDScript renderer were **not loaded, parsed
> or run inside Godot**. Linux/macOS libraries must be built on those platforms (see below).

## Layout

```
plugins/godot/
  addons/wanga_vfx/
    plugin.cfg                 # editor plugin descriptor
    plugin.gd                  # checks native library & auto-starts the MCP bridge
    wanga_mcp_bridge.gd        # Godot 4 Editor live MCP bridge (127.0.0.1:47703)
    wanga_effect_node.gd       # @tool Node3D full renderer (sprites/ribbons/beams/meshes)
    wanga_vfx.gdextension      # library paths per platform, entry_symbol = gdext_rust_init
    bin/wanga_godot.dll        # built from crates/wanga-godot (Windows x64, ABI 3)
  README.md
crates/wanga-godot/            # Rust GDExtension source (standalone crate, not in the workspace)
```

## Enable the addon

1. Copy `addons/wanga_vfx/` into your project's `res://addons/` folder.
2. **Project → Project Settings → Plugins → Wanga VFX → Enable**.
3. Put your `.wfx.json` files in `res://effects/`.
4. Add a `Node3D` with `wanga_effect_node.gd` and set `effect_json_path` to the effect file.

## Rebuild the native library

```bash
cd crates/wanga-godot
cargo build --release
# Windows x64:
cp target/release/wanga_godot.dll ../../plugins/godot/addons/wanga_vfx/bin/wanga_godot.dll
# Linux / macOS: build on that platform and copy the .so/.dylib into addons/wanga_vfx/bin/
```

## GDScript API (`WangaEffect`)

```gdscript
var fx := WangaEffect.new()
fx.load_json(FileAccess.get_file_as_string("res://effects/kinetic_burst_04.wfx.json"))
# or: fx.load_file("/abs/path/kinetic_burst_04.wfx.json")
fx.restart()

func _process(delta: float) -> void:
    fx.advance(delta)
    var packed: PackedFloat32Array = fx.particles()   # 16 floats per particle
    var events: Array = JSON.parse_string(fx.drain_events_json())
```

| Method | Description |
|---|---|
| `load_json(text) -> bool`, `load_file(path) -> bool` | Build the effect (returns false and logs an error on invalid input) |
| `play()`, `pause()`, `toggle()`, `stop()`, `restart()`, `seek(sec)`, `prewarm(steps)`, `set_loop(bool)` | Playback control |
| `advance(dt)` | Advance by `dt` seconds (fixed-step accumulator, only while playing) |
| `time()`, `duration()`, `fps()`, `state()`, `particle_count()`, `loops()` | Clock and state (`state`: 0 stopped, 1 playing, 2 paused, 3 finished) |
| `set_float(name, v)`, `set_color(name, Color)`, `get_float(name)` | Active parameters only: `intensity` (float, 0..4) and `tint` (colour); clamped to document min/max. `set_vec3` was removed in ABI 3. `get_float` returns NaN when missing |
| `set_tier(tier: int) -> bool`, `tier() -> int` | Scalability tier 0 ultra, 1 standard, 2 mobile, 3 fallback. Rebuilds the simulation at t = 0 with capacities clamped proportionally to the tier's `max_particles` budget |
| `emitters_json() -> String` | `{"emitters":[...]}` indexed like `emitter_index`: `renderer_kind` (0 sprite, 1 ribbon, 2 beam, 3 mesh), `sprite`, `mesh_kind`, `blend`, `alignment`, `trail_segments`, `branch_depth`, `parent_index`, `sim_space`, `capacity`, `softness`, `dispersion`, `stretch`, `size_scale`, `emissive`, `color`, `world_matrix` (16 column-major), `render_matrix`, `material` |
| `particles() -> PackedFloat32Array` | Live particles, 16 floats each: `[x, y, z, size, r, g, b, a, vx, vy, vz, age_norm, age_sec, emitter_index, sprite, seed]` — world-space (emitter transforms applied); `sprite` is the procedural shape code 0..12 (glow, spark, star, shard, petal, smoke, ring, rune, bolt, orb, prism, caustic, contour); `seed` is 0..1 |
| `trail_points() -> PackedFloat32Array` | Ribbon/beam centerline samples, 16 floats each: `[x, y, z, r, g, b, a, seed, age_norm, s, width, mode, emitter_index, strand_id, strand, branch_depth]` — world-space; `width` is half-width in metres; `mode` 0 ribbon / 1 beam |
| `drain_events_json() -> String` | JSON array `[{"name","payload","time"}]` — `started`, `looped`, `finished`, `audio_cue` |

`examples/kinetic_burst_04.wfx.json` is also available from
`wanga export --target godot`, which writes the document plus a ready `wanga_effect_usage.gd`
and `wanga_effect_node.gd`.

## Scene node (`wanga_effect_node.gd`)

Attach `wanga_effect_node.gd` to a **`Node3D`** and set `effect_json_path` to a `.wfx.json`
file. Exported properties: `effect_json_path`, `auto_play`, `prewarm_steps`, `tier` (0..3),
`speed`.

- **Sprites**: per-particle camera-facing billboard quads drawn with an `ImmediateMesh`;
  HDR vertex color, additive or alpha material (`StandardMaterial3D`, unshaded, vertex color
  as albedo, culling disabled). The procedural shape code and seed are passed in UV2
  (`shape/12`, `seed`) so a custom spatial shader can implement the 13 shapes.
- **Ribbons and beams**: `trail_points()` are grouped by `(emitter_index, strand_id)` and
  expanded into camera-facing strips: `side = normalize(cross(tangent, camera - point))`,
  vertices `point +/- side * width`, per-vertex color, UV `u = s`, `v = 0/1`, UV2 =
  `(mode, branch_depth)`. Additive and alpha emitters use separate meshes.
- **Meshes**: seven cached procedural meshes (`SphereMesh`, `PrismMesh`, `BoxMesh`,
  `TorusMesh`, `CylinderMesh`) cover `mesh_kind` 0..6. One `MultiMeshInstance3D` per
  `(emitter, mesh_kind, blend)` draws all live mesh particles; each instance transform uses
  the emitter's `world_matrix` rotation/scale and the particle's world position/size, with
  per-instance color.
- Draw children use `top_level = true` because particle and trail coordinates are already
  world-space.

Methods mirror the runtime (`reload()`, `load_file(path)`, `load_json(text)`,
`get_effect()`, `get_effect_id()`, playback methods, `set_float`, `set_color`,
`set_intensity(value)`, `set_tint(color)`, `set_tier(value)`, `get_tier()`,
`emit_custom_event(name, payload)`). `tier` changes are applied on the next frame if set
directly on the property; `set_tier()` applies immediately.

## Live MCP bridge (`127.0.0.1:47703`)

`plugin.gd` auto-starts `wanga_mcp_bridge.gd` when the addon is enabled (override the loopback
endpoint with `WANGA_BRIDGE_GODOT_ADDR=127.0.0.1:<port>` or `WANGA_BRIDGE_GODOT_PORT`; `_ADDR` wins). `_process` polls the server and every client without
blocking: each connection keeps its own receive buffer, so a partial line waits for the rest
of the request and several newline-delimited requests in one packet are answered in order.
Replies are queued per connection and sent with `put_partial_data`.

- `push_effect` writes `res://wanga_generated/effects/<id>.wfx.json`, rescans the filesystem,
  reloads every `wanga_effect_node.gd` node in the edited scene whose `effect_json_path` has
  that id, and with `spawn: true` (MCP default) adds `WangaEffect_<id>` (a `Node3D` with the
  node script and the pushed path, undoable) to the edited scene root when none matches.
  Reply: `written`, `effect_id`, `spawned`, `reloaded`.
- `push_material` writes `res://wanga_generated/shaders/<id>.<shader_ext>` and, when
  `maps_dir` is set, copies its PNG maps into `res://wanga_generated/textures/<id>/`. Reply:
  `written`, `shader_ext`, `maps_dir`, `maps_copied`.
- `set_param` sets `name` on matching scene nodes (`effect_id` empty or `*` = all): number →
  `set_float` (`intensity`), 4-element `[r,g,b,a]` / `{r,g,b,a}` → `set_color` (`tint`).
  3-element vectors are rejected (vec3 parameters were removed in ABI 3). Reply: `effect_id`,
  `name`, `value_type`, `updated`.
- `trigger_event` handles playback names (`play`, `pause`, `toggle`, `stop`, `restart`, `seek`,
  `prewarm`, `loop` / `set_loop`, `tier` / `set_tier`) on the node; any other name calls
  `emit_custom_event(name, payload)`, which emits `wanga_event` (non-string payloads are sent
  as JSON). Reply: `mode` (`playback` or `custom`), `updated`.

Unknown parameters, missing effects, missing `maps_dir` folders, missing or unsafe push ids
(letters, digits, `_`, `-` only), unsupported `shader_ext` values (allowed: `wgsl`, `frag`,
`glsl`, `hlsl`, `shader`, `usf`, `gdshader`, `mjs`, `js`), requests over 8 MiB, and pushes
that fail to reload every matching live node return JSON-RPC errors instead of `ok`. `reload()`
parses the new document before replacing the live effect, so a rejected reload keeps the old
effect running. Nodes are loaded and parameters apply in the editor; playback advances when
the scene runs.

## Notes and limits

- The full renderer is implemented in GDScript and was **not executed in Godot** here. Expect
  to adjust material/vertex-color behaviour (especially HDR colors and MultiMesh instance
  colors) for your Godot version and renderer.
- Coordinate system: the runtime uses metres, Y-up, right-handed, the same as Godot 3D.
  Particle and trail positions are world-space. Use the node's render output as-is or parent
  it under a transform that converts units if needed.
- Only Windows x64 is prebuilt here; other platforms need `cargo build --release` on the
  target OS.
- With `prewarm_steps > 0`, `reload()` applies the selected tier, prewarms the new runtime and
  starts it with `play()`, so the warmed particles stay (no `started` event). With
  `prewarm_steps == 0`, `auto_play` uses `restart()`.
