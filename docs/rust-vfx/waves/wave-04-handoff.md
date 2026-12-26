# Wave 04 Handoff — Runtime, C ABI, Wasm, Engine Plugins, Export CLI

Wave 4 turns the studio into a shippable runtime: one engine-agnostic Rust runtime, a C ABI
and header, a plain WebAssembly build, the three.js / Godot / Unity / Unreal integrations and
`wanga export`.

## 1. What shipped

| Deliverable | Path | Status |
|---|---|---|
| `wanga-runtime` | `wanga-vfx/crates/wanga-runtime/` | Built + 9 tests passing |
| `wanga-ffi` (C ABI + header) | `wanga-vfx/crates/wanga-ffi/` (`include/wanga_runtime.h`) | Built + 2 C-ABI tests passing |
| `wanga-wasm` (plain wasm32 cdylib) | `wanga-vfx/crates/wanga-wasm/` | Host tests 2 passing; `wasm32-unknown-unknown` release build 497,802 bytes |
| `@wanga-vfx/three` | `wanga-vfx/plugins/three/` (`index.js`, `wanga_runtime.wasm`, `test/runtime.test.mjs`) | **7/7 Node tests passing** against the real wasm (Node v26) |
| Godot 4 GDExtension | `wanga-vfx/crates/wanga-godot/` + `wanga-vfx/plugins/godot/addons/wanga_vfx/` | **Compiled** (Windows x64 `wanga_godot.dll`, 4.25 MB, exports `gdext_rust_init` and class `WangaEffect`); not loaded inside Godot (engine not installed) |
| Unity UPM package | `wanga-vfx/plugins/unity/com.wangavfx.runtime/` | C# sources + shader + README; **not compiled** (Unity not installed) |
| Unreal Engine 5 plugin | `wanga-vfx/plugins/unreal/WangaVFX/` | C++ sources + `.uplugin` + `Build.cs` + README; **not compiled** (Unreal not installed) |
| CLI export | `wanga export <file> --target three\|unreal\|unity\|godot\|json [--out DIR]` | Exercised for all 5 targets |

### `wanga-runtime`

- `EffectInstance::{new, from_json, from_file}` wraps `CpuSim` (deterministic fixed-step
  solver) plus a `ParamStore`, playback clock and event queue. No `wgpu` dependency, so it
  builds for native and wasm.
- Playback: `restart()`, `play()` (restarts when finished), `pause()`, `toggle()`, `stop()`,
  `seek(t)` (forward without replay, backward by replay; audio cues already passed are not
  re-emitted), `prewarm(steps)` (warm start, no events), `set_loop(bool)`.
- `advance(dt)` uses an **f64 fixed-step accumulator** (f32 subtraction drifted by one step
  over 5 s in tests) with a 1e-6 s tolerance; loops carry the leftover accumulator into the
  next cycle; a non-looping effect stops in `PlaybackState::Finished`.
- Events: `started`, `looped`, `finished`, `audio_cue` (payload = cue id, time = `at_sec`);
  `drain_events()` / `pop_event()`.
- Parameters: `set_f32` / `set_vec3` / `set_color` validate name and kind, reject non-finite
  values and clamp to the document's `min`/`max`. `intensity` scales HDR rgb; `tint`
  multiplies rgb and alpha.
- `particles()` / `copy_particles()`: `RuntimeParticle` is `#[repr(C)]`, 60 bytes:
  `position[3], size, color[4], velocity[3], age_norm, age, emitter_index, _pad`.
  `to_floats()` gives a 16-float stride (64 bytes) for wasm/JS with one extra pad float.
  Shading mirrors `sprite.wgsl`: `size = size · size_scale · curve(t)`,
  `rgb = gradient(t) · tint · emissive · intensity`, `alpha = gradient(t).a · tint.a`.

### `wanga-ffi` (ABI revision 1)

`wanga_runtime_abi_version`, `wanga_runtime_last_error`, `wanga_runtime_info`,
`wanga_runtime_create(json,len)`, `_destroy`, `_play/_pause/_toggle/_stop/_restart`,
`_advance(dt)`, `_seek(t)`, `_prewarm(steps)`, `_set_loop(u8)`, `_state` (0 stopped,
1 playing, 2 paused, 3 finished), `_time`, `_duration`, `_fps`, `_particle_count`,
`_copy_particles(out,max)`, `_set_f32`, `_set_vec3`, `_set_color`, `_get_f32`,
`_event_count`, `_pop_event(time,name_buf,name_cap,payload_buf,payload_cap)`.
Null handles are safe no-ops; `create` catches panics and reports via `last_error`.

### `wanga-wasm` (plain C ABI, no wasm-bindgen)

- Handle table (`u32` handles, 0 = invalid; freed slots reused).
- Buffer protocol: `wanga_wasm_scratch(len) -> ptr` returns a linear-memory buffer for input
  JSON, output events or packed particles. No allocator exports are needed.
- Exports: `wanga_wasm_abi_version`, `_scratch`, `_create`, `_destroy`, `_play/_pause/_toggle/_stop/_restart`,
  `_advance`, `_seek`, `_set_loop`, `_state`, `_time`, `_duration`, `_fps`,
  `_particle_count`, `_copy_particles(handle, out_ptr_f32, max)` (16 floats/particle),
  `_set_f32/_set_vec3/_set_color/_get_f32` (name passed as ptr+len UTF-8),
  `_drain_events_json(handle, out_ptr, cap)`, `_last_error(out, cap)`.
- Build: `cargo build -p wanga-wasm --target wasm32-unknown-unknown --release` →
  `target/wasm32-unknown-unknown/release/wanga_wasm.wasm` (copied to
  `plugins/three/wanga_runtime.wasm`).

### `plugins/three`

- `loadWangaRuntime(url|Response|ArrayBuffer|typed array)` → `WangaWasm`;
  `WangaEffect.create(wasm, jsonTextOrObject)` with `play/pause/toggle/stop/restart/advance/
  seek/setLoop/setParameter/setColor/setVec3/getParameter/copyParticles/drainEvents/destroy`.
- `createThreeEffect(THREE, wasm, json, options)` builds a `THREE.Points` with a custom
  additive `ShaderMaterial` (attributes `position`, `aColor` vec4, `aSize`), fills buffers
  from `copyParticles()`, forwards events via `onEvent`, updates pixel scale from camera FOV
  (`syncProjection`), and frees native resources in `dispose()`.
- Node test uses a tiny fake `THREE` stand-in so the helper logic runs without three.js
  installed; `three` is an optional peer dependency.

### Engine integrations

- **Godot 4:** `crates/wanga-godot` is a standalone crate (own `[workspace]`, edition 2024,
  `godot = "0.5.6"`, not a member of the main workspace to keep editor builds light).
  Registers `WangaEffect` (`RefCounted`) with `load_json`, `load_file`, playback methods,
  `set_float/set_vec3/set_color/get_float`, `particles() -> PackedFloat32Array`,
  `drain_events_json()`. Addon files: `plugin.cfg`, `plugin.gd` (warns on missing library),
  `wanga_vfx.gdextension` (`entry_symbol = "gdext_rust_init"`), `bin/wanga_godot.dll`.
- **Unity 2022.3+:** `package.json`, asmdef, `WangaRuntimeNative.cs` (P/Invoke to
  `wanga_ffi`), `WangaEffect.cs` (`IDisposable` managed wrapper), `WangaEffectRenderer.cs`
  (MonoBehaviour advancing the effect and rebuilding a camera-facing quad mesh with HDR
  vertex colours, forwarding events to a `UnityEvent`), `Shaders/WangaAdditive.shader`.
- **Unreal 5.3+:** `WangaVFX.uplugin` (external `WangaRuntime` module + `WangaVFX` module),
  `WangaRuntime.Build.cs` (links/ships `wanga_ffi` per platform; put the built library in
  `Source/WangaRuntime/lib/<Platform>/`), `UWangaEffectComponent` (loads JSON, ticks playback,
  Blueprint API, `OnWangaEvent`, `GatherParticles`, metres→centimetres) and `AWangaEffectActor`
  (ProceduralMesh CPU billboard renderer). Header copy in `Source/WangaRuntime/include/`.

### CLI export

`wanga export` writes `<effect-id>.wfx.json` (canonical), `wanga.export.json` (target,
runtime ABI, effect metadata, emitters, parameters, events, audio cues, bounds, particle
pack layout, notes) and target files:

| Target | Extra files |
|---|---|
| `three` | `index.js`, `wanga_runtime.wasm`, `package.json` (exports `./effect` and `./wanga_runtime.wasm`) |
| `unreal` | `wanga_runtime.h`, `wanga.export.json` |
| `unity` | `Runtime/{WangaRuntimeNative,WangaEffect,WangaEffectRenderer}.cs`, `Shaders/WangaAdditive.shader`, `wanga_runtime.h` |
| `godot` | `wanga_runtime.h`, `wanga_effect_usage.gd` (GDScript example) |
| `json` | document + manifest only |

Default output folder: `exports/<effect-id>-<target>/`.

## 2. Verification run

| Check | Command | Result |
|---|---|---|
| Runtime / FFI / Wasm host tests | `cargo test -p wanga-runtime -p wanga-ffi -p wanga-wasm` | 9 + 2 + 2 passed |
| Wasm release build | `cargo build -p wanga-wasm --target wasm32-unknown-unknown --release` | ok, 497,802 bytes |
| three.js Node test | `node plugins/three/test/runtime.test.mjs` | **7/7 passed** |
| Godot GDExtension build | `cd crates/wanga-godot && cargo build --release` | ok, `wanga_godot.dll` 4,253,184 bytes; `gdext_rust_init` + `WangaEffect` found in binary |
| CLI export (all targets) | `wanga export examples/kinetic_burst_04.wfx.json --target <t>` | 5/5 targets wrote expected files |
| Workspace tests | `cargo test --workspace` | 33 passed, 0 failed (see note) |

Note: `wanga-sim-cpu`'s `burst_and_rate_spawn_expected_counts` was still asserting the Wave 1
example values (stardust ≈ 480/s, core burst 2200) after the example effect was re-tuned in
Wave 3 (stardust 280/s, core burst 500). The assertions were updated to the current fixture;
simulation logic is unchanged.

## 3. Decisions and deviations from the design pack

- **No wasm-bindgen:** `wanga-wasm` is a plain `cdylib` with a C ABI and a hand-written ES
  module wrapper. This keeps the web build free of wasm-bindgen/wasm-pack and testable in Node
  with the real `.wasm`.
- **Runtime solver is the CPU reference solver:** `wanga-runtime` does not link `wgpu`; GPU
  compute lives in `wanga-sim-gpu` for desktop rendering. The runtime's shading matches
  `sprite.wgsl`, and CPU/GPU positions match within 1e-3 m.
- **Particle size:** `RuntimeParticle` is 60 bytes in C (15 fields); the wasm/JS packed form
  uses a 16-float stride (64 bytes) for alignment, with the last float padding.
- **Engine renderers are CPU billboards** (Unreal ProceduralMesh, Unity runtime Mesh) rather
  than RDG/URP/Niagara/VFX Graph renderers; audio cues are exposed as events to hook up in
  the host engine.
- **Godot crate is standalone** (outside the workspace `members`), so `cargo test --workspace`
  does not download/compile `godot`.

## 4. Known gaps

- Engine plugins (Unreal, Unity, Godot) were **not compiled or executed in their engines**.
  Godot GDExtension compiles; Unity and Unreal sources are unverified reference code.
- Only the Windows x64 Godot library is prebuilt; Linux/macOS need a build on those platforms.
- three.js helper: no TypeScript typings; no velocity stretch or soft-particle depth fade;
  default `maxParticles = 16384`.
- `wanga-cli export` does not embed the Unreal/Unity plugin folders or the Godot GDExtension
  binary (Unity export copies the C# runtime + shader; Unreal/Godot exports copy the header
  and manifest and reference the plugin folders).
- No CI workflow (workspace has no `.git`).
- Phase 2+ items remain open: node-graph editing/undo, 3D fluid solver, `.wpack`/`.wcache`,
  `wanga-graph` shader compiler, `wanga-ai` generation, native engine-asset exporters.

## 5. Commands

```bash
cd wanga-vfx
cargo test --workspace
cargo build -p wanga-wasm --target wasm32-unknown-unknown --release
node plugins/three/test/runtime.test.mjs
cargo run -q -p wanga-cli -- export examples/kinetic_burst_04.wfx.json --target three --out exports/three-demo
(cd crates/wanga-godot && cargo build --release)
```
