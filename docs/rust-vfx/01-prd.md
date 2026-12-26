# 01 — Product Requirements Document (PRD)

> **Implementation status (updated 2026-12-26):** This PRD is the target product vision. Shipped
> scope and limits are summarized in
> [wanga-vfx/README.md](../../wanga-vfx/README.md#targets-and-limits) and the
> [Wave 05 ABI 3 addendum](waves/wave-05-handoff.md#abi-3-full-renderer-addendum-2026-12-26).
> Runtime ABI 3 provides full sprite/ribbon/beam/mesh render data, world transforms, trail
> centerlines and tier clamping; active parameters are `intensity` and `tint`. Unity and
> Unreal plugins were compiled in real engines (no scene/PIE draw), three.js passed Node
> tests (no browser run), and Godot was not installed. Unimplemented targets mentioned below
> include 2.5M-particle / 128³ fluid live preview, native asset exporters (Niagara/VFX Graph/
> GPUParticles3D), HDR/EXR/VDB/VAT/video bakes, cross-engine golden-frame CI, and external LLM
> generation.


**Product:** Wanga VFX Studio (`WANGA_VFX // STUDIO`)
**Status:** Baseline v1.0 Architecture Specification
**Target Stack:** Rust workspace (`wgpu`, `egui`, `egui_dock`, `naga`, `glam`, `wasm-bindgen`, `gdext`)

---

## 1. Problem Statement & Opportunity

Game and web VFX authoring today is split into incompatible silos:
- **Engine-locked tools** (Unreal Niagara, Unity VFX Graph, Godot `GPUParticles3D`) deliver strong GPU performance inside one engine, but effects cannot move across engines or to the web without manual rewrites.
- **Offline/DCC fluid tools** (EmberGen, Houdini) create stunning volumetric simulations and caches, but do not provide a live, interactive, event-driven cross-engine game runtime.
- **Legacy middleware** (PopcornFX, Effekseer) solves portability, but either carries closed-source enterprise licensing/C++ complexity or lacks modern WebGPU/three.js parity, real-time fluids, and an approachable modern graph UX.
- **Lightweight web/CPU VFX prototypes** cap out at a few thousand CPU-driven particles, fixed motion presets, scalar-only shader snippets, and manual copy-paste engine integration — breaking down the moment a studio needs volumetric beams, high-density sparks, 3D debris collisions, interactive gameplay hooks, or multi-engine shipping.

**Wanga VFX Studio** closes this gap: one fast, local-first Rust studio that matches modern game-VFX fidelity (1M+ GPU particles, real-time fluids, node graph, inline-curve sequencer, real GPU profiler) and deploys identically to **Unreal Engine 5, Unity 6+, Godot 4, and three.js**.

---

## 2. Target Personas

| Persona | Primary Goals | Key Pain Points Wanga Solves |
| --- | --- | --- |
| **Real-Time VFX Artist** | Iterate quickly on spells, impacts, beams, and smoke with immediate 60 FPS feedback and direct viewport manipulation. | Slow shader recompiles, clunky curve editors, blind trial-and-error without live overdraw/GPU timing overlays. |
| **Technical Artist** | Author custom simulation forces, vector fields, material shaders, and scalability tiers without touching engine C++. | Duplicating shader math across HLSL/GLSL/WGSL/TSL; breaking look across URP/HDRP/UE/WebGPU. |
| **Indie / Web Game Developer** | Drop high-impact VFX into Unity, Godot, or three.js with package-manager installs and clean runtime APIs. | Manual material wiring, C#/.NET lock-in in Godot, lack of a real three.js WebGPU VFX runtime. |
| **Studio Pipeline TD** | Enforce frame-time/VRAM budgets, automate batch exports/bakes in CI, and version-control effects cleanly in Git. | Opaque binary `.uasset`/`.vfx` merge conflicts, zero automated cross-engine visual regression testing. |

---

## 3. Competitive Gap Map & How Wanga Addresses Every Gap

| Capability Area | Industry Leaders (Benchmark) | Common Gaps in Lightweight / Portable Tools | Wanga Target Solution |
| --- | --- | --- | --- |
| **Particle Scale & Sim** | Niagara / VFX Graph: 1M–5M GPU particles, indirect draw, GPU sorting | CPU loops capped at <10k particles; vertex buffer rebuilt on CPU every frame | `wgpu` compute SoA buffers, indirect dispatch/draw, GPU radix sort, 2.5M desktop ceiling |
| **Authoring Model** | Modular Spawn / Init / Update / Render stacks + node graphs (Niagara, VFX Graph, PopcornFX) | Fixed hardcoded motion enums; scalar-only fragment expressions; no sub-emitters | Typed multi-stage visual flow graph (`Spawn` → `Init` → `Update` → `Render`) + custom HLSL/WGSL-equivalent node blocks + GPU events |
| **Real-Time Fluids** | EmberGen / Niagara Fluids: real-time 3D Eulerian smoke/fire + VDB export | Low-res baked slices only or no real solver | Dedicated `04/ FLUID SIM` workspace with 3D MAC-grid solver (64³–256³), combustion/vorticity, ray-marched viewport, VDB & compressed 3D cache export |
| **Renderers** | Sprite, ribbon, beam, mesh instancing, decals, dynamic lights, distortion | Camera-facing billboards only; flat cards break on orbit; no ribbons/beams/decals | Native GPU Sprite, Flipbook, Ribbon/Trail, World-Space Volumetric Beam, Instanced Mesh, Volumetric Fluid, Decal, Dynamic Light |
| **Scene Interaction** | Depth-buffer / SDF collisions, wind/attractor fields, gameplay data channels | Isolated void preview; no depth/SDF collision or live force fields | Authorable 3D vector fields, analytic/mesh/SDF colliders, engine depth-buffer collision hook, typed gameplay parameter/event bus |
| **Viewport & Timeline** | 3D TRS gizmos, bounds/field wireframes, full multi-track curve sequencer | Form-only inspector; basic single-scrubber bar; 3 static camera slots | Direct 3D TRS gizmos, wireframe bounds & force overlays, camera rig track, and bottom `SEQUENCER // TIMELINE` with inline bezier curves |
| **Profiling & Budgets** | RenderDoc / Niagara Debugger: per-pass GPU ms, VRAM, draw calls, particle inspect | Heuristic 2D coverage estimate only; blind to real GPU cost | Live top-bar telemetry (`FPS`, `GPU ms`, `PARTICLES`), per-emitter GPU timestamp queries, overdraw heatmap, VRAM tracker, particle inspector |
| **Cross-Engine Shipping** | PopcornFX / Effekseer runtime plugins; native assets via HDA/VDB | Manual folder copy, manual shader/material install, no three.js support | Package-managed plugins (UE plugin, Unity UPM, Godot GDExtension for GDScript+C#, `@wanga-vfx/three` npm) + automated golden-frame CI |
| **Asset & Git Workflow** | Clean external textures/meshes, versionable text descriptors | Inline 64 KiB JSON cap, localStorage persistence, quantized tiny meshes | Unlimited diff-friendly `.wfx.json` + BLAKE3 content-addressed `.wpack` assets (EXR/PNG/KTX2/glTF/VDB/WAV) + disposable `.wcache` |

---

## 4. Functional Requirements

- **FR-01 Multi-Stage GPU Particle System:** Systems contain N Emitters; each Emitter defines Spawn, Initialize, Update, Collision, and Render stages with GPU sub-emitter event channels (birth, death, collision, custom trigger).
- **FR-02 Visual Flow Graph & Shader Authoring:** Unified node graph (`NODE GRAPH // FLOW`) supporting simulation math, procedural noise (Perlin/Simplex/Curl/Voronoi/FBM), vector fields, color ramps, texture sampling, and custom material outputs, with live slider uniform hot-patching (zero shader recompile on numeric edits).
- **FR-03 Real-Time 3D Fluid Simulation:** Dedicated fluid domain supporting density, velocity, temperature, fuel, vorticity confinement, turbulence, obstacle SDFs, ray-marched preview with multi-scattering approximation, and export to OpenVDB (`.vdb`) or compressed 3D flipbook/atlas caches.
- **FR-04 Production Renderer Set:** Sprite (aligned/billboard/velocity-stretched), Flipbook (with motion-vector blending), Ribbon/Trail (world-space camera-facing or ribbon-normal), True 3D Beam (arcing/noise-displaced ribbons + core), GPU-Instanced Mesh (glTF 2.0 with UVs/normals/materials), Volumetric Ray-March, Projected Decal, and Dynamic Point/Spot Light emitter.
- **FR-05 Sequencer & Inline Curve Editor:** Multi-track timeline supporting frame and timecode rulers, emitter playback spans, keyframed curves rendered inline on tracks or expanded in a dedicated curve view, event/audio cue markers, looping/ping-pong, and camera animation tracks.
- **FR-06 Real Asset Pipeline:** Import PNG, WebP, EXR (16/32f HDR), KTX2/DDS, glTF 2.0 / GLB (with UVs, normals, vertex colors, multiple primitives), OpenVDB (`.vdb`), and WAV/OGG audio. Store by content hash with automatic thumbnail generation and live file watching.
- **FR-07 Spatial Audio & Cue Sync:** Timeline-synced audio preview with waveform strip in viewport/sequencer, per-event audio cue triggers exported as structured metadata so target game engines play spatialized audio through their native audio engines (MetaSounds, FMOD/Wwise, Unity Audio, Godot AudioStreamPlayer3D, Web Audio).
- **FR-08 Live GPU Profiler & Quality Checks:** Real-time GPU timestamp timing per pass/emitter, active/allocated particle counters, VRAM footprint, draw-call count, overdraw visualization mode, bounding-box/frustum inspection, and automated pre-export capability/budget checks.
- **FR-09 Cross-Engine Runtime & Exporters:** One-click export & live hot-reload packages for Unreal Engine 5, Unity 6+ (Built-in/URP/HDRP), Godot 4 (Forward+/Mobile/Compatibility via GDExtension), and three.js (`@wanga-vfx/three` WebGPU + WebGL2), plus offline bakes (HDR EXR/PNG flipbooks + AOVs, VDB, VAT, MP4/WebM).
- **FR-10 Headless CLI & Automation / MCP:** Full headless CLI (`wanga-cli`) for validation, headless GPU/CPU rendering, batch export, golden-frame regression checks, and an optional local MCP server (`wanga-mcp`) exposing structured graph/parameter/preview/export tools.

---

## 5. Non-Functional Requirements & Hardware Tiers

### Performance & Reliability Targets

| Metric | Target | Measurement Method |
| --- | --- | --- |
| **Desktop GPU Simulation** | 1,000,000 active particles @ ≥ 60 FPS (< 2.5 ms GPU sim time) on RTX 3060 / RX 6600 / M2 Pro; 2,500,000 burst ceiling | Built-in `wgpu` timestamp queries |
| **Real-Time Fluid Preview** | 128³ smoke/fire domain @ ≥ 60 FPS; 256³ @ ≥ 30 FPS on mid-range desktop GPU | Fluid bench scene in CI |
| **Parameter Edit Latency** | < 16 ms live update when dragging sliders/ramps (zero pipeline recompile); < 250 ms full graph recompile | Editor instrumentation |
| **Cold Startup Time** | < 1.5 s from launch to interactive viewport with last project loaded | Release binary startup timer |
| **Determinism & Parity** | Seeded CPU truth and GPU compute match within bounded tolerance (position ε ≤ 1e-3 m, image SSIM ≥ 0.96) across Vulkan/DX12/Metal/WebGPU | Automated cross-backend test suite |
| **Memory & Crash Safety** | Strict VRAM budget enforcement per scalability tier; non-destructive autosave journal + unlimited command-pattern undo/redo | Fuzz & soak test harness |

### Scalability & Fallback Tiers

| Tier | Target Hardware / API | Max Active Particles | Fluid Mode | Collision Mode |
| --- | --- | ---: | --- | --- |
| **Tier 3 — Ultra (Desktop/Console)** | Vulkan 1.3, DX12, Metal 3, WebGPU Desktop | 2,500,000 | Live 128³–256³ GPU solver | GPU SDF + Depth Buffer + Analytic |
| **Tier 2 — Standard (Desktop/Laptop)** | Vulkan 1.1, DX12, Metal 2, WebGPU | 500,000 | Live 64³–128³ or cached 3D atlas | Depth Buffer + Analytic |
| **Tier 1 — Mobile / WebGPU-Light** | Mobile Vulkan/Metal, WebGPU Mobile | 50,000 | Pre-baked 32³–64³ compressed atlas / flipbook | Analytic colliders |
| **Tier 0 — Fallback (WebGL2 / GL3 / CPU)** | WebGL2, Godot Compatibility, Headless CPU | 10,000 (Wasm/CPU sim + GPU instancing) | Baked flipbook / 2D sheet fallback | Analytic colliders |

---

## 6. Explicit Non-Goals (v1.0–v2.0)

- **Not a full 3D DCC / modeling / character animation suite:** Users import static/rigged glTF meshes; Wanga does not build polygonal modeling or rigging tools.
- **Not a cloud-required SaaS editor:** Authoring, rendering, simulation, and export must work 100% offline locally.
- **Not using USD as the editable effect source format:** USD is supported only as an optional interchange export/import adapter, never as the live graph document.
- **Not shipping native engine graph exporters before runtime parity:** Niagara, VFX Graph, and `GPUParticles3D` native asset generation are Phase 4 deliverables after the portable runtime proves parity across all four targets.

---

## 7. Release Success Criteria

1. **Zero-reauthoring portability:** A reference showcase effect (multi-emitter burst + arcing tendrils + volumetric smoke + colliding debris + vector field + audio cues) runs in Unreal 5, Unity 6, Godot 4, and three.js with matching silhouette, timing, parameters, and < 5% visual diff (SSIM ≥ 0.95).
2. **Real production throughput:** Artists can author, profile, bake, and package an effect for any of the four engines in under 15 minutes with zero manual shader copy-pasting or material graph assembly.
3. **CI-verified quality:** Every release passes automated CPU↔GPU parity, shader compilation across all four engine dialects, and headless engine smoke renders.
