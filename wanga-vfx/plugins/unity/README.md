# Wanga VFX — Unity package (UPM)

`com.wangavfx.runtime` plays Wanga `.wfx.json` effects through the native runtime
(`crates/wanga-ffi`, C ABI revision 3 in `wanga_runtime.h`).

> **Status (verified on 2026-12-24):** compiled with Unity 6000.5.4f1 and Unity 2022.3.22f1
> in batchmode, with the Sprite/Ribbon/Mesh shaders reporting no shader errors and an editor
> smoke test covering ABI 3 particles, trail points, emitter metadata, tier clamping and
> renderer mesh building. A URP or HDRP scene draw on the GPU was **not** run, so visual
> appearance in those pipelines still needs an in-engine check. The `wanga_ffi` native
> library is not bundled in the repo.

## Install

1. Build the native runtime and copy the library into your project under
   `Assets/Plugins/<platform>/`:
   - **Windows x86_64**: `wanga_ffi.dll` → `Assets/Plugins/x86_64/wanga_ffi.dll`
   - **Linux x86_64**: `libwanga_ffi.so` → `Assets/Plugins/x86_64/libwanga_ffi.so`
   - **macOS**: `libwanga_ffi.dylib` → `Assets/Plugins/x86_64/libwanga_ffi.dylib` (or `Editor/`)

   ```bash
   cargo build -p wanga-ffi --release
   ```

2. Add the package: **Package Manager → + → Add package from disk…** and select
   `plugins/unity/com.wangavfx.runtime/package.json`, or copy the folder into
   `Packages/com.wangavfx.runtime/`.
3. Copy `examples/render_kinds.wfx.json` (sprite, ribbon, beam and mesh emitters) or any other
   `.wfx.json` into `Assets/` and keep the `.json` extension so Unity imports it as a
   **TextAsset**.
4. Add `WangaEffectRenderer` to a GameObject and assign the TextAsset. The renderer creates
   child layers for additive and alpha sprites, ribbons/beams and procedural meshes, using
   `Wanga/Sprite`, `Wanga/Ribbon` and `Wanga/Mesh`. Each shader has URP, HDRP and Built-in RP
   SubShaders, so the package uses the active render pipeline automatically.

## What the renderer draws

- **Sprites:** camera-facing billboards (or velocity-aligned streaks) with all 13 procedural
  shapes (0 glow, 1 spark, 2 star, 3 shard, 4 petal, 5 smoke, 6 ring, 7 rune, 8 bolt, 9 orb,
  10 prism, 11 caustic, 12 contour), per-emitter softness/dispersion, HDR colour, additive or
  alpha, optional `spriteTexture`.
- **Ribbons and beams:** camera-facing triangle strips built each frame from runtime trail
  centerlines (`wanga_runtime_copy_trail_points`), one strip per emitter/strand, with ribbon,
  lightning-branch and orbital-arc fragment profiles matching the studio WGSL.
- **Meshes:** all 7 procedural primitives (orb, crystal, block, ring, tentacle, monolith,
  torus), one instance per live mesh particle, oriented and scaled by the emitter's
  `world_matrix`, with emissive/iridescent lighting.
- **Transforms:** particle positions, velocities and trail points are already world-space
  after the runtime composes `parent`, `origin`, `rotation_quat` and `scale`.

## Scripts and shaders

| File | Purpose |
|---|---|
| `Runtime/WangaRuntimeNative.cs` | P/Invoke bindings (`wanga_ffi`, ABI 3), `WangaParticle` (64 bytes), `WangaEmitterInfo` (272 bytes), `WangaTrailPoint` (64 bytes), tier/emitter/trail calls |
| `Runtime/WangaEffect.cs` | `WangaEffect` (IDisposable): load JSON, playback, active parameters (`intensity`, `tint`), tier, particles, emitter/trail access, events |
| `Runtime/WangaEffectRenderer.cs` | MonoBehaviour: advances the effect, draws sprites, ribbons/beams and meshes, exposes `SetTier`, `SetIntensity`, `SetTint`, `Prewarm`, `GetEmitterInfo` |
| `Runtime/Resources/Wanga/{Sprite,Ribbon,Mesh}.shader` + `Wanga*Pass.cginc` | URP, HDRP and Built-in RP SubShaders for the three renderer families |
| `Shaders/WangaAdditive.shader` | Legacy ABI 2 additive sprite shader, kept for compatibility; not used by the new renderer |
| `Editor/WangaMcpBridge.cs` | `[InitializeOnLoad]` Editor loopback TCP bridge (`127.0.0.1:47702`) |

`SetVec3` was removed in ABI 3. Active runtime parameters are only `intensity` (float, 0..4)
and `tint` (colour). `scalabilityTier` / `SetTier(0..3)` selects ultra, standard, mobile or
fallback; the runtime rebuilds the simulation at t = 0 with proportionally clamped
capacities.

## Live MCP bridge (`127.0.0.1:47702`)

`Editor/WangaMcpBridge.cs` starts with the Editor; use **Wanga VFX → MCP Bridge →
Restart Bridge / Stop Bridge** to control it. Socket I/O and file writes run on background
threads; `EditorApplication.update` drains prepared requests on the main thread for Unity API
calls. Each connection buffers partial lines and answers pipelined requests in order.

| Method | Behaviour |
|---|---|
| `ping` | Returns `engine`, `version`, `port`, `abi` (3). |
| `push_effect` | Writes `Assets/WangaVFX/Generated/Effects/<id>.wfx.json`, refreshes assets, and calls `LoadEffect` on matching `WangaEffectRenderer`s; with `spawn: true` creates `WangaEffect_<id>` when none exists. |
| `push_material` | Writes `Assets/WangaVFX/Generated/Shaders/<id>.<shader_ext>` and copies PNG maps when `maps_dir` is set. |
| `set_param` | Sets `name` on matching renderers. Values: number → float (`intensity`), `[r,g,b,a]` / `{r,g,b,a}` → colour (`tint`). Other parameter names, including vec3 values, are rejected. |
| `trigger_event` | Playback names `play`, `pause`, `toggle`, `stop`, `restart`, `seek`, `prewarm`, `loop`/`set_loop`, `tier` (number 0..3), or a custom event forwarded to `onWangaEvent`. |

Effect and material ids must be non-empty and use only letters, digits, `_` and `-`.
Unsupported `shader_ext` values, requests over 8 MiB, and reloads that fail after a push
return JSON-RPC errors. `LoadEffect` parses the new document before replacing the live
effect, so a rejected reload keeps the old effect running. In edit mode playback advances
only in Play mode. Override the endpoint with `WANGA_BRIDGE_UNITY_ADDR` (loopback
`host:port`) or `WANGA_BRIDGE_UNITY_PORT` (`_ADDR` wins).

## Usage

```csharp
using WangaVfx;

var fx = new WangaEffect(System.IO.File.ReadAllText("render_kinds.wfx.json"));
fx.SetLoop(true);
fx.SetIntensity(2.0f);
fx.SetTint(Color.white);
fx.SetTier(1);                  // standard tier, sim resets to t = 0
fx.Restart();

// every frame
fx.Advance(Time.deltaTime);
var particles = new System.Collections.Generic.List<WangaParticle>();
fx.CopyParticles(particles);    // world-space positions, metres, Y up
var events = new System.Collections.Generic.List<WangaEvent>();
fx.DrainEvents(events);         // started / looped / finished / audio_cue
fx.Dispose();
```

Or attach `WangaEffectRenderer`, assign `effectJson`, and let it advance and draw.

## Notes and limits

- Effect space and world space are metres, Y up before conversion to Unity units. Use the
  GameObject transform to move, rotate or scale the whole effect.
- Rendering rebuilds CPU meshes each frame; this is suitable for artist-scale effects on an
  RTX 3060-class GPU, not for million-particle simulations.
- Only `TextAsset` loading is built in; addressables/streaming can call `LoadEffect(string)`
  with any JSON text.
- With `prewarmSteps > 0`, `LoadEffect` starts from the warmed state without emitting
  `started`; with `prewarmSteps == 0` and `autoPlay`, it restarts and emits `started`.
- Audio cues are surfaced as events only. Material Lab custom WGSL is not compiled by Unity.
- URP/HDRP SubShaders compile, but a scene/GPU draw was not verified in this workspace.
