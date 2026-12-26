# Wave 1 Handoff — Foundation (Crates, Format, CPU Reference)

**Status:** Complete · **Verified:** 2026-12-21 · **Workspace:** `wanga-vfx/`

## 1. What shipped

| Item | Location | Notes |
| --- | --- | --- |
| Cargo workspace | `wanga-vfx/Cargo.toml` | Rust 1.95, edition 2021, pinned shared dependencies |
| `wanga-core` | `wanga-vfx/crates/wanga-core/` | Philox4x32-10 RNG shared with WGSL, curves, HDR gradients, AABB, typed parameters, spawn schedule, hash/curl noise, ACES helper |
| `wanga-format` | `wanga-vfx/crates/wanga-format/` | `.wfx.json` v1 schema, strict validator, canonical sorted-key serializer, GPU uniform layouts (`gpu.rs`) and packers |
| `wanga-sim-cpu` | `wanga-vfx/crates/wanga-sim-cpu/` | Deterministic fixed-step CPU solver: burst/rate scheduling, 6 spawn shapes, 4 velocity models, 5 forces, death events, seek by replay, frame snapshots |
| Showcase effect | `wanga-vfx/examples/kinetic_burst_04.wfx.json` | 9 emitters, 21,196 particle capacity, 4 s loop at 60 fps, 3 audio cues, 2 events |

## 2. Schema and simulation decisions (locked for Wave 2+)

- **Units/axes:** right-handed, Y-up, meters, seconds.
- **Coordinate handling:** emitter `origin` is applied in sim; `rotation_quat`/`scale` are stored for future use and validated, not yet applied.
- **Deterministic stepping:** fixed `dt = 1 / fps`. Bursts snap to `round(time * fps)`. Spawn slots are `spawn_index % capacity`.
- **RNG:** `rand4(effect_seed, emitter_seed, spawn_index, channel)` with channels `0` (shape), `1` (velocity), `2` (lifetime/size/seed). The WGSL port must match `wanga-core/src/rng.rs`.
- **Force order:** forces execute in the array order (max 8). Drag uses a CPU-precomputed factor `exp(-per_sec * dt)` so CPU/GPU do not need matching `exp`.
- **Noise:** value noise via integer hash; curl noise uses three decorrelated potentials and forward differences (`e = 0.05`, `inv_e = 20.0`).
- **Running events:** death events are emitted per step in `CpuSim::last_events()`. Physics-layer events only; no collisions yet.
- **Capacity ceiling:** enabled capacity must fit `scalability.tiers.ultra.max_particles`; v1 validator caps single emitters at 2.5M and ≤ 8 forces, ≤ 8 gradient stops, ≤ 8 size-curve keys.
- **Renderer v1:** procedural HDR sprites only (`kind: "sprite"`); additive or alpha blend; billboard or velocity-aligned; color gradient and size curve per lifetime.

## 3. Verification run

```text
cd wanga-vfx && cargo test -p wanga-core -p wanga-format -p wanga-sim-cpu
```

Result: **16 passed, 0 failed.**

- `wanga-core` (8): RNG determinism/range/mean, curve and gradient interpolation, noise bounds, schedule totals, burst fire step.
- `wanga-format` (2): uniform sizes/alignment, canonical round-trip of the sample effect with sorted keys.
- `wanga-sim-cpu` (5 integration + 1 unit): bit-identical repeat runs, backward-seek replay, analytic gravity+drag check, burst/rate counts, reset.

## 4. Handoff to Wave 2

Entry points:

- `wanga_format::gpu::{pack_sim_uniform, pack_spawn_uniform, pack_render_uniform}` define exact uniform bytes. `SimUniform` is 432 bytes, `SpawnUniform` 176 bytes.
- `wanga_format::gpu::pack_sim_uniform` and `wanga_sim_cpu::physics` are the single source of truth for force packing/order.
- GPU particles use three storage buffers per emitter: `pos_age` (`xyz`, age where `<0` = dead), `vel_life` (`xyz`, lifetime), `aux` (`size`, `seed`, `spawn_index`, `0`).

Known gaps deferred to later waves:

- Timeline curves, collisions, sub-emitter events, shaped/shell/mesh/ribbon/beam/fluid renderers, graph compiler, assets, audio playback, undo/redo, export plugins.
- `wanga-format` has no migration functions yet beyond schema-version gating.

## 5. Commands

```bash
cd wanga-vfx
cargo test -p wanga-core -p wanga-format -p wanga-sim-cpu
```
