# 05 — Technical Design Document (Part 2): Runtime API & Engine Export Plugins

> **Implementation status (updated 2026-12-26):** This describes the target runtime/plugin
> architecture. Shipped reality: `wanga-runtime` is a deterministic CPU simulation/playback
> runtime with a polling/copy C ABI revision 3 (`wanga-ffi`, `include/wanga_runtime.h`,
> `wanga-wasm`, `wanga-godot`). ABI 3 exposes world-space 16-float particles, per-emitter
> render metadata with world/render matrices, and world-space ribbon/beam centerline trail
> samples; active parameters are only `intensity` and `tint`; tiers 0–3 clamp enabled
> capacities proportionally. `wanga-wasm` is a plain `wasm32` C-ABI cdylib (not wasm-bindgen).
> Unity, Unreal, three.js and Godot plugins implement full sprite/ribbon/beam/mesh renderers
> (Unity compiled in Unity 6000.5.4f1 and 2022.3.22f1 with URP/HDRP/Built-in SubShaders,
> Unreal compiled in UE 5.8.4; no scene/GPU draw or PIE run, three.js Node-tested with a fake
> three namespace, Godot untested because Godot is not installed). They do not implement the
> GPU SoA layout, indirect dispatch, GPU sort/culling, fluid, or depth collision described
> below. See [Targets and limits](../../wanga-vfx/README.md#targets-and-limits).

---

## 1. Unified Simulation Runtime (`wanga-runtime`)

The runtime follows a **GPU-first, CPU-truth** design:
- **Desktop/Console/WebGPU (`Tier 1–3`)**: Full GPU compute simulation with zero per-frame CPU readback.
- **WebGL2 / Godot Compatibility / Headless CI (`Tier 0`)**: Deterministic `wanga-sim-cpu` solver writing compact instance buffers uploaded once per frame for GPU instanced drawing.

### 1.1 GPU Particle Memory Layout (`wanga-sim-gpu`)

Particles are stored in **Structure-of-Arrays (SoA)** GPU storage buffers so compute passes read only the streams they touch (maximizing L2 cache utilization at 1M–2.5M particles):

| Buffer | Format per Particle | Bytes | Used By |
| --- | --- | ---: | --- |
| `pos_age` | `vec4<f32>` (`xyz` world/local pos, `w` normalized age `0..1`) | 16 B | Update, Sort, Vertex |
| `vel_life` | `vec4<f32>` (`xyz` velocity, `w` inv_lifetime) | 16 B | Update, Vertex (velocity stretch) |
| `color_hdr` | `vec4<f16>` (packed `u32x2` linear HDR RGBA) | 8 B | Update, Vertex/Fragment |
| `rot_size` | `vec4<f16>` (packed `u32x2`: `size_x`, `size_y`, `rot_rad`, `rot_vel`) | 8 B | Update, Vertex |
| `custom_seed` | `vec4<f16>` (packed `u32x2`: `seed`, `subuv_frame`, `attr0`, `attr1`) | 8 B | Spawn, Update, Fragment |
| **Total** | **56 bytes / particle** (~140 MB VRAM at 2,500,000 max capacity) | **56 B** | Tier-scaled per emitter |

### 1.2 Indirect Compute Frame Execution (Zero CPU Readback)

```text
Pass 1: Prepare & Spawn (Compute)
  • Consumes dead-list atomic stack + CPU frame spawn count + GPU Event Ring Buffer
  • Initializes SoA slots, appends indices to alive_list_A

Pass 2: Simulate & Compact (Compute — DispatchIndirect from alive_count_A)
  • Evaluates compiled Update graph (forces, curl/vector fields, collisions)
  • Emits sub-emitter events to GPU Event Ring Buffer (death / collide / custom)
  • Dead particles push index back to dead-list; alive particles push to alive_list_B
  • Computes per-emitter world AABB via subgroup/atomic min-max

Pass 3: Frustum Cull & Optional Sort (Compute — DispatchIndirect)
  • Culls particles outside camera frustum (optional per emitter)
  • Alpha-blended emitters run GPU Radix Sort (key = quantized view depth)
  • Writes DrawIndirectArgs { vertex_count, instance_count = visible_count, ... }

Pass 4: Render (Graphics — DrawIndirect / DrawIndexedIndirect)
  • Vertex shader pulls particle fields via alive_list_B[instance_index]
  • Renders sprites, flipbooks, ribbons, beams, or instanced glTF meshes in 1 draw call per renderer
```

### 1.3 Procedural PBR & Optical Material Pipeline (`wanga-material` + `wanga-render`)

- **Pass 1 (`material_bake.wgsl`):** Evaluates toroidal wrapped procedural surfaces (all 24 Caldera bathhouse materials + 12 optical/VFX/mineral/organic shaders + custom user WGSL) with optional frequency-separated source photo patch sampling into `signalA` (Albedo + Roughness), `signalB` (Height + Metallic + OpticalMask + Detail), and `signalC` (HDR Emissive).
- **Pass 2 (`material_relief.wgsl`):** Derives dual-scale wrapped tangent-space normals (OpenGL +Y), 8-direction × 6-scale horizon-based ambient occlusion (HBAO), and cavity/curvature directly from the baked height field.
- **Pass 3 (`material_pbr.wgsl`):** Renders the sculpted calibration shader ball, crystal cluster, torus knot, or flat relief plate with vertex height displacement, depth testing, 3-point studio lighting + procedural HDRI softboxes, GGX + Smith specular, Karis EnvBRDF, dual-lobe clearcoat, Charlie sheen, 14-band Airy thin-film iridescence, 3-wavelength RGB chromatic dispersion refraction, backlit SSS translucency, ground contact shadow, bloom, and AgX tonemapping.
- **Accompanying PBR Map Pack:** Every material can bake and export the standard map set as PNGs alongside the shader: Albedo, Roughness, IoR Specular (dielectric level from the material IOR: `F0 * 12.5`, so 0.5 = neutral IOR 1.5; metallic pixels = 1.0), Metallic, Normals, Height, Alpha (opacity `1 - transmission * optical_mask`), and AO, plus Emissive and Curvature. The plate shader derives the IoR Specular and Alpha maps from the baked surface values and the material's IOR/transmission uniforms.
- **Multi-Target Export:** Generates ready-to-compile WGSL, GLSL 450, HLSL SM6, Unity ShaderLab, Unreal HLSL `.usf`, Godot 4 `.gdshader`, and three.js TSL shaders that bind the accompanying map pack.

### 1.4 Full MCP Server & Live Engine Bridges (`wanga-mcp`)

- **Stdio JSON-RPC 2.0 MCP Server (`wanga mcp`):** Exposes tools for inspecting/editing effects, composing presets/parts, authoring/baking/exporting materials, rendering GPU previews, and pushing live assets to connected game engines.
- **Engine Bridge Transport:** Lightweight newline-delimited JSON-RPC over loopback TCP (`127.0.0.1:47701` Unreal, `47702` Unity, `47703` Godot, configurable via env vars) paired with companion editor scripts (`WangaMcpBridge.py` for UE5, `Editor/WangaMcpBridge.cs` for Unity 6+, `wanga_mcp_bridge.gd` for Godot 4). Socket I/O runs off the editor UI thread (background threads in Unity/Unreal, non-blocking per-connection buffers in Godot `_process`) and buffers partial or pipelined requests. Supports `ping`, `push_effect`, `push_material`, `set_param`, and `trigger_event`. `push_effect` writes `<id>.wfx.json` into the engine project, reloads matching scene actors/nodes, and spawns one (`AWangaEffectActor`, Unity `WangaEffectRenderer` GameObject, or a `wanga_effect_node.gd` node) when `spawn` is true and none matches. When `bridge_push_material` gets a `maps_dir`, it bakes the full accompanying PBR map pack into that folder before the push (optional `map_size`, default 512), returns `maps_dir` + `baked_files`, and the engine bridge copies the PNG maps into the project (`Assets/WangaVFX/Generated/Textures/<id>`, `Content/WangaVFX/Generated/Textures/<id>`, or `res://wanga_generated/textures/<id>`). `set_param` accepts a number (float), 3-value vector, or 4-value color and applies it to live effects matching `effect_id`; `trigger_event` handles playback names (`play`, `pause`, `toggle`, `stop`, `restart`, `seek`, `prewarm`, `loop`/`set_loop`) and forwards other names to the effect's event callback. Missing effects, rejected parameters and engine errors return JSON-RPC errors instead of a stub `ok`.

### 1.4 CPU Reference Truth (`wanga-sim-cpu`)

Executes the exact same SSA IR bytecode and Philox counter-based PRNG on the CPU with Rayon work-stealing across emitters. Used for:
1. Golden-frame CI verification against GPU compute backends (`Vulkan`, `DX12`, `Metal`, `WebGPU`).
2. Tier 0 fallback (WebGL2 & Godot Compatibility GL3) producing compact instance vertex streams.
3. Headless server/CI simulation & deterministic bake export without requiring a GPU driver.

---

## 2. Portable Runtime API Contract

Every engine plugin exposes the same conceptual lifecycle and parameter model, backed by `wanga-ffi` (C ABI) or `wanga-wasm`.

### 2.1 C ABI Surface (`wanga_runtime.h` via `cbindgen`)

```c
typedef struct WangaContext WangaContext;
typedef struct WangaAsset   WangaAsset;
typedef struct WangaEffect  WangaEffect;

typedef enum WangaTier { WANGA_TIER_FALLBACK = 0, WANGA_TIER_MOBILE = 1, WANGA_TIER_STANDARD = 2, WANGA_TIER_ULTRA = 3 } WangaTier;
typedef enum WangaEventKind { WANGA_EVT_FINISHED = 0, WANGA_EVT_CUSTOM = 1, WANGA_EVT_AUDIO_CUE = 2 } WangaEventKind;

typedef struct WangaEvent {
    WangaEventKind kind;
    const char*    name;          // valid for duration of callback
    float          time_sec;
    float          pos[3];        // meters, right-handed Y-up (plugins convert to engine coords)
    float          scalar;        // gain_db or custom energy
} WangaEvent;

typedef void (*WangaEventCallback)(void* user_data, const WangaEvent* evt);

// Context & asset lifecycle
WangaContext* wanga_ctx_create(WangaTier tier, uint32_t max_vram_mb);
void          wanga_ctx_destroy(WangaContext* ctx);
WangaAsset*   wanga_asset_load(WangaContext* ctx, const uint8_t* wfx_bytes, size_t wfx_len, const uint8_t* wpack_bytes, size_t wpack_len);
void          wanga_asset_release(WangaAsset* asset);

// Instance lifecycle (pool-friendly, zero-alloc on reset/play)
WangaEffect*  wanga_effect_create(WangaContext* ctx, const WangaAsset* asset, uint32_t seed);
void          wanga_effect_destroy(WangaEffect* fx);
void          wanga_effect_play(WangaEffect* fx);
void          wanga_effect_pause(WangaEffect* fx, bool paused);
void          wanga_effect_stop(WangaEffect* fx, bool allow_linger);
void          wanga_effect_seek(WangaEffect* fx, float time_sec);
void          wanga_effect_reset_params(WangaEffect* fx);

// Typed runtime parameters (resolved by pre-hashed u32 param_id on hot path)
uint32_t      wanga_asset_param_id(const WangaAsset* asset, const char* name);
void          wanga_effect_set_f32(WangaEffect* fx, uint32_t param_id, float value);
void          wanga_effect_set_vec3(WangaEffect* fx, uint32_t param_id, float x, float y, float z);
void          wanga_effect_set_color(WangaEffect* fx, uint32_t param_id, float r, float g, float b, float a);
void          wanga_effect_emit_event(WangaEffect* fx, const char* event_name, const float pos[3], const float vel[3]);

// Per-frame tick & render packet extraction
void          wanga_effect_set_transform(WangaEffect* fx, const float mat4_col_major[16]);
void          wanga_effect_set_camera(WangaEffect* fx, const float view_proj[16], const float cam_pos[3], float lod_dist_m);
void          wanga_effect_step(WangaEffect* fx, float dt_sec, WangaEventCallback cb, void* user_data);
void          wanga_effect_get_bounds(const WangaEffect* fx, float out_min[3], float out_max[3]);
void          wanga_effect_get_stats(const WangaEffect* fx, uint32_t* active_particles, float* sim_ms);
```

### 2.2 Frame-Budget & Pooling Guarantees
- `wanga_effect_step` performs **zero heap allocations** after instance creation.
- Calling `wanga_effect_stop(fx, true)` stops new spawns while letting existing particles/smoke finish their natural lifetime before firing `WANGA_EVT_FINISHED`.
- `wanga_effect_reset_params` + `wanga_effect_play` enables sub-microsecond object pooling in all four engines.

---

## 3. Target Engine Export Plugins

### 3.1 Unreal Engine 5 Plugin (`plugins/unreal/WangaVFX`)

| Aspect | Architecture |
| --- | --- |
| **Distribution** | Standard UE 5.4+ `.uplugin` (Fab / ZIP / Git submodule); prebuilt static libs (`Win64`, `Linux`, `Mac`, `Android`, `iOS`) in `Source/ThirdParty/WangaRuntime` |
| **Runtime Component** | `UWangaComponent : public UPrimitiveComponent` (supports Blueprints, Sequencer track binding, object pooling, `OnWangaFinished` / `OnWangaAudioCue` delegates) |
| **GPU Rendering (Zero CPU Mesh Rebuilds)** | Custom `FWangaSceneProxy` + **RDG (Render Dependency Graph)** compute dispatch (`FRDGBuilder`) executing compiled HLSL SM6 shaders directly into `FRDGBuffer` SoA pools, drawn via `RHIDrawIndexedIndirect` in `Translucent` / `Opaque` passes — **no `UProceduralMeshComponent` CPU vertex rebuilds** |
| **Coordinate & Unit Bridge** | Automatically converts Unreal left-handed Z-up centimeters ↔ Wanga right-handed Y-up meters in component uniform upload |
| **Scene Integration** | Reads UE `SceneDepth` texture for soft particles & depth-buffer collisions; spawns optional lightweight `UPointLightComponent` / `UDecalComponent` proxies; triggers `USoundBase` / MetaSound cues via `OnWangaAudioCue` |
| **Zero Manual Material Step** | Export bundles `.wfx.json` + `.wpack` + generated `.usf` HLSL shaders imported cleanly via `UWangaAssetFactory` (drag-and-drop `.wfx.json` into Content Browser creates a `UWangaEffectAsset` automatically) |
| **Phase 4 Native Export** | Optional `Wanga → Niagara` converter emitting a `UNiagaraSystem` for emitters whose node graph maps cleanly onto Niagara modules (with explicit capability report for unsupported custom nodes) |

### 3.2 Unity 6+ Package (`plugins/unity/com.wangavfx.runtime`)

| Aspect | Architecture |
| --- | --- |
| **Distribution** | Unity Package Manager (UPM) package (`package.json` installable via git URL, local tarball, or OpenUPM) bundling native Rust libs per platform (`Plugins/x86_64`, `arm64`, `macOS`, `iOS`, `Android`) |
| **Runtime Component** | `WangaEffect : MonoBehaviour` + `WangaEffectAsset : ScriptableObject` (custom `ScriptedImporter` handles `.wfx.json` + `.wpack` automatically on drop into `Assets/`) |
| **GPU Rendering (SRP-Native)** | Uses Unity `ComputeShader` (compiled HLSL from `wanga-graph`) + `GraphicsBuffer` SoA pools + `Graphics.RenderPrimitivesIndirect` inside a custom `ScriptableRenderFeature` (URP), `CustomPass` (HDRP), or `CommandBuffer` (Built-in) — **all 3 pipelines supported out of the box with zero manual shader selection** |
| **Scene Integration** | Samples `_CameraDepthTexture` for soft fade & collisions; exposes C# `SetFloat`/`SetVector`/`SetColor`/`EmitEvent`/`OnAudioCue`; integrates with Unity C# `LODGroup` and culling bounds |
| **Coordinate Bridge** | Flips Z handedness (Unity left-handed Y-up meters ↔ Wanga right-handed Y-up meters) in uniform matrix setup |
| **Phase 4 Native Export** | Optional `Wanga → VFX Graph` subset exporter generating `.vfx` HLSL operator blocks for URP/HDRP projects |

### 3.3 Godot 4.x GDExtension (`plugins/godot/addons/wanga_vfx`)

| Aspect | Architecture |
| --- | --- |
| **Distribution** | Godot 4.3+ AssetLib / `addons/wanga_vfx` **pure Rust GDExtension** (`godot-rs` / `gdext`). **Works identically in GDScript AND C# — zero .NET SDK requirement!** |
| **Runtime Node** | `WangaEffect3D : VisualInstance3D` registered natively via GDExtension with custom `ResourceFormatLoader` for `.wfx.json` / `.wpack` |
| **GPU Rendering (Renderer-Aware)** | **Forward+ & Mobile:** Runs compiled SPIR-V/GLSL 450 compute shaders directly on Godot's `RenderingDevice` (`CompositorEffect` / storage buffers) and renders via GPU indirect draw / `MultiMesh` with generated `.gdshader` materials.<br>**Compatibility (GL3 / WebGL2):** Automatically falls back to `wanga-sim-cpu` feeding a single persistent `MultiMeshInstance3D` per renderer |
| **Scene Integration** | Exposes Godot signals (`finished`, `custom_event`, `audio_cue`), `@export` parameters in Inspector, `World3D` frustum AABB culling, and `DEPTH_TEXTURE` soft fade on Forward+/Mobile |
| **Coordinate Bridge** | Zero conversion needed — Godot is already right-handed Y-up meters |
| **Phase 4 Native Export** | Optional exporter emitting native `GPUParticles3D` + `ParticleProcessMaterial` / `.gdshader` scenes for the supported subset |

### 3.4 three.js Package (`plugins/three/packages/three` → `@wanga-vfx/three`)

| Aspect | Architecture |
| --- | --- |
| **Distribution** | Standard ESM TypeScript npm package (`npm install @wanga-vfx/three`) bundling compact `wanga-wasm` (`.wasm` loaded lazily or inline) + pre-typed `.d.ts` definitions |
| **Public API** | `class WangaEffect extends THREE.Object3D` with `await WangaEffect.load(url, renderer)`, `play()`, `pause()`, `stop(linger)`, `seek(t)`, `setParameter(name, value)`, `emitEvent(name, pos, vel)`, `addEventListener('finished' \| 'audioCue' \| 'event', fn)`, `setTier(tier)`, `dispose()` |
| **WebGPU Path (Primary)** | Integrates with `THREE.WebGPURenderer`: compiles Wanga graph into **WGSL compute passes** (`renderer.computeAsync`) writing `THREE.StorageBufferAttribute` SoA buffers, rendered via generated **three.js TSL** (`three/tsl`) `NodeMaterial`s (sprites, ribbons, beams, instanced meshes, volumetric ray-march) |
| **WebGL2 Path (Automatic Fallback)** | Detects `THREE.WebGLRenderer` (or no `navigator.gpu`), automatically switches to **Tier 0/1**: runs `wanga-sim-cpu` inside `wanga-wasm` (with SIMD128 when available) writing packed `InstancedBufferAttribute`s + GLSL ES 300 materials, and uses baked flipbook atlases for fluid layers |
| **Bundle Budget** | Core JS + Wasm (gzipped) target **< 180 KB**; tree-shakeable so WebGPU-only apps can exclude CPU fluid fallback |

---

## 4. Offline Bake & Interchange Pipeline (`wanga-bake`)

For mobile/low-end budgets, cinematics, or external DCC workflows where live simulation is unnecessary:

| Output Format | Contents & Specs | Primary Use Case |
| --- | --- | --- |
| **HDR Flipbook & Image Sequences** | 16-bit half-float `.exr` or 8/16-bit `.png` / `.webp` atlas + JSON metadata (grid, FPS, bounding scale, pivot) | 2D/mobile games, lightweight sprites, engine-agnostic playback |
| **Data AOV Passes** | Separate aligned passes: **Motion Vectors** (for smooth sub-frame optical-flow blending), **Normal**, **Linear Depth**, **Emissive Mask** | High-quality low-FPS flipbooks with relighting in UE/Unity/Godot |
| **OpenVDB (`.vdb`)** | Sparse 3D grids (`density`, `temperature`, `vel`, `fuel`) behind `--features openvdb` adapter | Import Wanga fluids into Unreal Heterogenous Volumes, Houdini, Blender, Cinema4D |
| **Vertex Animation Textures (VAT)** | Position + Normal EXR textures + base glTF mesh | Baked debris/destruction replays on Tier 0 hardware at near-zero CPU cost |
| **Audio Cue Manifest & Stereo WAV** | 48 kHz 24-bit WAV mix + `cues.json` timestamps/parameters | Direct import into FMOD, Wwise, MetaSounds, Unity Audio, Web Audio |
| **Preview Video** | MP4 (H.264) / WebM (VP9) up to 4K 60 FPS with optional audio mix | Art reviews, dailies, store trailers |
