# 02 — Feature Map & Cross-Target Capability Matrix

> **Implementation status (updated 2026-12-26):** This file mixes shipped features with target
> features. Section 1 items marked Phase 1–3 are not all present (`.wpack`/`.wcache`,
> `wanga-graph`, `wanga-assets`, `wanga-audio`, `wanga-bake`, EXR/WebP/VDB/VAT/video export,
> fluid domains, and 16-bit bakes are design targets only). **Every `Full` cell in the Section 2
> parity matrix is a target goal, not current parity.** What actually ships: `wgpu` compute
> particles (capacity validator allows up to 2.5M, but no 2.5M live-preview benchmark exists),
> sprites/flipbooks/meshes/ribbons/beams in the desktop renderer, 36 procedural materials with
> 10 map channels and 14-band thin-film interference, a WGSL compile button (not automatic
> hot-reload), WGSL/GLSL/HLSL/Unity-URP/Unreal-USF/Godot/three.js `.mjs` MeshPhysicalMaterial module codegen (not
> TSL), and Unreal/Unity/Godot/three.js plugins with full sprite/ribbon/beam/mesh rendering on ABI 3 plus live MCP bridges (Unity compiled in 6000.5.4f1 and 2022.3.22f1, Unreal in UE 5.8.4; no scene/PIE draw, Godot scripts untested, three.js Node-tested only). Runtime tiers 0–3 clamp simulation capacity.

Every feature in **Wanga VFX Studio** is mapped to its domain, priority (`P0` release blocker, `P1` core production, `P2` expansion), delivery phase (`P0`–`P4`), and exact runtime behavior across all four target engines.

---

## 1. Domain Feature Map

### A. Simulation & Particle Engine (`wanga-sim-cpu`, `wanga-sim-gpu`)

| Feature | Priority | Phase | Notes |
| --- | --- | --- | --- |
| System → Emitter hierarchy (unlimited emitters, bounded by tier budget) | P0 | Phase 0 | Parent-child transform inheritance, world/local simulation space |
| Spawn modes: Constant rate, Burst list, Distance-traveled, Event-driven | P0 | Phase 1 | Sub-frame spawn interpolation to prevent clumping at high velocity |
| Spawn shapes: Point, Box, Sphere/Shell, Cone, Cylinder, Torus, Line/Spline, Mesh Surface/Vertex | P0 | Phase 1 | Weighted triangle-area sampling on imported glTF meshes |
| GPU SoA particle pool + atomic alive/dead ring buffers + indirect draw | P0 | Phase 1 | Zero CPU readback on hot path; scales to 2.5M particles |
| Forces: Gravity, Drag, Point Attractor/Repulsor, Vortex, Wind, Curl Noise, 3D Vector Field (FGA/VDB) | P0 | Phase 1 | Composable force stack in Update stage |
| Collisions: Analytic (Plane, Sphere, Box, Capsule), Depth-buffer screen-space, Signed Distance Field (SDF) | P1 | Phase 1–2 | Bounce, friction, stick, kill, and emit collision event |
| GPU Event Bus & Sub-Emitters (OnBirth, OnDeath, OnCollide, OnCustomTrigger) | P0 | Phase 1 | Fixed-capacity GPU event ring buffer consumed by child emitters |
| Deterministic PRNG (PCG32 / Philox counter-based per-particle seed) | P0 | Phase 0 | Identical results across CPU & GPU and across scrub/seek |
| Scalability Tiers & Dynamic LODs (Distance fade, significance budget, screen-size culling) | P0 | Phase 2 | Per-emitter LOD multipliers + hard tier ceilings |

### B. Procedural Shader & PBR Material Studio (`wanga-material`)

| Feature | Priority | Phase | Notes |
| --- | --- | --- | --- |
| Procedural PBR + Optical Material Library (36+ built-in shaders surpassing Caldera's 24 + GLSL Studies + Shader Skills + crystal/flesh/caustic/tentacle optical studies) | P0 | Phase 1 | Toroidal wrapped Perlin/Simplex/Voronoi/fBM/ridged/billow/domain-warp math; zero seam tiling |
| GPU PBR Map Pack Baker (`wgpu` 2-pass bake at 256–2048 px) | P0 | Phase 1 | Albedo (sRGB), Roughness, IoR Specular (IOR F0 level, 0.5 = neutral IOR 1.5; metals 1.0), Metallic, Tangent Normals (+Y), Height (written as an 8-bit RGBA8 PNG channel; 16-bit PNG/EXR is not exported yet), Alpha (opacity: 1 − transmission × optical mask), 8-dir 6-scale Horizon AO, plus Emissive and Curvature. Exported with the shader in Material Lab, `wanga material-bake`, and MCP (`bake_material_maps`, `prompt_to_material` `bake_dir`) |
| Physical Optical & VFX BRDFs | P0 | Phase 1 | Anisotropic GGX + Smith visibility, dual-lobe clearcoat, Charlie sheen, 14-band thin-film iridescence (Airy interference), RGB chromatic dispersion refraction, backlit SSS translucency, Fresnel Voronoi cracks, topographic contour isolines, dual-layer chromatic caustics |
| Source Photo Patch Sampling (Caldera frequency separation) | P1 | Phase 1 | Import any reference image patch, separate local micro-detail from broad lighting, crossfade tile boundaries seamlessly |
| Sculpted 3D Preview Stage & Relighting | P0 | Phase 1 | Calibration Lathe Ball (grooved meridians + 5 dimples + turned base), Faceted Crystal Cluster, Sculpted Torus Knot, Flat Relief Plate; 3-point studio lighting + HDRI dome + AgX/AgX Punchy/Neutral/ACES tonemapping |
| Live WGSL / GLSL Authoring & Multi-Target Material Export | P0 | Phase 1–2 | Editable WGSL formula buffer with an explicit Compile button (no automatic hot-reload; uncompiled edits are flagged and never exported) + export to WGSL, GLSL 450, HLSL SM6, Unity URP ShaderLab (URP only), Unreal HLSL `.usf`, Godot 4 `.gdshader`, and a three.js `.mjs` `MeshPhysicalMaterial` map module (not TSL) |
| **Prompt-to-Shader / Material Synthesis** | P0 | Phase 1–2 | Natural-language material & shader prompt synthesizer (`synthesize_material_from_prompt`) producing live-compilable WGSL `user_surface(p, t)` code + tuned optical/PBR parameters in `04/ MATERIAL LAB`, the AI panel, and `wanga mcp` (`prompt_to_material`) |
| Direct VFX Binding (`Material → Mesh / Sprite / Ribbon Emitter`) | P0 | Phase 1 | Bind any procedural or custom material directly to 3D instanced VFX meshes, ribbons, beams, and particles; per-emitter `material_wgsl` and optional `material_optical` persist across `.wfx.json`, Undo/Redo, and headless renders, and live sync only writes to explicitly bound emitters |

### C. Node Graph & Shader Compiler (`wanga-graph`)

| Feature | Priority | Phase | Notes |
| --- | --- | --- | --- |
| Multi-stage Flow Graph (`Spawn`, `Initialize`, `Update`, `Fluid`, `Render`, `Material`) | P0 | Phase 1 | Strongly typed pins, live error diagnostics, subgraph/function nodes |
| Built-in Math & Procedural Library (vec2/3/4, mat3/4, trig, Perlin/Simplex/Curl/Voronoi/FBM, SDF primitives) | P0 | Phase 1 | Consistent deterministic noise functions across all backends |
| Data Nodes: Sample Curve, Sample Color Gradient, Sample Texture2D/3D, Sample Mesh, Read Parameter | P0 | Phase 1 | Curves & gradients baked into compact LUT textures for O(1) GPU lookup |
| SSA IR + Constant Folding + Dead-Code Elimination + Cost Estimator | P0 | Phase 1 | Enforces per-tier instruction/register/texture-fetch budgets |
| Multi-target Shader Codegen: WGSL, HLSL SM6, GLSL 450, Unity ShaderLab, Unreal USF, Godot Shader, three.js module | P0 | Phase 1–2 | Hand-written verified emitters (no `naga` translation pass; no GLSL ES 300 or TSL target) |
| Hot-patch Uniforms (edit literals/curves/colors with zero pipeline recompile) | P0 | Phase 1 | Maps editable literals to a packed uniform buffer during authoring |
| Capability Validation Matrix (flags unsupported nodes per target tier before export) | P0 | Phase 2 | Explicit warnings & auto-fallback suggestions |

### D. Renderers & Look (`wanga-render`)

| Feature | Priority | Phase | Notes |
| --- | --- | --- | --- |
| Sprite Renderer (camera-facing, velocity-aligned, custom-axis, soft depth fade) | P0 | Phase 0 | Alpha-blended, additive, premultiplied, alpha-cutout |
| Flipbook / Sub-UV Renderer (random frame, lifetime-mapped, optical-flow motion-vector blend) | P0 | Phase 1 | Supports EXR/PNG/KTX2 atlases |
| Ribbon / Trail Renderer (camera-facing strip, normal-aligned, UV tiling, width/color over length) | P0 | Phase 1 | GPU-constructed strip indices from linked particle ring buffer |
| World-Space Beam Renderer (start→target spline, multi-strand noise displacement, volumetric crossed/cylindrical core) | P0 | Phase 1 | True 3D silhouette from all orbit angles including end-on |
| GPU-Instanced Mesh Renderer (glTF 2.0 meshes, per-instance TRS, custom material graph, PBR/emissive) | P0 | Phase 1 | Supports debris, crystal shards, custom spell geometry |
| Volumetric Ray-March Renderer (fluid domains + procedural 3D volumes) | P1 | Phase 1 | Depth-tested against opaque scene geometry |
| Projected Decal & Dynamic Light Renderers | P1 | Phase 2 | Emits lightweight runtime light/decal proxy structs for host engine |
| Studio Post-Processing (HDR ACES/AgX tonemapping, physical bloom, exposure, environment HDRI) | P0 | Phase 0 | Viewport preview only; toggleable to inspect raw linear HDR output |

### E. Authoring, Sequencer, Audio & Workflow (`wanga-editor`, `wanga-audio`)

| Feature | Priority | Phase | Notes |
| --- | --- | --- | --- |
| 5-Mode Dockable Studio UI (`Viewport`, `Node Graph`, `Particle Lab`, `Material Lab`, `Sequencer`) | P0 | Phase 0–1 | Custom `egui_dock` workspaces, persistent layouts, zero redundant chrome |
| Direct 3D Viewport Gizmos (Translate/Rotate/Scale, emitter bounds, force field cages, snapping) | P0 | Phase 1 | Multi-select, focus (`F`), ortho/persp, orientation tripod |
| Inline-Curve Sequencer (track bars, keyframe diamonds, inline bezier curve splines, frame/timecode ruler) | P0 | Phase 1 | Multi-layer curve overlay, onion-skinning, looping markers |
| Asset Browser (`ASSETS` / `Files` with thumbnails, tags, drag-to-viewport/graph, live reload) | P1 | Phase 1–3 | Presets, noise library, meshes, textures, prefabs |
| Audio Preview & Cue Markers (WAV/OGG import, viewport waveform strip, transient snap, runtime cue export) | P1 | Phase 2–3 | Exports event timing + metadata; host engine handles 3D playback |
| Real-Time GPU Profiler (top-bar telemetry, per-pass ms breakdown, VRAM, overdraw heatmap, particle table) | P0 | Phase 1 | Baseline snapshot diffing (`Pin A` / `Compare`) |
| Undo/Redo Command Stack, Prefabs/Sub-systems, Collaboration-ready Git diffs | P0 | Phase 1–3 | Deterministic sorted JSON keys, content-addressed binary pack |
| Headless CLI (`wanga`) | P0 | Phase 1–2 | Validation, headless GPU render, contact sheets (VFX + 36 materials), bake, bench, batch export |

### G. Full MCP Server & Live Engine Bridges (`wanga-mcp`)

| Feature | Priority | Phase | Notes |
| --- | --- | --- | --- |
| Stdio JSON-RPC 2.0 MCP Server (`wanga mcp`) | P0 | Phase 2 | Full Model Context Protocol server (`initialize`, `tools/list`, `tools/call`, `resources/list`) for AI agents & pipeline automation |
| Effect & Graph Authoring MCP Tools | P0 | Phase 2 | `list_presets`, `load_effect`, `validate_effect`, `inspect_effect`, `edit_emitter`, `compose_part`, `prompt_to_vfx`, `render_preview`, `export_engine_bundle` |
| Material & Shader MCP Tools | P0 | Phase 2 | `list_materials`, `inspect_material`, `prompt_to_material`, `bake_material_maps`, `export_material_shader` |
| **Unreal Engine 5 Live Bridge** (`plugins/unreal/WangaVFX/Scripts/WangaMcpBridge.py` + TCP/Remote Control) | P0 | Phase 2 | Live push of `.wfx.json`, `.usf` HLSL shaders & baked 2K PBR maps into Unreal Content Browser, spawn/update `AWangaEffectActor`, drive parameters & trigger events from MCP or Studio |
| **Unity 6+ Editor Live Bridge** (`plugins/unity/com.wangavfx.runtime/Editor/WangaMcpBridge.cs`) | P0 | Phase 2 | Local TCP JSON-RPC editor listener for live `.wfx.json` hot-reload, ShaderLab/texture import, Play/Edit-mode `WangaEffect` spawning, parameter driving & event triggering |
| **Godot 4 Editor Live Bridge** (`plugins/godot/addons/wanga_vfx/wanga_mcp_bridge.gd`) | P0 | Phase 2 | `EditorPlugin` TCP JSON-RPC server for live `.wfx.json` + `.gdshader` + PBR texture push into `res://`, scene node attach, live parameter updates & event triggers |
| Bridge Discovery, Health & Multi-Engine Broadcast (`wanga bridge` / `bridge_*` MCP tools) | P1 | Phase 2 | Ping/status checks (`bridge_status`), simultaneous multi-engine push (`bridge_push_effect`, `bridge_push_material`, `bridge_set_param`, `bridge_trigger_event`) |

### F. Offline Bakes & Interchange (`wanga-bake`)

| Feature | Priority | Phase | Notes |
| --- | --- | --- | --- |
| HDR Flipbooks & Image Sequences (16-bit EXR, PNG, WebP) | P1 | Phase 3 | Color + Alpha + Optional Motion Vector, Normal, Depth, Emissive AOVs |
| OpenVDB (`.vdb`) Fluid Export & Import | P1 | Phase 3 | Behind feature flag with reference validation against OpenVDB fixtures |
| Vertex Animation Textures (VAT) & Point Caches | P2 | Phase 3 | For mesh destruction / baked debris on Tier 0 hardware |
| Video Preview Export (MP4 H.264 / WebM VP9 with optional stereo audio) | P2 | Phase 3 | Uses system FFmpeg or bundled encoder CLI |

---

## 2. Cross-Target Runtime & Export Parity Matrix

> **Target matrix, not shipped parity (updated 2026-12-26).** Shipped Unity, Unreal, three.js
> and Godot plugins now draw sprites, ribbon/beam strips from runtime trail points, and 7
> procedural mesh kinds with emitter transforms, and support tier clamping (Unity 6000.5.4f1
> and 2022.3.22f1 compiled; Unreal UE 5.8.4 compiled; three.js Node-tested; Godot untested).
> They still do not implement RDG/RenderingDevice compute, GPU sort, distance LOD, colliders,
> audio callbacks, or the GPU compute cells below. three.js is a CPU-solver wasm + three.js
> `Group` renderer with shaders (no WebGPU compute, no TSL, no PNG/flipbook textures).
> Treat this table as a roadmap only.

Legend: **Full** = target GPU compute/native parity · **Scaled** = reduced budget or baked fallback · **Phase 4** = native engine asset exporter (optional alongside runtime)

| Capability | Studio (`wgpu`) | Unreal Engine 5 | Unity 2022.3+ (URP target) | Godot 4 (Forward+/Mobile) | Godot 4 (Compat GL3) | three.js (WebGPU) | three.js (WebGL2) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **GPU Compute Particles (1M+)** | Full | Full (RDG Compute) | Full (Compute + Indirect) | Full (`RenderingDevice`) | Scaled (CPU+Instanced) | Full (WebGPU Compute) | Scaled (Wasm+Instanced) |
| **Sprites / Flipbooks / Ribbons / Beams** | Full | Full | Full | Full | Full | Full | Full |
| **GPU-Instanced glTF Meshes** | Full | Full | Full | Full | Full | Full | Full |
| **Sub-Emitters & GPU Events** | Full | Full | Full | Full | Scaled (CPU Events) | Full | Scaled (Wasm Events) |
| **Procedural PBR & Optical Materials (PBR Map Pack Bake + Shaders)** | Full (WGSL) | Full (HLSL `.usf` + PBR) | Target: URP ShaderLab (HDRP not emitted) | Target: `.gdshader` | Target: `.gdshader` | Target: `.mjs` MeshPhysicalMaterial module (not TSL) | Target: GLSL ES3 |
| **Live MCP Engine Bridge (Hot-Reload & Scene Sync)** | Full (`wanga mcp`) | Full (UE5 Bridge) | Full (Unity Editor Bridge) | Full (Godot 4 Bridge) | Full (Godot 4 Bridge) | Scaled (CLI Export) | Scaled (CLI Export) |
| **Depth-Buffer Scene Collision** | Full | Full | Full | Full | Analytic Only | Full (Depth Tex) | Analytic Only |
| **Dynamic Lights & Decals** | Full | Full (UE Proxies) | Full (Unity Proxies) | Full (Godot Proxies) | Lights Only | Full (Three Lights) | Lights Only |
| **Runtime Parameters & Events API** | Full | Full (C++ & BP) | Full (C#) | Full (GDScript & C#) | Full (GDScript & C#) | Full (TS/JS) | Full (TS/JS) |
| **Scalability Tiers & Distance LOD** | Full | Full | Full | Full | Full | Full | Full |
| **Audio Cue Callbacks** | Full | Full (Delegate) | Full (C# Event) | Full (Signal) | Full (Signal) | Full (EventTarget) | Full (EventTarget) |
| **Native Engine Asset Export** | — | Phase 4 (Niagara subset) | Phase 4 (VFX Graph subset) | Phase 4 (`GPUParticles3D`) | Phase 4 (`CPUParticles3D`) | Native TSL Bundle | Native Shader Bundle |
