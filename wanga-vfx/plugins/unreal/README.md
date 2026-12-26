# Wanga VFX — Unreal Engine plugin

`WangaVFX` plays Wanga `.wfx.json` effects in Unreal Engine through the native runtime
(`crates/wanga-ffi`, C ABI revision 3 in `wanga_runtime.h`).

> **Status (verified on 2026-12-24):** compiled and linked in Unreal Engine 5.8.4 (installed
> build) for a Win64 Development Editor target and a Win64 Development Game target, using a
> temporary project with `wanga_ffi.dll` and `wanga_ffi.dll.lib` supplied locally. No
> in-editor PIE run was done, so visual appearance, blend modes and material setup are
> compile-verified only. No Unreal material `.uasset` files are shipped. The native runtime
> binaries are not bundled in the repo.

## What is included

| File | Purpose |
|---|---|
| `WangaVFX/WangaVFX.uplugin` | Plugin descriptor (`WangaRuntime` + `WangaVFX` runtime modules, ProceduralMeshComponent dependency) |
| `WangaVFX/Source/WangaRuntime/WangaRuntime.Build.cs` | Runtime module that links `wanga_ffi.dll.lib` and stages `wanga_ffi.dll` |
| `WangaVFX/Source/WangaRuntime/include/wanga_runtime.h` | Canonical C ABI revision 3 header (`WangaParticle` 64 bytes, `WangaEmitterInfo` 272 bytes, `WangaTrailPoint` 64 bytes) |
| `WangaVFX/Source/WangaVFX/Public/WangaEffectComponent.h` + `Private/WangaEffectComponent.cpp` | `UWangaEffectComponent`: loads an effect, ticks playback, Blueprint API, tier, events, `GatherParticles`, `GatherEmitters`, `GatherTrailPoints` |
| `WangaVFX/Source/WangaVFX/Public/WangaEffectActor.h` + `Private/WangaEffectActor.cpp` | `AWangaEffectActor`: advances the component and renders sprites, ribbon/beam strips and meshes into ProceduralMesh sections |
| `WangaVFX/Shaders/WangaSpriteShapes.usf` | Reference HLSL for all 13 procedural sprite shapes (`WangaShadeSprite(uv, color, extra, dispersion)`) |
| `WangaVFX/Shaders/WangaTrailShapes.usf` | Reference HLSL for ribbon/beam/arc shading (`WangaShadeTrail`) |
| `WangaVFX/Shaders/WangaMeshShapes.usf` | Reference HLSL for mesh shading (`WangaShadeMesh`) |
| `WangaVFX/Scripts/WangaMcpBridge.py` | Unreal Python Editor live MCP bridge (`127.0.0.1:47701`) |

## Rendering coverage

- **Sprites:** camera-facing billboard quads (or velocity-aligned streaks) in `Mesh`, split
  into additive and alpha sections, with per-emitter softness/dispersion passed in UV/colour
  channels and 13 procedural shapes via `WangaShadeSprite`.
- **Ribbons and beams:** camera-facing strips in `TrailMesh` built each tick from runtime
  trail centerlines, one strip per emitter/strand, with ribbons, branched lightning bolts and
  orbital arcs distinguished by `mode`, `branch_depth` and `strand`. U/V channels carry
  along-strip `s`, across-strip side, mode, strand and branch data.
- **Meshes:** all 7 procedural primitives (orb, crystal, block, ring, tentacle, monolith,
  torus) in `SolidMesh`, one section pair per additive/alpha kind, one instance per live mesh
  particle oriented and scaled by the emitter `world_matrix`, shaded via vertex colour and
  normal/tangent data (helper in `WangaMeshShapes.usf`).
- **Transforms:** runtime particle positions, velocities and trail samples are already
  world-space with emitter hierarchy transforms applied (metres converted to Unreal
  centimetres at the mesh boundary).
- **Blend routing:** `blend` 0 uses `SpriteMaterial`/`TrailMaterial`/`MeshMaterial`; `blend` 1
  uses the matching `*AlphaMaterial` and falls back to the additive material when unset.

## Build steps

1. Build the native runtime and copy the library into the `WangaRuntime` module:

   ```bash
   cargo build -p wanga-ffi --release
   ```

   - **Win64**: copy `wanga_ffi.dll` and `wanga_ffi.dll.lib` to
     `WangaVFX/Source/WangaRuntime/lib/Win64/` (or your project's matching staging folder).
   - **Linux**: copy `libwanga_ffi.so` to `.../lib/Linux/`.
   - **macOS**: copy `libwanga_ffi.dylib` to `.../lib/Mac/`.
2. Copy `WangaVFX/` into `<YourProject>/Plugins/WangaVFX/` and enable the plugin.
   `Procedural Mesh Component` is listed as a plugin dependency; enable it if your project
   disables it.
3. Put `render_kinds.wfx.json` or another `.wfx.json` in `Content/Effects/` and set
   `EffectJsonPath = "Effects/render_kinds.wfx.json"` on `UWangaEffectComponent`.
4. Create two-sided **unlit or emissive** materials that use vertex colour:
   - **SpriteMaterial:** UV0 = quad UV, UV1 = (sprite code, seed), UV2 = (normalized age,
     softness), UV3 = (dispersion, stretch, 0, 0); feed
     `WangaShadeSprite(TexCoord[0], VertexColor, float4(TexCoord[1].x, TexCoord[1].y,
     TexCoord[2].x, TexCoord[2].y), TexCoord[3].x)` into Emissive for the 13 shapes, or a
     plain `VertexColor → Emissive` material for soft quads.
   - **TrailMaterial:** vertex colour with UV0 = (s, across 0 or 1), UV1 = (mode, seed),
     UV2 = (normalized age, softness), UV3 = (dispersion, branch depth); use `WangaShadeTrail`
     for ribbon/beam/arc profiles, or plain vertex colour into Emissive.
   - **MeshMaterial:** vertex colour, world normal/tangent and UVs are provided: UV0 = mesh UV,
     UV1 = (seed, normalized age), UV2 = (softness, stretch), UV3 = (mesh kind, dispersion);
     plain `VertexColor → Emissive` or `WangaShadeMesh` both work.
   - Assign the materials on `AWangaEffectActor`: `SpriteMaterial`, `SpriteAlphaMaterial`,
     `TrailMaterial`, `TrailAlphaMaterial`, `MeshMaterial`, `MeshAlphaMaterial`. Blend mode
     itself comes from each material's blend settings (the actor only routes sections).

## Blueprint API (`UWangaEffectComponent`)

- `LoadEffect(path)`, `Play()`, `Pause()`, `TogglePlayback()`, `Stop()`, `Restart()`,
  `Seek(seconds)`, `Prewarm(steps)`, `SetLooping(bool)`
- `SetFloatParameter("intensity", 2.0)`, `SetColorParameter("tint", color)`,
  `GetFloatParameter(name, out)` — active parameters are only `intensity` and `tint`;
  `SetVec3Parameter` was removed in ABI 3
- `ScalabilityTier` (0 ultra, 1 standard, 2 mobile, 3 fallback), `SetScalabilityTier(tier)`,
  `GetScalabilityTier()` — a tier change rebuilds the simulation at t = 0 with clamped
  capacities
- `GatherParticles(out)` → world-space particles (cm, HDR colour, emitter index, sprite code,
  seed); `GatherEmitters(out)` → per-emitter metadata and matrices; `GatherTrailPoints(out)`
  → world-space ribbon/beam centerline samples
- Events: `OnWangaEvent(EventName, Payload)` — `started`, `looped`, `finished`, `audio_cue`
  (payload = cue id); `BroadcastEvent(name, payload)` raises the same delegate from script
- `TimeScale` scales simulation time; `PrewarmSteps` starts the effect warm.

## Live MCP bridge (`127.0.0.1:47701`)

Run `py Scripts/WangaMcpBridge.py` in Unreal's Python console (or as an Editor Startup
Script). Socket accept, reads/writes, file writes and PNG map copies run on background
threads; the Slate post-tick callback drains prepared jobs on the game thread. Standalone
mode (`--port`, `--project-dir`, offline when `unreal` cannot be imported) is kept for tests.

- `push_effect` writes `Content/WangaVFX/Effects/<id>.wfx.json`, reloads matching
  `UWangaEffectComponent`s, and with `spawn: true` spawns `AWangaEffectActor` labelled
  `WangaEffect_<id>` when none exists. Assign materials afterwards. Reply: `written`,
  `effect_id`, `spawned`, `reloaded`.
- `push_material` writes `Plugins/WangaVFX/Shaders/Generated/WangaMat_<id>.<shader_ext>` and
  copies PNG maps into `Content/WangaVFX/Generated/Textures/<id>/`.
- `set_param` applies `name` to matching components (`effect_id` empty or `*` = all): number →
  `SetFloatParameter` (for `intensity`), `[r,g,b,a]` / `{r,g,b,a}` → `SetColorParameter` (for
  `tint`). Vec3 parameter values are rejected in ABI 3. Reply: `effect_id`, `name`,
  `value_type`, `updated`.
- `trigger_event` handles playback names (`play`, `pause`, `toggle`, `stop`, `restart`, `seek`,
  `prewarm`, `loop` / `set_loop`) and `tier` / `set_tier` (number 0..3), and forwards any
  other name to `BroadcastEvent(event, payload)`. Reply: `mode` (`playback` or `custom`),
  `updated`.

`push_effect` and `push_material` require ids made only of letters, digits, `_` and `-`.
Unsupported `shader_ext` values and requests over 8 MiB are rejected.
`UWangaEffectComponent::LoadEffect` creates the new runtime before replacing the old one, so
a rejected reload keeps the previous effect and path. Override the loopback endpoint with
`WANGA_BRIDGE_UNREAL_ADDR` or `WANGA_BRIDGE_UNREAL_PORT` (`_ADDR` wins).

## Notes and limits

- Rendering uses CPU-built ProceduralMesh sections each tick and the deterministic CPU solver
  (`wanga-runtime`), not the WGSL compute solver or Niagara. It suits artist-scale effects on
  an RTX 3060-class GPU, not million-particle simulations.
- Materials are not bundled as `.uasset` assets; the plugin only routes sections and supplies
  vertex data. Without a vertex-colour material, sections use the default engine material and
  will not show the effect colours.
- One runtime instance per component.
- Audio cues are surfaced as events only; hook them to your audio system in Blueprint.
- Material Lab custom WGSL is not compiled by Unreal.
