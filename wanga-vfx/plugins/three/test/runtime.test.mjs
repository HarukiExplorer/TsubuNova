// Node test for the Wanga VFX wasm runtime (ABI 3) and the three.js full renderer.
// Run: node plugins/three/test/runtime.test.mjs   (or: npm test inside plugins/three)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  loadWangaRuntime, WangaEffect, createThreeEffect, PLAYBACK_STATE, FLOATS_PER_PARTICLE,
  TRAIL_FLOATS_PER_POINT, WANGA_ABI_VERSION, SPRITE_SHAPES, MESH_KINDS, RENDERER_KINDS,
  SCALABILITY_TIERS, expandTrailStrips, createMeshGeometry, composeMeshInstance,
} from '../index.js';

const here = dirname(fileURLToPath(import.meta.url));
const wasmBytes = readFileSync(join(here, '..', 'wanga_runtime.wasm'));
const docText = readFileSync(join(here, '..', '..', '..', 'examples', 'kinetic_burst_04.wfx.json'), 'utf8');
const renderDocText = readFileSync(join(here, '..', '..', '..', 'examples', 'render_kinds.wfx.json'), 'utf8');

const wasm = await loadWangaRuntime(wasmBytes);
assert.equal(wasm.exports.wanga_wasm_abi_version(), WANGA_ABI_VERSION);
assert.equal(WANGA_ABI_VERSION, 3);
assert.equal(SPRITE_SHAPES.length, 13);
assert.equal(MESH_KINDS.length, 7);
assert.equal(RENDERER_KINDS.length, 4);
assert.deepEqual(SCALABILITY_TIERS, ['ultra', 'standard', 'mobile', 'fallback']);
assert.equal(typeof wasm.exports.wanga_wasm_set_vec3, 'undefined', 'ABI 3 removed set_vec3');

const tests = [];
function test(name, fn) {
  tests.push([name, fn]);
}

test('creates an effect from .wfx.json', () => {
  const fx = WangaEffect.create(wasm, docText);
  assert.equal(fx.duration, 4);
  assert.equal(fx.fps, 60);
  assert.equal(fx.state, PLAYBACK_STATE.STOPPED);
  assert.equal(fx.particleCount, 0);
  assert.equal(fx.time, 0);
  assert.equal(fx.tier, 0);
  fx.destroy();
  assert.equal(fx.particleCount, 0);
});

test('plays, packs particles and fires audio cue events', () => {
  const fx = WangaEffect.create(wasm, docText);
  fx.restart();
  assert.equal(fx.state, PLAYBACK_STATE.PLAYING);
  const dt = 1 / 60;
  for (let i = 0; i < 30; i++) fx.advance(dt);
  assert.ok(Math.abs(fx.time - 0.5) < 1e-4, `time ${fx.time}`);

  const count = fx.particleCount;
  assert.ok(count > 100, `particles ${count}`);
  const packed = fx.copyParticles();
  assert.equal(packed.length, count * FLOATS_PER_PARTICLE);
  for (let i = 0; i < count; i++) {
    const s = i * FLOATS_PER_PARTICLE;
    assert.ok(Number.isFinite(packed[s]) && Number.isFinite(packed[s + 1]) && Number.isFinite(packed[s + 2]));
    assert.ok(packed[s + 3] >= 0 && Number.isFinite(packed[s + 3]), 'size');
    assert.ok(packed[s + 4] >= 0 && Number.isFinite(packed[s + 7]));
    assert.ok(packed[s + 7] >= 0 && packed[s + 7] <= 1, 'alpha');
    assert.ok(packed[s + 11] >= 0 && packed[s + 11] <= 1, 'ageNorm');
    assert.ok(packed[s + 13] >= 0);
    assert.ok(packed[s + 14] >= 0 && packed[s + 14] <= 12 && Number.isInteger(packed[s + 14]), 'sprite');
    assert.ok(packed[s + 15] >= 0 && packed[s + 15] <= 1, 'seed');
  }
  // Truncation argument.
  assert.equal(fx.copyParticles(5).length, 5 * FLOATS_PER_PARTICLE);

  const events = fx.drainEvents();
  assert.equal(events[0].name, 'started');
  const cues = events.filter((e) => e.name === 'audio_cue').map((e) => e.payload);
  assert.deepEqual(cues, ['cue_charge', 'cue_impact', 'cue_tail']);
  assert.deepEqual(fx.drainEvents(), []);
  fx.destroy();
});

test('only intensity and tint parameters are active', () => {
  const fx = WangaEffect.create(wasm, docText);
  assert.equal(fx.setParameter('intensity', 2.5), true);
  assert.ok(Math.abs(fx.getParameter('intensity') - 2.5) < 1e-6);
  assert.equal(fx.setParameter('intensity', 99), true);
  assert.ok(Math.abs(fx.getParameter('intensity') - 4) < 1e-6, 'clamped to max 4');
  assert.equal(fx.setParameter('nope', 1), false);
  assert.equal(fx.setParameter('tint', 1), false, 'tint is a color, not f32');
  assert.ok(Number.isNaN(fx.getParameter('nope')));
  assert.equal('setVec3' in fx, false, 'no vec3 runtime parameters in ABI 3');
  fx.setParameter('intensity', 1);
  fx.restart();
  fx.advance(0.5);
  const base = fx.copyParticles();
  assert.equal(fx.setColor('tint', 1, 0.5, 0.25, 0.5), true);
  const tinted = fx.copyParticles();
  assert.equal(tinted.length, base.length);
  let checked = 0;
  for (let j = 0; j < base.length / FLOATS_PER_PARTICLE; j++) {
    const s = j * FLOATS_PER_PARTICLE;
    if (base[s + 7] > 0.05) {
      assert.ok(Math.abs(tinted[s + 4] - base[s + 4]) < 1e-4, 'tint red = 1');
      assert.ok(Math.abs(tinted[s + 5] - base[s + 5] * 0.5) < 1e-4, 'tint green = 0.5');
      assert.ok(Math.abs(tinted[s + 6] - base[s + 6] * 0.25) < 1e-4, 'tint blue = 0.25');
      assert.ok(Math.abs(tinted[s + 7] - base[s + 7] * 0.5) < 1e-4, 'tint alpha = 0.5');
      checked++;
    }
  }
  assert.ok(checked > 10, 'checked tinted particles');
  fx.destroy();
});

test('pause, toggle, seek and stop', () => {
  const fx = WangaEffect.create(wasm, docText);
  fx.restart();
  fx.advance(0.5);
  fx.pause();
  assert.equal(fx.state, PLAYBACK_STATE.PAUSED);
  const t = fx.time;
  fx.advance(1.0);
  assert.equal(fx.time, t);
  fx.toggle();
  assert.equal(fx.state, PLAYBACK_STATE.PLAYING);
  fx.seek(1.8);
  assert.ok(Math.abs(fx.time - 1.8) <= 1 / 60 + 1e-4, `seek time ${fx.time}`);
  fx.stop();
  assert.equal(fx.state, PLAYBACK_STATE.STOPPED);
  assert.equal(fx.time, 0);
  assert.equal(fx.particleCount, 0);
  fx.destroy();
});

test('non-looping finishes, looping wraps', () => {
  const fx = WangaEffect.create(wasm, docText);
  fx.setLoop(false);
  fx.restart();
  fx.drainEvents();
  fx.advance(5.0);
  assert.equal(fx.state, PLAYBACK_STATE.FINISHED);
  assert.ok(Math.abs(fx.time - 4) < 1e-4);
  assert.ok(fx.drainEvents().some((e) => e.name === 'finished'));

  fx.setLoop(true);
  fx.restart();
  fx.drainEvents();
  fx.advance(5.0);
  assert.equal(fx.state, PLAYBACK_STATE.PLAYING);
  assert.ok(Math.abs(fx.time - 1.0) < 1e-3, `loop time ${fx.time}`);
  const events = fx.drainEvents();
  assert.ok(events.some((e) => e.name === 'looped'));
  assert.ok(events.some((e) => e.name === 'audio_cue' && e.payload === 'cue_charge'));
  fx.destroy();
});

test('drainEvents returns every queued event even when JSON exceeds the 16 KiB buffer', () => {
  const doc = JSON.parse(docText);
  const longId = `cue_${'x'.repeat(56)}`;
  doc.audio_cues = [{ ...doc.audio_cues[0], id: longId, at_sec: 0.05 }];
  doc.loop = true;
  const fx = WangaEffect.create(wasm, doc);
  fx.restart();
  for (let i = 0; i < 140; i++) fx.advance(4.0);
  const pending = wasm.exports.wanga_wasm_event_count(fx.handle);
  assert.equal(pending, 256, 'runtime event queue is capped at 256');
  const events = fx.drainEvents();
  assert.equal(events.length, 256, 'all queued events returned across batches');
  assert.equal(wasm.exports.wanga_wasm_event_count(fx.handle), 0);
  assert.equal(events.filter((e) => e.name === 'audio_cue').length, 128);
  assert.equal(events.filter((e) => e.name === 'looped').length, 128);
  assert.ok(events.every((e) => e.name === 'audio_cue' || e.name === 'looped'));
  assert.ok(events.some((e) => e.name === 'audio_cue' && e.payload === longId));
  assert.deepEqual(fx.drainEvents(), []);
  fx.destroy();
});

test('invalid documents throw a readable error', () => {
  assert.throws(() => WangaEffect.create(wasm, '{ "not": "an effect" }'), /Wanga effect rejected/);
  assert.throws(() => WangaEffect.create({}, docText), /loadWangaRuntime/);
});

test('emitter metadata, trails and tier clamping (render_kinds fixture)', () => {
  const fx = WangaEffect.create(wasm, renderDocText);
  fx.restart();
  for (let i = 0; i < 24; i++) fx.advance(1 / 60);
  assert.equal(fx.emitterCount, 4);
  const emitters = fx.emitters;
  assert.equal(emitters.length, 4);
  assert.deepEqual(emitters.map((e) => e.renderer_kind), [0, 1, 2, 3]);
  assert.equal(emitters[3].mesh_kind, 0);
  assert.equal(emitters[2].branch_depth, 1);
  assert.equal(emitters[1].trail_segments, 8);
  assert.ok(emitters.every((e) => e.capacity > 0 && Array.isArray(e.world_matrix) && e.world_matrix.length === 16));
  assert.ok(emitters.every((e) => e.parent_index === -1 && e.id.length > 0));

  assert.ok(fx.trailPointCount > 0);
  const trails = fx.copyTrailPoints();
  assert.equal(trails.length % TRAIL_FLOATS_PER_POINT, 0);
  const count = trails.length / TRAIL_FLOATS_PER_POINT;
  assert.ok(count > 500, `trail points ${count}`);
  const modes = new Set();
  const strands = new Set();
  const emittersSeen = new Set();
  for (let i = 0; i < count; i++) {
    const o = i * TRAIL_FLOATS_PER_POINT;
    for (let k = 0; k < 3; k++) assert.ok(Number.isFinite(trails[o + k]));
    assert.ok(trails[o + 10] >= 0 && trails[o + 10] < 5, 'width');
    assert.ok(trails[o + 9] >= 0 && trails[o + 9] <= 1, 's');
    modes.add(trails[o + 11]);
    emittersSeen.add(trails[o + 12]);
    strands.add(`${trails[o + 12]}:${trails[o + 13]}`);
  }
  assert.deepEqual([...modes].sort(), [0, 1]);
  assert.deepEqual([...emittersSeen].sort(), [1, 2]);
  assert.ok(strands.size >= 64, `strands ${strands.size}`);
  assert.equal(fx.copyTrailPoints(10).length, 10 * TRAIL_FLOATS_PER_POINT);

  const ultraTotal = emitters.reduce((a, e) => a + e.capacity, 0);
  assert.equal(ultraTotal, 2048);
  assert.equal(fx.tier, 0);
  assert.equal(fx.setTier(42), false, 'invalid tier rejected');
  assert.equal(fx.setTier(3), true);
  assert.equal(fx.tier, 3);
  assert.equal(fx.time <= 1 / 60 + 1e-4, true, 'tier rebuild resets to t=0');
  const lowTotal = fx.emitters.reduce((a, e) => a + e.capacity, 0);
  assert.equal(lowTotal, 256, 'fallback tier clamps capacities');
  assert.equal(fx.setTier(1), true);
  assert.equal(fx.emitters.reduce((a, e) => a + e.capacity, 0), 1024);
  fx.destroy();
});

// ---------------------------------------------------------------------------
// Pure geometry helpers
// ---------------------------------------------------------------------------

test('expandTrailStrips builds camera-facing ribbons, beams and arcs per strand', () => {
  // Emitter 0: ribbon mode=0, two strands (strand ids 0 and 1), 3 points each.
  // Emitter 1: beam mode=1 branch>0 with fork strand; Emitter 2: beam arc branch=0.
  const pts = [];
  const push = (p, color, seed, s, width, mode, emitter, strandId, strand, branch) => {
    pts.push(...p, ...color, seed, s, s, width, mode, emitter, strandId, strand, branch);
  };
  for (let i = 0; i < 3; i++) push([i, 0, 0], [1, 0.5, 0.25, 1], 0.1, i / 2, 0.1, 0, 0, 0, 0, 0);
  for (let i = 0; i < 3; i++) push([0, i, 0], [0.2, 1, 0.3, 1], 0.2, i / 2, 0.05, 0, 0, 1, 1, 0);
  push([0, 0, 0], [1, 1, 1, 1], 0.3, 0, 0.04, 1, 1, 0, 0, 1);
  push([0, 0, 1], [1, 1, 1, 1], 0.3, 1, 0.04, 1, 1, 0, 0, 1);
  push([0, 0, 0], [0.5, 0.5, 1, 1], 0.4, 0, 0.03, 1, 2, 0, 0, 0);
  push([1, 0, 0], [0.5, 0.5, 1, 1], 0.4, 1, 0.03, 1, 2, 0, 0, 0);
  const trail = Float32Array.from(pts);
  const emitters = [
    { softness: 0.5, dispersion: 0, blend: 0 },
    { softness: 0.7, dispersion: 0.4, blend: 0 },
    { softness: 0.3, dispersion: 0.1, blend: 1 },
  ];
  const batch = expandTrailStrips(trail, {
    cameraPosition: [0, 0, 10], sizeScale: 2, emitters, maxPoints: 100,
  });
  assert.equal(batch.strips, 4);
  // 10 centerline samples across 4 strands; two vertices per sample.
  assert.equal(batch.vertexCount, 20);
  assert.equal(batch.indexCount, (2 + 2 + 1 + 1) * 6);
  assert.equal(batch.truncated, false);
  assert.equal(batch.positions.length, batch.vertexCount * 3);
  assert.ok(batch.indices instanceof Uint16Array);
  // First strand (along X at z=0, camera at +Z): side vector is along Y; width 0.1 * sizeScale 2 = 0.2.
  assert.ok(Math.abs(batch.positions[0] - 0) < 1e-6);
  assert.ok(Math.abs(Math.abs(batch.positions[1]) - 0.2) < 1e-5, `wing y ${batch.positions[1]}`);
  assert.ok(Math.abs(batch.positions[2]) < 1e-5);
  assert.deepEqual(Array.from(batch.uvs.slice(0, 4)), [0, -1, 0, 1]);
  assert.ok(Math.abs(batch.positions[3]) < 1e-6);
  // Second sample sits at x=1 with the same +/-0.2 wing offsets along Y.
  assert.ok(Math.abs((batch.positions[6] + batch.positions[9]) * 0.5 - 1) < 1e-6);
  assert.ok(Math.abs(Math.abs(batch.positions[7]) - 0.2) < 1e-5 && Math.abs(batch.positions[8]) < 1e-5);
  assert.ok(Math.abs(Math.abs(batch.positions[10]) - 0.2) < 1e-5 && Math.abs(batch.positions[11]) < 1e-5);
  // Second strand (along Y, width 0.05*2=0.1): side vector is along X.
  let yStrandWings = 0;
  for (let i = 0; i < batch.vertexCount; i++) {
    if (Math.abs(Math.abs(batch.positions[i * 3]) - 0.1) < 1e-5 && Math.abs(batch.positions[i * 3 + 2]) < 1e-5) yStrandWings++;
  }
  assert.ok(yStrandWings >= 4, 'second strand wings offset along X');
  // Params: [softness, dispersion, modeKind, strand].
  // Vertex layout: ribbon strand0 6 verts, strand1 6 verts, beam fork 4 verts, arc 4 verts.
  assert.equal(batch.params[0], 0.5);
  assert.equal(batch.params[2], 0);
  const close = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 1e-5);
  assert.ok(close(Array.from(batch.params.slice(12 * 4, 13 * 4)), [0.7, 0.4, 1, 0]));
  assert.ok(close(Array.from(batch.params.slice(18 * 4, 19 * 4)), [0.3, 0.1, 2, 0]));
  // Truncation keeps only whole strands: maxPoints 7 fits the two 3-sample ribbons,
  // then skips the 2-sample beam fork and arc because they would pass the budget.
  const cut = expandTrailStrips(trail, { cameraPosition: [0, 0, 10], emitters, maxPoints: 7 });
  assert.equal(cut.truncated, true);
  assert.equal(cut.strips, 2);
  assert.equal(cut.vertexCount, 12);
  assert.equal(cut.indexCount, 24);
});

test('expandTrailStrips handles empty, single-point and collinear-camera strands', () => {
  const empty = expandTrailStrips(new Float32Array(0));
  assert.equal(empty.vertexCount, 0);
  assert.equal(empty.indexCount, 0);
  assert.equal(empty.strips, 0);
  const one = new Float32Array(16);
  one[12] = 0; one[15] = 0;
  assert.equal(expandTrailStrips(one).strips, 0);
  // Two points along the camera axis: tangent parallel to toCam => fallback side vector.
  const pts = [];
  for (const z of [0, 1]) pts.push(0, 0, z, 1, 1, 1, 1, 0.5, 0, 0.5, 0.1, 0, 0, 0, 0, 0);
  const axis = expandTrailStrips(Float32Array.from(pts), { cameraPosition: [0, 0, 0] });
  assert.equal(axis.strips, 1);
  assert.ok(axis.positions.every((v) => Number.isFinite(v)));
  assert.ok(Math.abs(axis.positions[1]) > 0.01 || Math.abs(axis.positions[0]) > 0.01, 'fallback side vector gives width');
});

test('createMeshGeometry produces valid geometry for all 7 mesh kinds', () => {
  assert.equal(MESH_KINDS.length, 7);
  const signatures = new Set();
  for (let kind = 0; kind < 7; kind++) {
    const geo = createMeshGeometry(kind);
    assert.ok(geo.positions instanceof Float32Array && geo.positions.length >= 36, `kind ${kind} positions`);
    assert.equal(geo.normals.length, geo.positions.length, `kind ${kind} normals`);
    assert.ok(geo.normals.every((v) => Number.isFinite(v)), `kind ${kind} finite normals`);
    assert.ok(geo.positions.every((v) => Number.isFinite(v)), `kind ${kind} finite positions`);
    assert.equal(geo.indices.length % 3, 0);
    assert.equal(geo.triangleCount, geo.indices.length / 3);
    assert.ok(geo.triangleCount >= 12, `kind ${kind} triangles ${geo.triangleCount}`);
    for (const idx of geo.indices) assert.ok(idx >= 0 && idx < geo.vertexCount);
    // Normals must be unit length (zero is allowed only for degenerate pole vertices).
    let unit = 0;
    for (let i = 0; i < geo.normals.length; i += 3) {
      const l = Math.hypot(geo.normals[i], geo.normals[i + 1], geo.normals[i + 2]);
      assert.ok(Math.abs(l - 1) < 1e-3 || l === 0, `kind ${kind} normal length ${l}`);
      if (Math.abs(l - 1) < 1e-3) unit++;
    }
    assert.ok(unit > geo.vertexCount * 0.5, `kind ${kind} mostly unit normals`);
    signatures.add(`${geo.vertexCount}:${geo.triangleCount}`);
  }
  assert.ok(signatures.size >= 5, 'mesh kinds are distinct primitives');
  assert.equal(createMeshGeometry(99).vertexCount, createMeshGeometry(0).vertexCount, 'unknown kind falls back to orb');
});

test('composeMeshInstance applies orientation, relative scale and translation', () => {
  // 90 degrees around Y (column-major) with scale (2, 2, 2).
  const world = [0, 0, -2, 0, 0, 2, 0, 0, 2, 0, 0, 0, 5, 1, -2, 1];
  const out = composeMeshInstance(world, [1, 2, 3], 0.5);
  assert.equal(out.length, 16);
  assert.deepEqual(Array.from(out.slice(0, 4)), [0, 0, -0.5, 0]);
  assert.deepEqual(Array.from(out.slice(4, 8)), [0, 0.5, 0, 0]);
  assert.deepEqual(Array.from(out.slice(8, 12)), [0.5, 0, 0, 0]);
  assert.deepEqual(Array.from(out.slice(12, 16)), [1, 2, 3, 1]);
  // Non-uniform scale preserves axis ratios relative to the largest column.
  const nonUniform = composeMeshInstance([2, 0, 0, 0, 0, 4, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], [0, 0, 0], 1);
  assert.deepEqual(Array.from(nonUniform.slice(0, 3)), [0.5, 0, 0]);
  assert.deepEqual(Array.from(nonUniform.slice(4, 7)), [0, 1, 0]);
  assert.deepEqual(Array.from(nonUniform.slice(8, 11)), [0, 0, 0.25]);
  // Invalid matrix falls back to identity orientation.
  const fallback = composeMeshInstance([], [0, 0, 0], 2);
  assert.deepEqual(Array.from(fallback.slice(0, 3)), [2, 0, 0]);
  assert.deepEqual(Array.from(fallback.slice(12, 16)), [0, 0, 0, 1]);
});

// ---------------------------------------------------------------------------
// Fake three.js (no GPU / no three package required)
// ---------------------------------------------------------------------------

class FakeBufferAttribute {
  constructor(array, itemSize) { this.array = array; this.itemSize = itemSize; this.needsUpdate = false; }
}
class FakeBufferGeometry {
  constructor() { this.attributes = {}; this.index = null; this.drawRange = { start: 0, count: Infinity }; this.disposed = false; }
  setAttribute(name, attr) { this.attributes[name] = attr; }
  setIndex(attr) { this.index = attr; }
  setDrawRange(start, count) { this.drawRange = { start, count }; }
  dispose() { this.disposed = true; }
}
class FakeInstancedBufferGeometry extends FakeBufferGeometry {
  constructor() { super(); this.instanceCount = 0; }
}
class FakeShaderMaterial {
  constructor(opts) { Object.assign(this, opts); this.disposed = false; }
  dispose() { this.disposed = true; }
}
class FakeMesh {
  constructor(geometry, material) {
    this.geometry = geometry; this.material = material; this.children = [];
    this.visible = true; this.frustumCulled = true; this.matrixAutoUpdate = true; this.count = 0;
  }
}
class FakeGroup {
  constructor() { this.children = []; this.visible = true; this.frustumCulled = true; this.matrixAutoUpdate = true; }
  add(obj) { this.children.push(obj); }
}
const FakeTHREE = {
  AdditiveBlending: 2,
  CustomBlending: 5,
  AddEquation: 100,
  OneFactor: 201,
  OneMinusSrcAlphaFactor: 205,
  DoubleSide: 2,
  BufferAttribute: FakeBufferAttribute,
  InstancedBufferAttribute: FakeBufferAttribute,
  BufferGeometry: FakeBufferGeometry,
  InstancedBufferGeometry: FakeInstancedBufferGeometry,
  ShaderMaterial: FakeShaderMaterial,
  Mesh: FakeMesh,
  Group: FakeGroup,
};

test('three.js full renderer draws sprites, ribbons, beams and meshes (render_kinds)', () => {
  const fx = createThreeEffect(FakeTHREE, wasm, renderDocText, {
    maxParticles: 4096,
    maxTrailPoints: 4096,
    autoPlay: true,
    cameraPosition: [0, 0, 10],
  });
  assert.ok(fx.object3d instanceof FakeGroup);
  assert.equal(fx.object3d, fx.group);
  assert.equal(fx.object3d.frustumCulled, false);
  assert.equal(fx.spriteLayers.length, 2);
  assert.equal(fx.trailLayers.length, 2);
  assert.ok(fx.meshLayers.size === 0, 'mesh layers are created lazily');
  assert.ok(fx.spriteLayers[0].material.fragmentShader.includes('vSprite'), 'sprite shader uses shape code');
  assert.ok(fx.spriteLayers[0].material.vertexShader.includes('aVelocity'), 'sprite shader supports velocity stretch');
  assert.ok(fx.trailLayers[0].material.fragmentShader.includes('spectralRainbow'), 'trail shader ports beam dispersion');
  assert.ok(fx.trailLayers[0].material.fragmentShader.includes('uniform float uTime'));
  // Additive layers use One/One premultiplied blending; alpha layers use One/OneMinusSrcAlpha.
  for (const layer of [...fx.spriteLayers, ...fx.trailLayers]) {
    assert.equal(layer.material.blending, FakeTHREE.CustomBlending);
    assert.equal(layer.material.blendSrc, FakeTHREE.OneFactor);
    assert.equal(layer.material.blendDst, layer.blend === 1 ? FakeTHREE.OneMinusSrcAlphaFactor : FakeTHREE.OneFactor);
  }

  const dt = 1 / 60;
  for (let i = 0; i < 30; i++) {
    fx.update(dt, { camera: { position: [0, 2, 12] }, viewportHeight: 720 });
  }
  // Sprite layer has 64 particles * 6 vertices.
  const sprite = fx.spriteLayers[0];
  assert.ok(sprite.drawn > 0, 'sprites drawn');
  assert.equal(sprite.geometry.drawRange.count, sprite.drawn * 6);
  const pos = sprite.geometry.attributes.position;
  const col = sprite.geometry.attributes.aColor;
  const spriteAttr = sprite.geometry.attributes.aSprite;
  const seedAttr = sprite.geometry.attributes.aSeed;
  const ageAttr = sprite.geometry.attributes.aAge;
  assert.ok(pos.needsUpdate && col.needsUpdate && spriteAttr.needsUpdate && seedAttr.needsUpdate && ageAttr.needsUpdate);
  for (let i = 0; i < sprite.drawn; i++) {
    const base = i * 6;
    assert.ok(Number.isFinite(pos.array[base * 3]) && Number.isFinite(pos.array[base * 3 + 1]));
    assert.ok(spriteAttr.array[base] >= 0 && spriteAttr.array[base] <= 12 && Number.isInteger(spriteAttr.array[base]));
    assert.ok(seedAttr.array[base] >= 0 && seedAttr.array[base] <= 1);
    assert.ok(ageAttr.array[base] >= 0 && ageAttr.array[base] <= 1);
    assert.ok(col.array[base * 4 + 3] >= 0 && col.array[base * 4 + 3] <= 1);
  }
  // Trail layer: non-empty index draw range, positions finite, two kinds (ribbon + beam).
  const trail = fx.trailLayers[0];
  assert.ok(trail.drawn > 0, 'trail indices drawn');
  assert.equal(trail.geometry.drawRange.count, trail.drawn);
  assert.ok(trail.geometry.index && trail.geometry.index.needsUpdate);
  const tPos = trail.geometry.attributes.position.array;
  const tParams = trail.geometry.attributes.aParams.array;
  const kinds = new Set();
  for (let i = 0; i < trail.drawn; i++) {
    const vi = trail.geometry.index.array[i];
    assert.ok(Number.isFinite(tPos[vi * 3]) && Number.isFinite(tPos[vi * 3 + 1]) && Number.isFinite(tPos[vi * 3 + 2]));
    kinds.add(tParams[vi * 4 + 2]);
  }
  assert.deepEqual([...kinds].sort(), [0, 1], 'ribbon and branched beam strips are in the trail batch');
  assert.ok(trail.material.uniforms.uTime.value > 0.4);
  // Mesh layer for orb kind 0 added lazily and instanced with 64 particles.
  assert.equal(fx.meshLayers.size, 1, 'one mesh kind/blend layer');
  const meshLayer = fx.meshLayers.get('0:0');
  assert.ok(meshLayer && meshLayer.mesh instanceof FakeMesh);
  assert.ok(meshLayer.geometry instanceof FakeInstancedBufferGeometry);
  assert.equal(meshLayer.geometry.instanceCount, 64);
  assert.equal(meshLayer.mesh.count, 64);
  assert.deepEqual(Object.keys(meshLayer.geometry.attributes).sort(), ['aColor', 'aInst0', 'aInst1', 'aInst2', 'aInst3', 'aParams', 'normal', 'position']);
  assert.equal(meshLayer.geometry.attributes.aInst0.array.length, meshLayer.geometry.attributes.aInst0.itemSize * meshLayer.capacityUsed);
  const inst = meshLayer.geometry.attributes.aInst3.array;
  assert.ok(Number.isFinite(inst[0]) && Number.isFinite(inst[1]) && Number.isFinite(inst[2]));
  assert.equal(inst[3], 1);
  assert.ok(meshLayer.geometry.attributes.aInst0.needsUpdate);
  assert.ok(fx.object3d.children.includes(meshLayer.mesh));
  fx.dispose();
  assert.ok(sprite.geometry.disposed && sprite.material.disposed);
  assert.ok(trail.geometry.disposed && trail.material.disposed);
  assert.ok(meshLayer.geometry.disposed && meshLayer.material.disposed);
  assert.equal(fx.effect.particleCount, 0);
  fx.dispose(); // idempotent
});

test('three.js renderer handles empty and pre-play states and splits alpha emitters', () => {
  const doc = JSON.parse(renderDocText);
  const spr = doc.nodes.find((n) => n.id === 'sprite_emitter');
  spr.renderer.blend = 'alpha';
  const fx = createThreeEffect(FakeTHREE, wasm, doc, { autoPlay: false, maxParticles: 512 });
  assert.equal(fx.spriteLayers[0].drawn ?? 0, 0);
  assert.equal(fx.spriteLayers[0].mesh.visible, false);
  assert.equal(fx.spriteLayers[1].mesh.visible, false);
  assert.equal(fx.trailLayers[0].mesh.visible, false);
  fx.sync();
  fx.effect.restart();
  for (let i = 0; i < 24; i++) fx.update(1 / 60, { camera: { position: [0, 0, 8] } });
  assert.ok(fx.spriteLayers[1].drawn > 0, 'alpha sprite layer receives alpha emitter');
  assert.equal(fx.spriteLayers[1].material.blendDst, FakeTHREE.OneMinusSrcAlphaFactor);
  assert.equal(fx.spriteLayers[0].drawn ?? 0, 0, 'additive sprite layer empty');
  // Ribbon/beam + mesh emitters remain additive.
  assert.ok(fx.trailLayers[0].drawn > 0);
  assert.ok(fx.meshLayers.get('0:0')?.drawn > 0);
  // Tier switch through the effect invalidates metadata and clamps capacities.
  assert.equal(fx.effect.setTier(3), true);
  fx.sync();
  assert.equal(fx.effect.emitters.reduce((a, e) => a + e.capacity, 0), 256);
  fx.dispose();
});

test('three.js helper forwards events and survives destroy()', () => {
  let cues = 0;
  const handle = createThreeEffect(FakeTHREE, wasm, docText, {
    maxParticles: 2048,
    onEvent: (ev) => { if (ev.name === 'audio_cue') cues++; },
  });
  assert.equal(handle.object3d.children.length, 4, 'two sprite + two trail layers');
  for (let i = 0; i < 60; i++) handle.update(1 / 60, { camera: { fov: 50 }, viewportHeight: 720 });
  assert.equal(cues, 3, 'audio cues forwarded');
  assert.ok((handle.spriteLayers[0].drawn ?? 0) + (handle.spriteLayers[1].drawn ?? 0) > 100);
  assert.equal(handle.trailLayers[0].mesh.visible, false, 'sprite-only doc has no trails');
  assert.equal(handle.events.length >= 0, true);
  handle.effect.destroy();
  handle.sync();
  assert.equal(handle.spriteLayers[0].mesh.visible, false);
  handle.dispose();
});

test('sprite shape codes propagate per emitter through wasm and three.js', () => {
  const doc = JSON.parse(docText);
  const expected = new Map();
  let next = 0;
  for (const node of doc.nodes) {
    if (node.kind !== 'emitter' || node.enabled === false) continue;
    node.renderer.sprite = SPRITE_SHAPES[next % SPRITE_SHAPES.length];
    expected.set(next, next % SPRITE_SHAPES.length);
    next++;
  }
  assert.ok(expected.size >= 6, 'example doc has several enabled emitters');
  const fx = WangaEffect.create(wasm, doc);
  fx.restart();
  for (let i = 0; i < 40; i++) fx.advance(1 / 60);
  const packed = fx.copyParticles();
  const seen = new Set();
  for (let i = 0; i < packed.length / FLOATS_PER_PARTICLE; i++) {
    const s = i * FLOATS_PER_PARTICLE;
    const code = packed[s + 14];
    assert.equal(code, expected.get(packed[s + 13]), 'sprite code matches emitter');
    seen.add(code);
  }
  assert.ok(seen.size >= 5, `expected several sprite shapes, got ${[...seen]}`);
  fx.destroy();

  const handle = createThreeEffect(FakeTHREE, wasm, doc, { maxParticles: 4096 });
  for (let i = 0; i < 40; i++) handle.update(1 / 60);
  const layer = handle.spriteLayers[0];
  assert.ok(layer.drawn > 0);
  const attr = layer.geometry.attributes.aSprite;
  const seenAttr = new Set();
  for (let i = 0; i < layer.drawn; i++) {
    const code = attr.array[i * 6];
    assert.ok(code >= 0 && code <= 12 && Number.isInteger(code));
    seenAttr.add(code);
  }
  assert.ok(seenAttr.size >= 5, 'three.js sprite attribute carries shape codes');
  handle.dispose();
});

let failed = 0;
for (const [name, fn] of tests) {
  try {
    await fn();
    console.log(`ok   ${name}`);
  } catch (err) {
    failed++;
    console.error(`FAIL ${name}\n     ${err.stack || err}`);
  }
}
console.log(`\n${tests.length - failed}/${tests.length} passed (wasm ${wasmBytes.length} bytes)`);
process.exit(failed === 0 ? 0 : 1);
