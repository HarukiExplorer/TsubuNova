# Wanga VFX Studio

Standalone Rust VFX & procedural shader authoring studio + portable runtime + MCP engine bridge server built from the design pack in [`../docs/rust-vfx`](../docs/rust-vfx). Effects are plain-text `.wfx.json` documents.

- **Editor:** `wanga-studio` (`egui` + `egui_dock` + `wgpu`) — `WANGA_VFX // STUDIO` (5 modes: `01/ VIEWPORT`, `02/ NODE GRAPH`, `03/ PARTICLE LAB`, `04/ MATERIAL LAB`, `05/ SEQUENCER`). The preview tier selector rebuilds the GPU simulation with the selected tier's particle budget. Quick export calls the shared bundle exporter (`wanga export --target three`) into `exports/`.
- **Material Lab:** 36 procedural PBR & optical shaders surpassing Caldera (24 Bathhouse + 12 crystal/hard-light/contour/chrome/caustics/flesh/tentacle/bismuth/labradorite/knurl/diffraction/magma), live WGSL editor, Prompt-to-Material synthesis, PBR PNG map baker (Albedo, Roughness, IoR Specular, Metallic, Normals, Height, Alpha, AO, plus Emissive and Curvature), and 7-dialect shader exporter that writes the accompanying maps with the shader. Bound mesh emitters persist optional optical settings (`material_optical`) alongside `material_wgsl` across `.wfx.json`, Undo/Redo, and headless renders
- **MCP Server & Live Bridges:** `wanga mcp` (19 JSON-RPC 2.0 tools) + `wanga bridge` loopback TCP bridges for Unreal Engine 5 (`:47701`), Unity Editor (`:47702`), and Godot 4 (`:47703`)
- **CLI:** `wanga` — `validate`, `canonicalize`, `info`, `render`, `render-preset`, `sheet`, `material-sheet`, `material-bake`, `export`, `mcp`, `bridge`, `bench`
- **Runtime (ABI 3):** `wanga-runtime` — deterministic CPU solver with playback clock, events, 16-float particles, per-emitter render metadata (sprite/ribbon/beam/mesh, world matrices), and world-space ribbon/beam centerline trail samples. Active parameters are only `intensity` (float, 0..4) and `tint` (colour). Scalability tiers 0..3 (ultra, standard, mobile, fallback) clamp total enabled capacity proportionally through `wanga_format::scaled_capacities`. C ABI (`wanga-ffi`), WebAssembly (`wanga-wasm`), Godot GDExtension (`wanga-godot`), and engine plugins under `plugins/`

## Workspace

| Crate | Path | What it does |
|---|---|---|
| `wanga-core` | `crates/wanga-core` | Math, RNG (Philox), curves, gradients, noise, schedule, active parameters |
| `wanga-format` | `crates/wanga-format` | `.wfx.json` schema (`Mesh`/`Ribbon`/`Beam`/`Sprite`, `Cone`/`Torus`/`Helix`, colliders, `SwirlField`, 13 sprites, PNG flipbooks), validation, emitter hierarchy transforms, scalability tiers, GPU uniform packing |
| `wanga-library` | `crates/wanga-library` | 10 cinema multi-renderer presets, 39 composable parts, 13 sprite showcases, 8 HDR palettes, custom parts JSON, offline Prompt-to-VFX |
| `wanga-material` | `crates/wanga-material` | 36 procedural PBR & optical shader specs, sculpted 3D meshes (Caldera calibration ball, crystal cluster, torus knot, relief plate + VFX meshes), Prompt-to-Material WGSL synthesizer, 7-target shader codegen |
| `wanga-sim-cpu` | `crates/wanga-sim-cpu` | Deterministic fixed-step CPU solver (Tier 0 fallback, truth model) with tier-budget constructor |
| `wanga-sim-gpu` | `crates/wanga-sim-gpu` | WGSL compute spawn/update/clear solver (wgpu 24) with CPU parity test and tier-budget constructor |
| `wanga-render` | `crates/wanga-render` | Depth-tested HDR 3D PBR Mesh + Ribbon + Recursive Spectral Beam + Sprite/Flipbook renderer with emitter transforms, AgX/AgX Punchy/PBR Neutral/ACES post, Overdraw/Split compare, and 3-pass `MaterialRenderer` |
| `wanga-mcp` | `crates/wanga-mcp` | Stdio JSON-RPC 2.0 MCP server (19 tools, 4 resources), shared engine bundle exporter, loopback TCP bridge client for Unreal / Unity / Godot |
| `wanga-cli` | `crates/wanga-cli` | `wanga` binary: validate / render / render-preset / sheet / material-sheet / material-bake / export / mcp / bridge / bench |
| `wanga-editor` | `crates/wanga-editor` | `wanga-studio` desktop editor: 5 workspaces incl. `04/ MATERIAL LAB`, Undo/Redo, 3D translate/scale gizmo dragging (no rotation handle), PNG flipbook import with undo snapshots, active tier simulation rebuild, shared exporter quick export, Prompt-to-VFX & Prompt-to-Material (offline synthesis) |
| `wanga-runtime` | `crates/wanga-runtime` | Engine-agnostic runtime (ABI 3): playback clock, active parameters, events, 16-float particles, emitter render metadata, world-space trail centerlines |
| `wanga-ffi` | `crates/wanga-ffi` | C ABI (`include/wanga_runtime.h`, cdylib) for native engines |
| `wanga-wasm` | `crates/wanga-wasm` | Plain wasm32 cdylib C ABI (no wasm-bindgen) for the web |
| `wanga-godot` | `crates/wanga-godot` | Godot 4 GDExtension (`WangaEffect` class); standalone crate, not in the workspace |

## Commands

```powershell
Set-Location wanga-vfx

# Full workspace tests (unit + GPU compute/render/material parity + MCP loopback bridge)
cargo test --workspace

# Desktop Studio (modes: viewport | graph | lab | material | sequencer)
cargo run -p wanga-editor -- --mode material

# Headless VFX & 36-Material contact sheets + hero renders
cargo run -q -p wanga-cli -- sheet --out renders/wanga_asset_sheet.png
cargo run -q -p wanga-cli -- material-sheet --out renders/wanga_material_sheet.png
cargo run -q -p wanga-cli -- render-preset orbital_singularity --out renders/hero_orbital_singularity.png
cargo run -q -p wanga-cli -- material-bake bismuth_hopper --size 1024 --target unreal

# MCP server (stdio) & live engine bridges
cargo run -q -p wanga-cli -- mcp
cargo run -q -p wanga-cli -- bridge all status

# Engine bundle exports (shared exporter + manifest)
cargo run -q -p wanga-cli -- export examples/kinetic_burst_04.wfx.json --target three   # three | unreal | unity | godot | json
cargo run -q -p wanga-cli -- export examples/render_kinds.wfx.json --target three

# Rebuild native artifacts and web/Godot runtimes
cargo build -p wanga-ffi --release
cargo build -p wanga-wasm --target wasm32-unknown-unknown --release
Copy-Item target\wasm32-unknown-unknown\release\wanga_wasm.wasm plugins\three\wanga_runtime.wasm -Force
cargo build --release --manifest-path crates/wanga-godot/Cargo.toml
node plugins/three/test/runtime.test.mjs
```

## Runtime ABI 3 contract

- **Particle pack (64 bytes, 16 floats):** `[x,y,z, size, r,g,b,a, vx,vy,vz, age_norm, age_sec, emitter_index, sprite, seed]`. Positions, velocities and sizes are world-space after emitter hierarchy transforms (`parent`, `origin`, `rotation_quat`, `scale`). HDR colour already includes gradient, tint, emissive and intensity.
- **Emitter metadata (272 bytes in C):** `index`, `renderer_kind` (0 sprite, 1 ribbon, 2 beam, 3 mesh), `sprite` (0..12), `mesh_kind` (0 orb, 1 crystal, 2 block, 3 ring, 4 tentacle, 5 monolith, 6 torus), `blend` (0 additive, 1 alpha), `alignment` (0 billboard, 1 velocity), `trail_segments`, `branch_depth`, `parent_index`, `sim_space`, `capacity`, `softness`, `dispersion`, `stretch`, `size_scale`, `emissive`, `color[4]`, `world_matrix[16]`, `render_matrix[16]`, `id[64]`. Both matrices are column-major; `world_matrix = parent_world * T(origin) * R * S`.
- **Trail point pack (64 bytes, 16 floats):** `[x,y,z, r,g,b,a, seed, age_norm, s, width, mode, emitter_index, strand_id, strand, branch_depth]`. World-space ribbon/beam centerlines; `width` is half-width in metres; `mode` 0 ribbon, 1 beam. Expansion into camera-facing strips and fragment shading are documented in `crates/wanga-ffi/include/wanga_runtime.h`.
- **Parameters:** only `intensity` and `tint` are valid active parameters; the validator rejects other runtime parameter names and kinds. `set_vec3` was removed from runtime, FFI, wasm, GDExtension and all plugins.
- **Tiers:** `set_tier` (C, wasm, Unity, Godot, Unreal `Tier` property) rebuilds the CPU simulation at t = 0 with capacities clamped by the selected tier's `max_particles` budget; the editor rebuilds its GPU simulation the same way. A finished effect becomes paused after a tier rebuild.

## Plugins & Live MCP Bridges

| Target | Folder | Live Bridge | Status |
|---|---|---|---|
| three.js (`@wanga-vfx/three`) | `plugins/three` | CLI export | Full renderer: sprites (13 shapes), ribbon/beam strips from trail points, 7 procedural mesh kinds, transforms, additive/alpha, tiers. 16/16 Node tests pass against built wasm; not yet run in a browser with a real three.js install |
| Unreal Engine 5 | `plugins/unreal/WangaVFX` | `Scripts/WangaMcpBridge.py` (`127.0.0.1:47701`) | ABI 3 C++ full renderer with ProceduralMesh sprites, ribbon/beam strips, 7 mesh kinds, transforms, tier support + Python bridge. Compiled and linked with UE 5.8.4 (Editor and Game targets); visual PIE run and material assets not verified |
| Unity 2022.3+ UPM | `plugins/unity/com.wangavfx.runtime` | `Editor/WangaMcpBridge.cs` (`127.0.0.1:47702`) | ABI 3 C# full renderer for sprites, ribbons/beams and 7 mesh kinds with URP, HDRP and Built-in RP SubShaders + Editor bridge. Batchmode compile/smoke pass in Unity 6000.5.4f1 and 2022.3.22f1; URP/HDRP scene draws not verified |
| Godot 4 GDExtension | `plugins/godot/addons/wanga_vfx` | `wanga_mcp_bridge.gd` (`127.0.0.1:47703`) | ABI 3 GDExtension (rebuilt Windows DLL) with JSON/floats accessors; full GDScript renderer node (billboards, trail strips, mesh MultiMeshes) and bridge. Not parsed or run in-engine (Godot is not installed here) |

All three live bridges use the same newline-delimited JSON-RPC methods: `ping`, `push_effect`,
`push_material`, `set_param` (active parameters only: `intensity` float, `tint` colour) and
`trigger_event` (playback controls, `tier`/`set_tier`, or a custom event). Socket I/O runs
off the editor UI thread (background threads in Unity and Unreal, non-blocking per-connection
buffers in Godot). Missing effects, rejected parameters, unsupported shader extensions,
requests over 8 MiB, and reloads that fail after a push return JSON-RPC errors instead of `ok`.
All three bridges read `WANGA_BRIDGE_<ENGINE>_ADDR` (loopback `host:port`) and
`WANGA_BRIDGE_<ENGINE>_PORT` (default 47701/47702/47703), with `_ADDR` taking priority. See
each plugin README for paths and reply fields.

## Targets and limits

- **Minimum GPU:** NVIDIA GeForce RTX 3060 (12 GB) for full real-time effects at desktop settings. The CPU reference solver and lower tiers run on weaker hardware, with reduced particle budgets.
- **Desktop renderer:** `wanga-render` applies the same emitter render matrix and max scale to sprites, ribbons, beams and meshes as the runtime trail/mesh plugins. CPU/GPU compute solvers remain effect-space; transform composition happens at render time.
- **Plugin verification:** Unreal and Unity were compiled on this machine against the real engines; Godot was not installed, so the Godot scripts could not be parsed or run. No plugin was visually reviewed in a game scene, so shader appearance, URP/HDRP draw behaviour, Unreal material setup (no `.uasset` materials are shipped) and Godot API details need an in-engine check. three.js tests use a fake three namespace; GLSL compilation and real three.js rendering were not run.
- **three.js limits:** custom Material Lab WGSL is not compiled in JS; material ids fall back to generic procedural mesh shading. Textures are not loaded by the built-in helper.
- **Unreal limits:** materials are not bundled; assign two-sided vertex-colour materials (see the plugin README). Rendering rebuilds ProceduralMesh sections on the CPU each tick, using the deterministic CPU solver, not a Niagara GPU renderer.
- **Unity limits:** the package renders with per-frame CPU-built meshes and GPU shaders; runtime tests and shader compilation passed, but no URP/HDRP scene draw was run. The native `wanga_ffi` library must be copied into `Assets/Plugins/`.
- **Godot limits:** the GDExtension DLL is built for Windows x64 only; scripts are untested in-engine.
- **Editor/format limits:** node-graph rotation and mesh rotation handles are not implemented (translate and scale only). `wanga export` and the MCP `export_engine_bundle` tool share one exporter and write the canonical document, target plugin/runtime files and a `wanga.export.json` manifest that lists every written file; the editor quick export calls that same exporter with the three.js target. Prompt-to-VFX / Prompt-to-Material are deterministic offline synthesizers; no external LLM provider is called. Textures load relative to the `.wfx.json` folder; PNG imports over 4096 px or 16,777,216 pixels are rejected, and documents hold at most 128 assets.

## Renders & Handoffs

- VFX + 13 Sprites contact sheet: [`renders/wanga_asset_sheet.png`](renders/wanga_asset_sheet.png)
- 36-Material Shader Ball contact sheet: [`renders/wanga_material_sheet.png`](renders/wanga_material_sheet.png)
- Per-wave engineering handoffs: [`../docs/rust-vfx/waves`](../docs/rust-vfx/waves)
