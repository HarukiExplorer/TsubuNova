# 04 — Technical Design Document (Part 1): Crates, File Format & Graph/Shader Pipeline

> **Implementation status (updated 2026-12-26):** This is the target architecture. The shipped
> workspace (see `wanga-vfx/Cargo.toml`, edition **2021**) contains `wanga-core`, `wanga-format`,
> `wanga-material`, `wanga-library`, `wanga-sim-cpu`, `wanga-sim-gpu`, `wanga-render`,
> `wanga-runtime`, `wanga-ffi`, `wanga-wasm`, `wanga-mcp`, `wanga-cli`, `wanga-editor`, plus
> standalone `wanga-godot`. The crate tree below is a design target: `wanga-assets`,
> `wanga-graph`, `wanga-fluid`, `wanga-audio` and `wanga-bake` do not exist yet, there is no
> `.wpack`/`.wcache` format, and `tests/golden` + `tests/fixtures` are not present. The root
> TsubuNova CI does not run Rust workspace tests; the Rust workspace is checked with
> `cargo test --workspace` and `cargo check --workspace --all-targets` locally.

---

## 1. Cargo Workspace & Crate Layout

The repository is structured as a single Cargo workspace with a **strict acyclic dependency DAG**. Core, format, compiler, and runtime crates have **zero UI or windowing dependencies**, enabling headless CLI rendering, C ABI shared/static libraries, Wasm compilation, and Godot GDExtension builds from the exact same simulation code.

```text
wanga-vfx/
├── Cargo.toml                       # Target layout (shipped workspace is edition = "2021", resolver = "2")
├── crates/
│   ├── wanga-core/                  # Math (glam), PCG/Philox RNG, curves, gradients, bounds, units, errors
│   ├── wanga-format/                # .wfx.json schema, migrations, validator, canonical serializer
│   ├── wanga-assets/                # .wpack BLAKE3 content-addressed pack, PNG/EXR/KTX2/glTF/VDB/WAV loaders
│   ├── wanga-graph/                 # Typed flow graph, SSA IR, optimizer, capability checker, Naga/TSL/Godot codegen
│   ├── wanga-sim-cpu/               # Deterministic CPU reference solver (golden tests + Tier 0 fallback)
│   ├── wanga-sim-gpu/               # wgpu compute particle sim, indirect draw, radix sort, culling
│   ├── wanga-material/              # Procedural PBR & optical shader library (36+ surfaces), lathe/crystal meshes, PBR map pack definitions, multi-target shader codegen
│   ├── wanga-render/                # wgpu renderers (sprite, flipbook, ribbon, beam, 3D PBR/optical mesh, material lab, AgX post)
│   ├── wanga-audio/                 # Audio timeline decode, waveform mip pyramid, cue scheduler, stereo preview
│   ├── wanga-bake/                  # Offline EXR/PNG flipbooks, 2K PBR map packs, AOVs, VAT, point caches, video mux
│   ├── wanga-runtime/               # Unified EffectInstance lifecycle, tier resolver, pooling, parameter/event bus
│   ├── wanga-ffi/                   # C ABI cdylib/staticlib + cbindgen header (Unreal & Unity native plugin)
│   ├── wanga-wasm/                  # wasm-bindgen crate (three.js & browser runtime)
│   ├── wanga-godot/                 # gdext GDExtension crate (Godot 4 Forward+/Mobile/Compat, GDScript + C#)
│   ├── wanga-editor/                # egui + egui_dock + egui-wgpu desktop studio binary
│   ├── wanga-cli/                   # Headless validate, render, sheet, material-sheet, bench, bake, batch-export, mcp CLI
│   └── wanga-mcp/                   # Full stdio JSON-RPC MCP server + Unreal / Unity / Godot live editor bridges
├── plugins/
│   ├── unreal/WangaVFX/             # UE 5.x C++ plugin (RDG + FPrimitiveSceneProxy + HLSL + Blueprint API)
│   ├── unity/com.wangavfx.runtime/  # Unity 6+ UPM package (C# + URP/HDRP/Built-in shaders)
│   ├── godot/addons/wanga_vfx/      # Godot 4 AssetLib addon wrapping wanga-godot GDExtension
│   └── three/packages/three/        # @wanga-vfx/three npm package (WebGPU + TSL + WebGL2 fallback)
└── tests/
    ├── golden/                      # Reference scenes, CPU/GPU parity baselines, cross-engine smoke scenes
    └── fixtures/                    # Valid/invalid .wfx.json & .wpack fixtures
```

### Dependency Rules (Target; not CI-enforced — no `.git`/CI in this workspace)

```mermaid
flowchart BT
    core[wanga-core]
    fmt[wanga-format] --> core
    assets[wanga-assets] --> core
    graph[wanga-graph] --> core
    graph --> fmt
    cpu[wanga-sim-cpu] --> core
    cpu --> graph
    gpu[wanga-sim-gpu] --> core
    gpu --> graph
    fluid[wanga-fluid] --> core
    fluid --> graph
    render[wanga-render] --> gpu
    render --> fluid
    render --> assets
    audio[wanga-audio] --> core
    audio --> assets
    rt[wanga-runtime] --> cpu
    rt --> gpu
    rt --> fluid
    rt --> fmt
    rt --> assets
    bake[wanga-bake] --> rt
    bake --> render
    ffi[wanga-ffi] --> rt
    wasm[wanga-wasm] --> rt
    godot[wanga-godot] --> rt
    cli[wanga-cli] --> bake
    mcp[wanga-mcp] --> bake
    editor[wanga-editor] --> render
    editor --> audio
    editor --> bake
```

- **Hard rule 1:** `wanga-editor` may never be depended on by any library crate.
- **Hard rule 2:** `wanga-ffi`, `wanga-wasm`, and `wanga-godot` depend on `wanga-runtime` with feature flags (`cpu-only`, `wgpu-backend`, `fluid`) so engine plugins never pull in desktop windowing or audio playback crates.
- **Hard rule 3:** Coordinate convention is **right-handed, Y-up, meters, seconds** internally; engine plugins apply zero-cost handedness/unit basis transforms at the boundary (Unreal: left-handed Z-up centimeters; Unity: left-handed Y-up meters; Godot & three.js: right-handed Y-up meters).

---

## 2. Effect File Format (Three-Artifact Model)

Wanga strictly separates **editable source**, **binary assets**, and **compiled caches** so teams get clean Git diffs without bloated repos or 64 KiB ceilings.

| File | Format | Git-Tracked? | Purpose |
| --- | --- | --- | --- |
| **`<name>.wfx.json`** | Canonical sorted-key UTF-8 JSON (optional pretty formatting) | Yes | Complete editable effect: hierarchy, emitters, node graphs, curves, parameters, events, LODs, sequencer, audio cues |
| **`<name>.wpack`** (or `assets/` dir) | BLAKE3 content-addressed pack (ZIP-stored or directory mode) | Yes (or Git LFS) | Deduplicated textures (EXR/PNG/KTX2), glTF meshes, VDB volumes, audio WAV/OGG |
| **`<name>.wcache`** | Versioned binary (`rkyv` / flat header) keyed by `(schema_ver, compiler_hash, target_triple)` | **No** (`.gitignore`) | Precompiled WGSL/HLSL/GLSL shaders, baked curve/gradient LUTs, precomputed fluid cache chunks |

### Canonical `.wfx.json` Schema Overview (v1)

```json
{
  "schema_version": 1,
  "id": "01J9WFX7K8M2N4P6Q8R0S2T4V6",
  "name": "KINETIC_BURST_04",
  "duration_sec": 4.0,
  "fps": 60,
  "loop": true,
  "seed": 417,
  "bounds_m": { "min": [-2.4, -2.4, -2.4], "max": [2.4, 2.4, 2.4], "mode": "auto_padded" },
  "parameters": [
    { "name": "intensity", "type": "f32", "default": 1.0, "min": 0.0, "max": 16.0 },
    { "name": "tint", "type": "color", "default": [1.0, 1.0, 1.0, 1.0] },
    { "name": "target_pos", "type": "vec3", "default": [0.0, 0.0, 5.0] }
  ],
  "scalability": {
    "distance_lod_m": { "near": 12.0, "far": 60.0, "min_spawn_scale": 0.15 },
    "tiers": {
      "ultra":    { "max_particles": 2500000, "fluid_grid": 128, "collisions": "sdf_depth" },
      "standard": { "max_particles": 500000,  "fluid_grid": 64,  "collisions": "depth" },
      "mobile":   { "max_particles": 50000,   "fluid_grid": 0,   "collisions": "analytic" },
      "fallback": { "max_particles": 10000,   "fluid_grid": 0,   "collisions": "analytic" }
    }
  },
  "assets": [
    { "alias": "noise_curl", "hash": "blake3:9f82c1...", "kind": "texture2d", "colorspace": "linear" },
    { "alias": "shard_mesh", "hash": "blake3:4a10e7...", "kind": "gltf_mesh" },
    { "alias": "impact_sfx", "hash": "blake3:7c31d9...", "kind": "audio_wav" }
  ],
  "nodes": [
    {
      "id": "core_emitters",
      "kind": "emitter",
      "parent": null,
      "enabled": true,
      "locked": false,
      "sim_space": "local",
      "capacity": 420000,
      "transform": { "pos": [0, 0, 0], "rot_quat": [0, 0, 0, 1], "scale": [1, 1, 1] },
      "timeline": { "start_sec": 0.0, "duration_sec": 2.66, "curves": {} },
      "graph": { "nodes": [], "edges": [] },
      "renderer": {
        "kind": "sprite",
        "alignment": "velocity",
        "blend": "additive",
        "soft_depth_m": 0.25,
        "material_graph": "mat_core"
      }
    }
  ],
  "events": [
    { "name": "on_burst_peak", "payload": ["vec3:pos", "vec3:vel", "f32:energy"] }
  ],
  "audio_cues": [
    { "id": "cue_impact", "asset": "impact_sfx", "at_sec": 0.15, "gain_db": -2.0, "pitch_semi": 0.0, "spatial": true }
  ]
}
```

### Validation & Migration Rules (`wanga-format`)
- **Strict schema validation** on load and pre-export: rejects NaN/Inf, unknown enum values, cycle-forming parent links, unresolved BLAKE3 asset hashes, out-of-range capacities, and unsupported graph nodes for the selected target tier.
- **Forward-compatible migrations:** Sequential `migrate_v1_to_v2(Value) -> Result<Value>` functions with unit tests for every historical schema version.
- **Deterministic canonicalization:** Object keys sorted lexicographically, floats formatted with minimal round-trip precision (`ryu`), guaranteeing zero spurious Git diffs when two artists edit separate emitters.

---

## 3. Node Graph & Multi-Target Shader Pipeline (`wanga-graph`)

Unlike fragment-only expression languages, Wanga's Flow Graph compiles **both simulation passes (compute) and rendering/material passes (vertex/fragment)** from one typed node system.

### 3.1 Graph Stages & Execution Model

| Stage | Execution Frequency | Outputs |
| --- | --- | --- |
| **System / Sequencer** | Once per frame (CPU) | Evaluates timeline curves, global params, emitter spawn counts, transforms |
| **Spawn** | Per spawned particle (GPU compute) | Initial `pos`, `vel`, `age`, `lifetime`, `size`, `color`, `rot`, `seed`, custom `attr0..3` |
| **Update** | Per alive particle per frame (GPU compute) | Forces, drag, curl/vector fields, collisions, lifetime curves, sub-emitter event emits |
| **Material / Surface** | Per UV texel / 3D vertex & fragment (GPU) | PBR map bake (Albedo, Roughness, IoR Specular, Metallic, Normals, Height, Alpha, AO, plus Emissive, Curvature) + optical refraction/iridescence/SSS |
| **Render / Material** | Per vertex & fragment (GPU graphics) | Vertex offset/stretch, albedo, emissive HDR RGB, opacity, distortion, soft depth |

### 3.2 Strong Type System

`Scalar(f32)` · `Int(i32)` · `Bool` · `Vec2` · `Vec3` · `Vec4` · `ColorHdr` · `Mat4` · `Curve1D` · `Gradient` · `Tex2D` · `Tex3D` · `VectorField3D` · `MeshRef` · `EventStream` · `Exec`

Implicit widening is strictly controlled (e.g., `f32 -> vec3` splat allowed with explicit visual wire indicator; lossy narrowing requires an explicit swizzle/extract node).

### 3.3 Compilation Pipeline

```text
Authoring Flow Graph (JSON / UI)
   │
   ▼  1. Structural & Type Check (cycle detect, pin types, stage legality)
Typed Graph AST
   │
   ▼  2. Lowering + Curve/Gradient LUT Baking (1D RGBA16F atlas packed per effect)
Wanga SSA IR (flat instruction stream, value IDs, explicit buffer/resource bindings)
   │
   ▼  3. Optimization & Safety Passes
   │     • Constant folding & algebraic simplification
   │     • Common subexpression elimination (CSE) & dead-code elimination (DCE)
   │     • Safe math guards (div-by-zero clamp, finite exp/pow/log/atan2 bounds)
   │     • Cost & register estimator (ALU ops, texture fetches, loop bounds)
   │     • Live Hot-Patch Pass (authoring mode: promotes editable literals to UBO slots)
   │
   ▼  4. Target Lowering
   ├─► naga::Module ──► WGSL (wgpu desktop + WebGPU three.js)
   │                ──► HLSL SM 6.0 (Unreal Engine 5 & Unity D3D12)
   │                ──► GLSL 450 (Vulkan / Unity GL)
   │                ──► GLSL ES 300 (WebGL2 fallback)
   ├─► Godot Shader Emitter (verified spatial/particles `.gdshader` AST -> text)
   ├─► three.js TSL Emitter (clean ES module using `three/tsl` nodes for WebGPU)
   └─► CPU Bytecode VM (`wanga-sim-cpu` register interpreter, zero eval/JIT required)
```

### 3.4 Zero-Recompile Authoring (Live Uniform Hot-Patching)

When an artist drags a slider (`SPAWN RATE`, `CHAOS & FRICTION`, `Fractal Noise Frequency`) or edits a Color Ramp stop in the Inspector:
- During **Authoring Mode**, every editable numeric literal in the graph is assigned a deterministic slot in a packed `vec4<f32> hot_params[N]` uniform buffer, and every Curve/Gradient writes into a single shared 2D `Rgba16Float` LUT texture (`256 × max_curves`).
- Dragging a slider updates 16 bytes in the uniform buffer and takes effect on the **next frame (< 1 ms)** with **zero shader recompilation**.
- Only structural topology edits (adding/removing/rewiring nodes) trigger an async background `naga` + `wgpu` pipeline rebuild (target `< 250 ms`), while the viewport smoothly continues rendering the previous valid pipeline until swap.
- During **Production Export**, the compiler optionally folds non-exposed literals back into inline constants for maximum runtime shader occupancy.

### 3.5 Capability & Budget Checker

Before any export or tier switch, `wanga-graph::check_capabilities(ir, target_tier)` produces structured diagnostics (`Error` / `Warning` / `AutoFallback`):
- Flags 3D texture sampling or compute-only nodes when targeting **Tier 0 (WebGL2 / Godot Compatibility)** and offers automatic fallback rules (e.g., downgrade live fluid node → baked flipbook atlas; clamp particle capacity to tier ceiling).
- Enforces configurable per-tier instruction count, texture sampler count, and overdraw budgets, preventing runaway shaders from silently cratering game frame rates.
