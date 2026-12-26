# Wave 02 Handoff — GPU Compute Sim, HDR Renderer, Headless CLI

Wave 2 delivers the GPU-first simulation and render stack plus the `wanga` CLI. Continues from
[`wave-01-handoff.md`](wave-01-handoff.md).

## 1. What shipped

| Crate | Path | Summary |
|---|---|---|
| `wanga-sim-gpu` | `wanga-vfx/crates/wanga-sim-gpu/` | WGSL compute solver (spawn / update / clear) on `wgpu 24`. Three storage buffers per emitter (`pos_age`, `vel_life`, `aux`) matching Wave 1 layout; `SimUniform` (432 B) + `SpawnUniform` (176 B) packed by `wanga-format::gpu`. API: `create_headless_context()`, `GpuSim::{new, reset, step, simulate_to_step, emitters, read_alive_counts, device, queue, step_count}` |
| `wanga-render` | `wanga-vfx/crates/wanga-render/` | HDR offscreen pipeline: `sprite.wgsl` (instanced HDR billboards, gradient + size curve + velocity stretch), `bright.wgsl`, `blur.wgsl`, `composite.wgsl` (bloom + tonemap). API: `EffectRenderer::{new, render, final_view, target_size, readback_rgba, render_to_png}`, `RenderSettings`, `OrbitCamera`, `parse_view`, `FrameSource::{Cpu, Gpu}` |
| `wanga-cli` | `wanga-vfx/crates/wanga-cli/` (bin `wanga`) | `validate`, `canonicalize [--write|--out]`, `info`, `render [--time --width --height --view --backend cpu|gpu --solo --bloom --exposure]`, `bench` (`export` added in Wave 4) |
| Renders | `wanga-vfx/renders/` | `hero-01..05.png`, `hero-05-angled.png`, `hero-05-early.png`, `kinetic_burst_04-hero.png`, `parity-cpu.png`, `parity-gpu.png` |

## 2. Verification (as measured in Wave 2)

- `cargo test -p wanga-sim-gpu`: **2 passed** — includes CPU↔GPU position parity over the
  example effect (max position delta ≈ 0.000067 m, gate ≤ 1e-3 m) and a reset/step check.
- `cargo test -p wanga-render`: **2 passed** — `tests/render_parity.rs` renders the same
  step on CPU and GPU and checks windowed SSIM on luma: **SSIM 1.00000** (gate ≥ 0.98).
- `cargo run -q -p wanga-cli -- bench examples/kinetic_burst_04.wfx.json --frames 180`
  (1280×720, RTX 3060, Vulkan): **18.95 ms/frame (52.8 FPS)** for queued sim + HDR sprite +
  bloom composite.
- CLI smoke: `validate`, `info`, `render --backend gpu|cpu`, `canonicalize` all exercised on
  `examples/kinetic_burst_04.wfx.json`.

## 3. Decisions

- Determinism contract: fixed `dt = 1/fps` on both backends; drag factor `exp(-k·dt)` is
  precomputed on the CPU and uploaded so WGSL never evaluates `exp` for drag.
- GPU buffers stay on-device; only the parity test and `render_to_png` read back to CPU.
- `EffectRenderer` accepts either `FrameSource::Gpu(sim.emitters())` (zero readback) or
  `FrameSource::Cpu(&frame)` so CPU/GPU images can be compared with the same shading code.

## 4. Handoff to Wave 3/4

- Editor uses `wanga-render` via `egui_wgpu::Callback` (Wave 3).
- Runtime/FFI/wasm deliberately do **not** depend on `wgpu`: they wrap the deterministic
  CPU solver (`wanga-sim-cpu`) so the same code runs in-process, over C ABI and in wasm
  (Wave 4). Particle shading in `wanga-runtime` mirrors `sprite.wgsl`
  (`size = size · size_scale · curve(t)`, `rgb = gradient(t) · tint · emissive · intensity`,
  `alpha = gradient(t).a · tint.a`).

## 5. Commands

```bash
cd wanga-vfx
cargo test -p wanga-sim-gpu -p wanga-render
cargo run -q -p wanga-cli -- bench examples/kinetic_burst_04.wfx.json --frames 180
cargo run -q -p wanga-cli -- render examples/kinetic_burst_04.wfx.json --out renders/hero.png --time 1.0
```
