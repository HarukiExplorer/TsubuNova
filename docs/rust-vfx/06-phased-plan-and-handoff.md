# 06 — Phased Delivery Plan, Verification & Engineering Handoff

> **Implementation status (updated 2026-12-26):** This is the planning/roadmap document.
> Phase 1–2 core studio, runtime, Material Lab and reference engine plugins exist; Phase 3–4
> items (audio, bake, fluid, native Niagara/VFX Graph/GPUParticles3D exporters) do not. The
> CI matrix, golden-frame SSIM gates, lint deny-list and PR workflow described below are
> targets for the Rust workspace: the root TsubuNova repository CI checks the TsubuNova
> editor, not the `wanga-vfx` crates. Workspace edition is **2021** (not 2024), and the
> shipped test strategy is `cargo test --workspace` plus the Node runtime test and GPU parity
> tests; Unity/Unreal plugin compiles were run manually in temp projects.

---

## 1. Phased Roadmap & Hard Exit Criteria

Each phase ends with an **automated, measurable exit gate** — no phase advances on manual screenshots alone.

| Phase | Duration (Est., 2–4 Eng) | Core Scope | Hard Exit Gate |
| --- | --- | --- | --- |
| **Phase 0: Foundation & Walking Skeleton** | 4–5 weeks | Workspace crates (`wanga-core`, `wanga-format`, `wanga-sim-cpu`, `wanga-sim-gpu`, `wanga-render`, `wanga-editor` shell); `.wfx.json` v1 schema & validator; basic sprite emitter; 5-zone `egui_dock` dark theme shell + zero-copy `wgpu` viewport + top telemetry bar. | One multi-emitter `.wfx.json` runs deterministically on `wanga-sim-cpu` and `wanga-sim-gpu` with position delta `≤ 1e-3 m` and rendered golden-frame `SSIM ≥ 0.98`. Cold start `< 1.5 s`. |
| **Phase 1: Production Authoring & GPU Scale** | 8–10 weeks | Full GPU indirect compute (SoA, compaction, radix sort, frustum cull, GPU event bus); `wanga-graph` typed Flow Graph + SSA IR + `naga` WGSL/HLSL/GLSL codegen + live hot-patch uniforms; Sprite, Flipbook, Ribbon, 3D Beam, Instanced glTF Mesh renderers; `wanga-fluid` 3D MAC-grid solver (64³–256³) + ray-marcher; 3D TRS gizmos + bounds/field overlays; inline-curve Sequencer; live GPU timestamp profiler & overdraw heatmap; undo/redo + `.wpack` assets. | **1,000,000 active particles @ ≥ 60 FPS (< 2.5 ms GPU sim)** and **128³ live smoke/fire @ ≥ 60 FPS** on mid-range desktop GPU (RTX 3060 / M2 Pro); slider edits update in `< 16 ms` with zero pipeline recompile; full showcase spell (`KINETIC_BURST_04`) authored end-to-end inside the UI. |
| **Phase 2: Unified Runtime & All Four Engine Targets** | 8–10 weeks | `wanga-runtime` scalability tiers (`Tier 0–3`), distance LOD, pooling, C ABI (`wanga-ffi`), Wasm (`wanga-wasm`), Godot GDExtension (`wanga-godot`); **Unreal Engine 5** RDG plugin; **Unity 6+** UPM package (Built-in/URP/HDRP); **Godot 4** addon (Forward+/Mobile/Compat); **`@wanga-vfx/three`** npm package (WebGPU + TSL + WebGL2 fallback); capability checker; `wanga-cli` batch exporter. | The same showcase effect plays in **Unreal 5, Unity 6, Godot 4, and three.js** via package-manager install with zero manual shader setup, matching runtime API (`play/pause/stop/seek/setParameter/emitEvent/audioCue`), and cross-engine golden-frame `SSIM ≥ 0.95`. |
| **Phase 3: Studio Polish, Bakes, Audio & Pipeline** | 6–8 weeks | `wanga-audio` timeline preview, viewport waveform strip, transient snapping & cue export; `wanga-bake` HDR EXR/PNG flipbooks + Motion Vector/Normal/Depth AOVs, OpenVDB (`.vdb`), VAT, MP4/WebM; Asset Library (`ASSETS`/`Files`), prefabs, particle↔fluid two-way coupling, moving fluid obstacles, A/B compare, `wanga-mcp` stdio server, Fluent i18n & a11y audit. | Full game effect authored, audio-cued, profiled against mobile/desktop budgets, baked (EXR + VDB), and deployed to all four engines via `wanga-cli` in CI without leaving the tool. |
| **Phase 4: Native Engine Asset Exporters** | 6–8 weeks | Optional subset exporters emitting native editable assets for studios that prefer zero third-party runtime dependencies: **UE Niagara** (`UNiagaraSystem`), **Unity VFX Graph** (`.vfx`), and **Godot `GPUParticles3D`**. Explicit capability matrix reports any nodes requiring runtime fallback. | Exported native assets import cleanly in headless UE/Unity/Godot CI with zero compile warnings and pass subset golden-frame checks (`SSIM ≥ 0.93`). |

---

## 2. Automated Verification & Cross-Engine CI Strategy

| Test Layer | Trigger | What Runs | Pass Criteria |
| --- | --- | --- | --- |
| **Unit & Schema Tests** | Every PR | `cargo test --workspace` (format round-trip, migration tests, graph type-check/cycle/budget fuzzing, CPU PRNG determinism, C ABI memory/leak tests via Miri/ASAN) | 100% pass, zero leaks, zero compiler warnings |
| **Shader Dialect Validation** | Every PR | Compile all fixture graphs via `wanga-graph` → validate WGSL (`naga`), HLSL (`dxc`), GLSL 450/ES3 (`glslangValidator`), Godot shader (`godot --headless --check-only`), three.js TSL (`tsc --noEmit`) | Zero compile errors across all 5 dialects |
| **CPU ↔ GPU Parity Suite** | Every PR (GPU runner) | Run 12 golden scenes through `wanga-sim-cpu` and `wanga-sim-gpu` (Vulkan/DX12/Metal) via `wanga-cli render` | Position error `≤ 1e-3 m`, image `SSIM ≥ 0.98` |
| **Performance Regression Gate** | Nightly / Release | Benchmark 1M particle scene + 128³ fluid scene via `wanga-cli bench` on pinned GPU runner | GPU sim `< 2.5 ms`, VRAM within tier ceiling, `< 5%` regression vs baseline |
| **Cross-Engine Smoke Suite** | Nightly / Release | Headless import-and-render in UE 5 (`UnrealEditor-Cmd`), Unity (`-batchmode`), Godot (`--headless`), and Playwright Chromium (WebGPU + WebGL2) | Zero console errors, frames match studio golden reference (`SSIM ≥ 0.95`) |

---

## 3. Risk Register & Technical Mitigations

| Risk | Severity | Mitigation |
| --- | --- | --- |
| **`wgpu` / `egui` / `naga` breaking API churn** | High | Pin exact minor versions in root `Cargo.toml`; isolate `wgpu` calls inside `wanga-sim-gpu`/`wanga-fluid`/`wanga-render` behind thin internal traits; upgrade only on dedicated maintenance PRs. |
| **Cross-backend GPU shader & driver quirks** (Metal subgroup ops, DX12 UAV barriers, WebGPU binding limits) | High | Keep storage-buffer binding count `≤ 8` per compute stage (WebGPU default minimum); avoid vendor-specific subgroup intrinsics without a portable shared-memory fallback; run `dxc`/`glslang`/`naga` validation on every PR. |
| **Cross-language FFI / ABI bugs & crashes in UE/Unity** | High | Generate `wanga_runtime.h` strictly with `cbindgen` in CI; ban panics across FFI (`catch_unwind` + error code enum); fuzz C ABI under AddressSanitizer & Valgrind. |
| **Godot GDExtension / Unity SRP / UE RDG engine version drift** | Medium | Target LTS/stable engine branches (UE 5.4+, Unity 6 LTS, Godot 4.3+); keep engine glue layers thin (< 1,500 LOC per plugin) so version upgrades only touch thin render-hook adapters. |
| **Pure-Rust OpenVDB / USD crate immaturity** | Medium | Gate VDB/USD behind Cargo feature flags (`--features openvdb`) inside `wanga-bake` with an adapter trait; validate every exported `.vdb` file with official `vdb_print` / Blender headless import in CI. |
| **WebGL2 Tier 0 look divergence** | Medium | Never silently drop visual elements; surface Tier 0 capability diffs directly in the studio viewport via a 1-click **Preview Tier 0** toggle and automatically generate baked flipbooks for live fluids. |

---

## 4. Day-1 Engineering Handoff

### 4.1 Recommended Pinned Dependencies (Phase 0 Baseline)

| Concern | Crate / Tool | Rationale |
| --- | --- | --- |
| Math & Geometry | `glam`, `bytemuck`, `half` | SIMD-accelerated, GPU-pod safe (`#[repr(C)]`), `f16` packing |
| GPU & Shaders | `wgpu`, `naga`, `pollster` | Single portable API across Vulkan, DX12, Metal, and WebGPU |
| Desktop Studio UI | `egui`, `eframe`, `egui_dock`, `egui-wgpu` | Pure Rust, zero-copy viewport, custom painter for graphs & timelines |
| Serialization & Hashing | `serde`, `serde_json`, `ryu`, `blake3`, `rkyv`, `ulid` | Canonical diffable JSON, fast content addressing, zero-copy binary cache |
| Assets & Audio | `image`, `exr`, `gltf`, `symphonia`, `cpal`, `rayon` | Real HDR/mesh/audio pipelines without native C build headaches |
| FFI / Wasm / Godot | `cbindgen`, `wasm-bindgen`, `godot` (`gdext`) | First-class Rust bindings for UE, Unity, Godot, and three.js |
| CLI & Telemetry | `clap`, `tracing`, `tracing-tracy` | Headless automation + frame profiling during development |

### 4.2 Bootstrap Workspace `Cargo.toml` Skeleton

```toml
[workspace]
resolver = "2"
members = [
    "crates/wanga-core",
    "crates/wanga-format",
    "crates/wanga-assets",
    "crates/wanga-graph",
    "crates/wanga-sim-cpu",
    "crates/wanga-sim-gpu",
    "crates/wanga-fluid",
    "crates/wanga-render",
    "crates/wanga-audio",
    "crates/wanga-bake",
    "crates/wanga-runtime",
    "crates/wanga-ffi",
    "crates/wanga-wasm",
    "crates/wanga-godot",
    "crates/wanga-editor",
    "crates/wanga-cli",
    "crates/wanga-mcp",
]

[workspace.package]
edition = "2021"
license = "MIT OR Apache-2.0"
version = "0.1.0"

[workspace.lints.clippy]
all = "warn"
unwrap_used = "deny"
expect_used = "deny"
```

### 4.3 Sprint 1 Backlog (First 2 Weeks — Ready to Pick Up)

1. **`WFX-001` Workspace & CI Bootstrap:** Initialize Cargo workspace, `rustfmt`/`clippy` (`unwrap_used = "deny"`), GitHub Actions matrix (Win/macOS/Linux + `wasm32-unknown-unknown` check).
2. **`WFX-002` `wanga-core` & `wanga-format` v1:** Implement `glam` types, Philox deterministic RNG, Hermite curve & HDR gradient evaluators, `.wfx.json` v1 serde structs, strict validator, and canonical key-sorted serializer.
3. **`WFX-003` `wanga-sim-cpu` Reference Emitter:** Implement single/multi-emitter Spawn + Update + Drag/Gravity/CurlNoise on CPU with unit tests proving exact seed determinism across seek/scrub.
4. **`WFX-004` `wanga-sim-gpu` + `wanga-render` Walking Skeleton:** Stand up `wgpu` SoA buffers, indirect spawn/update/draw compute pipeline for additive sprites, and headless PNG output via `wanga-cli render`.
5. **`WFX-005` CPU ↔ GPU Golden Parity Harness:** Add automated test rendering the first reference burst scene on both `wanga-sim-cpu` and `wanga-sim-gpu` and asserting `SSIM ≥ 0.98`.
6. **`WFX-006` `wanga-editor` Studio Shell:** Implement the dark visual tokens (`03-ui-ux-map.md`), top chrome + live telemetry bar (`FPS | GPU ms | PARTICLES`), 5 numbered workspace presets (`01/ VIEWPORT` … `05/ SEQUENCER`) in `egui_dock`, and zero-copy HDR `egui-wgpu` viewport with orbit camera and grid.
