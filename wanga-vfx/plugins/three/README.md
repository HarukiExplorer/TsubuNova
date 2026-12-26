# @wanga-vfx/three

Web runtime and full three.js renderer for Wanga VFX effects. `wanga_runtime.wasm` is a
plain WebAssembly build of `crates/wanga-wasm` (ABI revision 3, no wasm-bindgen);
`index.js` wraps it and turns every enabled emitter into three.js draw layers.

```bash
# rebuild the wasm after changing the runtime
cargo build -p wanga-wasm --target wasm32-unknown-unknown --release
cp target/wasm32-unknown-unknown/release/wanga_wasm.wasm plugins/three/wanga_runtime.wasm
# run the Node test (no browser, GPU or three install needed)
node plugins/three/test/runtime.test.mjs
```

## Use in a three.js scene

```js
import * as THREE from 'three';
import { loadWangaRuntime, createThreeEffect } from '@wanga-vfx/three';

// Vite: `?url`, webpack: `new URL('./wanga_runtime.wasm', import.meta.url)`.
const wasm = await loadWangaRuntime(new URL('./wanga_runtime.wasm', import.meta.url));
const doc = await (await fetch('/effects/kinetic_burst_04.wfx.json')).json();

const fx = createThreeEffect(THREE, wasm, doc, {
  tier: 0, // 0 ultra, 1 standard, 2 mobile, 3 fallback
  maxParticles: 16384,
  maxTrailPoints: 65536,
  onEvent: (ev) => {
    if (ev.name === 'audio_cue') console.log('audio cue', ev.payload, 'at', ev.time);
  },
});
scene.add(fx.object3d);

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  fx.update(clock.getDelta(), { camera, viewportHeight: renderer.domElement.clientHeight });
  renderer.render(scene, camera);
});
```

`fx.object3d` (aliases `fx.group`, legacy `fx.points`) is a `THREE.Group` and must stay at
identity transform — particle and trail positions are already world-space after the
emitter hierarchy transforms. The camera passed to `update()` or `options.camera` is used
only to orient camera-facing ribbon/beam strips (and lights use the shader's built-in
camera position).

Use the runtime without three.js:

```js
import { loadWangaRuntime, WangaEffect } from '@wanga-vfx/three';
const wasm = await loadWangaRuntime('/wanga_runtime.wasm');
const fx = WangaEffect.create(wasm, jsonText);
fx.restart();
fx.setParameter('intensity', 2.0);   // float 0..4, clamped
fx.setColor('tint', 1, 0.5, 0.25, 1);
fx.advance(1 / 60);
const particles = fx.copyParticles();     // 16 f32 per particle
const trails = fx.copyTrailPoints();      // 16 f32 per centerline sample
const emitters = fx.emitters;             // render metadata incl. world_matrix
fx.setTier(3);                            // rebuilds sim with fallback budget
const events = fx.drainEvents();          // [{ name, payload, time }]
fx.destroy();
```

## Renderer support (per emitter `renderer.kind`)

| kind | how it is drawn | features |
|---|---|---|
| sprite (0) | Camera-facing quads (6 vertices per particle) with a custom shader ported from `shaders/sprite.wgsl` | All 13 procedural shapes, per-emitter softness/dispersion, velocity alignment + stretch, HDR colour, additive and alpha blending |
| ribbon (1) | Camera-facing triangle strips expanded each frame from runtime centerline samples | Tapered width, flowing streak filaments, spectral dispersion tint, additive/alpha |
| beam (2) | Camera-facing strips per strand from runtime centerline samples | Branched lightning (trunk + forks via `strandId`), white-hot core, chromatic fringe; branch depth 0 draws orbital arcs with tick marks |
| mesh (3) | Instanced procedural geometry per live particle (`THREE.InstancedBufferGeometry`) | 7 primitives (orb, crystal, block, ring, tentacle, monolith, torus), emitter orientation/relative scale, metallic + thin-film shading, additive/alpha |

All renderer layers are split by `renderer.blend` (`additive`: One/One premultiplied;
`alpha`: One/OneMinusSrcAlpha premultiplied) and use `CustomBlending` so alpha is not
multiplied twice. Transparent layers have `depthWrite: false` by default (`options.depthWrite`).
Emitter hierarchy transforms (`parent`, `origin`, `rotation_quat`, `scale`) are applied by
the runtime to particle positions/velocities/sizes and trail points; mesh instances use
`world_matrix` for orientation.

## Packed layouts

Particles: 16 `f32` (64 bytes):

| index | field |
|---|---|
| 0, 1, 2 | world position x, y, z (m) |
| 3 | size (world units; size curve + `size_scale` + hierarchy scale applied) |
| 4, 5, 6, 7 | HDR rgb + alpha |
| 8, 9, 10 | world velocity x, y, z |
| 11, 12 | normalized age 0..1, age in seconds |
| 13 | emitter index (matches `fx.emitters[index].index`) |
| 14 | sprite shape code 0..12 (`SPRITE_SHAPES`) |
| 15 | seed 0..1 |

Trail samples: 16 `f32` (64 bytes), world-space centerline with half-width in metres:

`[x, y, z, r, g, b, a, seed, age_norm, s, width, mode, emitter_index, strand_id, strand, branch_depth]`

Consecutive samples with the same `(emitter_index, strand_id)` form one strip; `mode` 0 is
ribbon, 1 is beam. `expandTrailStrips()`, `createMeshGeometry()` and
`composeMeshInstance()` are exported pure helpers used internally and by tests.

## Runtime API (ABI 3)

- Active parameters are only `intensity` (float, 0..4) and `tint` (colour). `setVec3` was
  removed from the runtime and wasm module.
- `fx.setTier(tier)` accepts 0 ultra, 1 standard, 2 mobile, 3 fallback and rebuilds the
  simulation at t = 0 with capacities clamped proportionally to the tier's `max_particles`
  budget; `fx.emitters` shows the clamped `capacity` values.
- `fx.emitters` returns `{ index, id, renderer_kind, sprite, mesh_kind, blend, alignment,
  trail_segments, branch_depth, parent_index, sim_space, capacity, softness, dispersion,
  stretch, size_scale, emissive, color, world_matrix, render_matrix, material }`.
- Events are capped at 256 undelivered events per instance (oldest dropped). `drainEvents()`
  drains all queued events in batches, so large queues are never truncated.

## Performance and limits

- Built and tested for RTX 3060-class hardware as the minimum target for full effects;
  mobile/fallback tiers should be used for integrated GPUs and phones.
- The wasm build uses the deterministic CPU solver (`wanga-sim-cpu`), not the WGSL compute
  solver; results match the desktop GPU solver within 1e-3 m. Simulation cost is O(capacity).
- Per-frame CPU work: reading particles/trails from wasm, expanding trail strips (O(samples)),
  and filling instanced mesh / sprite buffers. Buffers grow lazily up to `maxParticles` /
  `maxTrailPoints`; `copyParticles(maxParticles)` caps how many live particles are read, so
  a cap smaller than the total particle count truncates later emitters.
- Web limitations: custom Material Lab PBR maps / `material_wgsl`, custom PNG flipbook
  textures, soft-particle depth fade and the full desktop PBR material shader are not
  available in this plugin; meshes use the universal metallic/iridescent shader. Transparent
  layers are not depth-sorted per particle and `alpha` emitters share the same depth behaviour.
- `three` is an optional peer dependency; the runtime wrapper works without it. The test
  suite uses a lightweight fake three.js namespace because no GPU/browser is required.
