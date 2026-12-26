// @wanga-vfx/three — JavaScript wrapper over the plain wasm C ABI (revision 3) of the
// Wanga VFX runtime plus a full three.js renderer: camera-facing procedural sprites,
// camera-facing ribbon/beam strips expanded from runtime centerline samples, and
// instanced procedural meshes. No wasm-bindgen, no extra runtime dependencies.
//
// Packed particle layout (16 f32 / 64 bytes):
//   [0..3) xyz  [3] size  [4..8) rgba (HDR rgb)  [8..11) velocity xyz
//   [11] ageNorm  [12] ageSec  [13] emitterIndex  [14] sprite shape code (0..12)
//   [15] per-particle seed [0,1]
// Trail point layout (16 f32 / 64 bytes):
//   [0..3) xyz  [3..7) rgba (HDR)  [7] seed  [8] ageNorm  [9] s  [10] width
//   [11] mode (0 ribbon, 1 beam)  [12] emitterIndex  [13] strandId  [14] strand
//   [15] branchDepth

const FLOATS_PER_PARTICLE = 16;
const TRAIL_FLOATS_PER_POINT = 16;
const EVENTS_CAPACITY = 16 * 1024;
const RENDER_INFO_CAPACITY = 96 * 1024;
const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export const WANGA_ABI_VERSION = 3;
export const FLOATS_PER_TRAIL_POINT = TRAIL_FLOATS_PER_POINT;
export const SPRITE_SHAPES = Object.freeze([
  'glow', 'spark', 'star', 'shard', 'petal', 'smoke', 'ring', 'rune', 'bolt', 'orb', 'prism', 'caustic', 'contour',
]);
export const MESH_KINDS = Object.freeze(['orb', 'crystal', 'block', 'ring', 'tentacle', 'monolith', 'torus']);
export const RENDERER_KINDS = Object.freeze(['sprite', 'ribbon', 'beam', 'mesh']);
export const BLEND_MODES = Object.freeze(['additive', 'alpha']);
export const PLAYBACK_STATE = Object.freeze({ STOPPED: 0, PLAYING: 1, PAUSED: 2, FINISHED: 3 });
export const SCALABILITY_TIERS = Object.freeze(['ultra', 'standard', 'mobile', 'fallback']);

/**
 * Load and instantiate the wasm module.
 * @param {string|URL|Response|ArrayBuffer|ArrayBufferView} source
 * @param {WebAssembly.Imports} [imports]
 */
export async function loadWangaRuntime(source, imports = {}) {
  let bytes;
  if (source instanceof ArrayBuffer) {
    bytes = source;
  } else if (ArrayBuffer.isView(source)) {
    bytes = source.buffer.slice(source.byteOffset, source.byteOffset + source.byteLength);
  } else if (typeof Response !== 'undefined' && source instanceof Response) {
    bytes = await source.arrayBuffer();
  } else if (typeof source === 'string' || (typeof URL !== 'undefined' && source instanceof URL)) {
    const response = await fetch(source);
    if (!response.ok) throw new Error(`Wanga runtime fetch failed: HTTP ${response.status}`);
    bytes = await response.arrayBuffer();
  } else {
    throw new TypeError('loadWangaRuntime: expected URL, Response, ArrayBuffer or typed array');
  }
  const { instance } = await WebAssembly.instantiate(bytes, imports);
  return new WangaWasm(instance);
}

class WangaWasm {
  constructor(instance) {
    this.instance = instance;
    this.exports = instance.exports;
    this.memory = this.exports.memory;
    if (this.exports.wanga_wasm_abi_version() !== WANGA_ABI_VERSION) {
      throw new Error(`Wanga runtime ABI mismatch (expected revision ${WANGA_ABI_VERSION})`);
    }
  }

  readString(ptr, len) {
    return textDecoder.decode(new Uint8Array(this.memory.buffer, ptr, len));
  }

  writeBytes(bytes) {
    const ptr = this.exports.wanga_wasm_scratch(bytes.length);
    new Uint8Array(this.memory.buffer, ptr, bytes.length).set(bytes);
    return ptr;
  }

  lastError() {
    const ptr = this.exports.wanga_wasm_scratch(1024);
    const len = this.exports.wanga_wasm_last_error(ptr, 1024);
    return len > 0 ? this.readString(ptr, len) : '';
  }
}

/** One playing effect instance. Call `destroy()` when you are done with it. */
export class WangaEffect {
  constructor(wasm, handle) {
    this.wasm = wasm;
    this.handle = handle;
    this._emitters = null;
  }

  /**
   * Create an effect from a `.wfx.json` string (or a plain parsed object).
   * @param {WangaWasm} wasm result of `loadWangaRuntime`
   * @param {string|object} json
   */
  static create(wasm, json) {
    if (!(wasm instanceof WangaWasm)) throw new TypeError('WangaEffect.create: pass the result of loadWangaRuntime()');
    const bytes = textEncoder.encode(typeof json === 'string' ? json : JSON.stringify(json));
    const ptr = wasm.writeBytes(bytes);
    const handle = wasm.exports.wanga_wasm_create(ptr, bytes.length);
    if (!handle) throw new Error(`Wanga effect rejected: ${wasm.lastError() || 'invalid document'}`);
    return new WangaEffect(wasm, handle);
  }

  get time() { return this.wasm.exports.wanga_wasm_time(this.handle); }
  get duration() { return this.wasm.exports.wanga_wasm_duration(this.handle); }
  get fps() { return this.wasm.exports.wanga_wasm_fps(this.handle); }
  get state() { return this.wasm.exports.wanga_wasm_state(this.handle); }
  get playing() { return this.state === PLAYBACK_STATE.PLAYING; }
  get particleCount() { return this.handle ? this.wasm.exports.wanga_wasm_particle_count(this.handle) : 0; }
  get trailPointCount() { return this.handle ? this.wasm.exports.wanga_wasm_trail_point_count(this.handle) : 0; }
  get emitterCount() { return this.handle ? this.wasm.exports.wanga_wasm_emitter_count(this.handle) : 0; }

  /** Current scalability tier: 0 ultra, 1 standard, 2 mobile, 3 fallback. */
  get tier() { return this.handle ? this.wasm.exports.wanga_wasm_tier(this.handle) : 0; }

  /**
   * Select a scalability tier and rebuild the simulation at t = 0 with the tier's
   * `max_particles` budget (`scaled_capacities` in wanga-format). Returns true on success.
   */
  setTier(tier) {
    if (!this.handle) return false;
    const ok = this.wasm.exports.wanga_wasm_set_tier(this.handle, tier) === 1;
    if (ok) this._emitters = null;
    return ok;
  }

  play() { this.wasm.exports.wanga_wasm_play(this.handle); return this; }
  pause() { this.wasm.exports.wanga_wasm_pause(this.handle); return this; }
  toggle() { this.wasm.exports.wanga_wasm_toggle(this.handle); return this; }
  stop() { this.wasm.exports.wanga_wasm_stop(this.handle); return this; }
  restart() { this.wasm.exports.wanga_wasm_restart(this.handle); return this; }
  advance(dtSeconds) { this.wasm.exports.wanga_wasm_advance(this.handle, dtSeconds); return this; }
  seek(timeSeconds) { this.wasm.exports.wanga_wasm_seek(this.handle, timeSeconds); return this; }
  setLoop(looping) { this.wasm.exports.wanga_wasm_set_loop(this.handle, looping ? 1 : 0); return this; }

  /** Write the UTF-8 parameter name into scratch; returns `[ptr, byteLength]`. */
  _writeName(name) {
    const bytes = textEncoder.encode(name);
    const ptr = this.wasm.writeBytes(bytes);
    return [ptr, bytes.length];
  }

  /** Set a float parameter (`intensity` only). Returns true when the parameter exists. */
  setParameter(name, value) {
    const [ptr, len] = this._writeName(name);
    return this.wasm.exports.wanga_wasm_set_f32(this.handle, ptr, len, value) === 1;
  }

  /** Set a color parameter (`tint` only). Returns true when the parameter exists. */
  setColor(name, r, g, b, a = 1) {
    const [ptr, len] = this._writeName(name);
    return this.wasm.exports.wanga_wasm_set_color(this.handle, ptr, len, r, g, b, a) === 1;
  }

  /** Read a float parameter (NaN when missing). */
  getParameter(name) {
    const bytes = textEncoder.encode(name);
    // One scratch allocation holds both the name (front) and the f32 output (tail).
    const base = this.wasm.exports.wanga_wasm_scratch(65536);
    new Uint8Array(this.wasm.memory.buffer, base, bytes.length).set(bytes);
    const out = base + 65536 - 4;
    const ok = this.wasm.exports.wanga_wasm_get_f32(this.handle, base, bytes.length, out);
    if (ok !== 1) return NaN;
    return new Float32Array(this.wasm.memory.buffer, out, 1)[0];
  }

  /**
   * Emitter render metadata, indexed like `particle.emitterIndex`:
   * `{ index, id, renderer_kind, sprite, mesh_kind, blend, alignment, trail_segments,
   *    branch_depth, parent_index, sim_space, capacity, softness, dispersion, stretch,
   *    size_scale, emissive, color, world_matrix, render_matrix, material }`.
   * Cached until `setTier()` succeeds.
   */
  get emitters() {
    if (!this.handle) return [];
    if (this._emitters) return this._emitters;
    let cap = RENDER_INFO_CAPACITY;
    let written = 0;
    let ptr = 0;
    for (let attempt = 0; attempt < 3; attempt++) {
      ptr = this.wasm.exports.wanga_wasm_scratch(cap);
      written = this.wasm.exports.wanga_wasm_render_info_json(this.handle, ptr, cap);
      if (written < cap) break;
      cap *= 2;
    }
    if (written === 0 || written >= cap) return [];
    const json = textDecoder.decode(new Uint8Array(this.wasm.memory.buffer, ptr, written));
    const parsed = JSON.parse(json);
    this._emitters = Array.isArray(parsed.emitters) ? parsed.emitters : [];
    return this._emitters;
  }

  /**
   * Copy live particles (`16` floats each) into a fresh Float32Array.
   * @param {number} [maxCount]
   */
  copyParticles(maxCount = Infinity) {
    if (!this.handle) return new Float32Array(0);
    const count = Math.min(this.particleCount, Math.max(0, Math.floor(maxCount)));
    if (count <= 0) return new Float32Array(0);
    const floats = count * FLOATS_PER_PARTICLE;
    const bytePtr = this.wasm.exports.wanga_wasm_scratch(floats * 4);
    const written = this.wasm.exports.wanga_wasm_copy_particles(this.handle, bytePtr, count);
    const view = new Float32Array(this.wasm.memory.buffer, bytePtr, written * FLOATS_PER_PARTICLE);
    return view.slice();
  }

  /**
   * Copy ribbon/beam centerline samples (`16` floats each, world space) into a fresh
   * Float32Array. Layout: `[x,y,z, r,g,b,a, seed, ageNorm, s, width, mode, emitterIndex,
   * strandId, strand, branchDepth]`.
   * @param {number} [maxPoints]
   */
  copyTrailPoints(maxPoints = Infinity) {
    if (!this.handle) return new Float32Array(0);
    const count = Math.min(this.trailPointCount, Math.max(0, Math.floor(maxPoints)));
    if (count <= 0) return new Float32Array(0);
    const floats = count * TRAIL_FLOATS_PER_POINT;
    const bytePtr = this.wasm.exports.wanga_wasm_scratch(floats * 4);
    const written = this.wasm.exports.wanga_wasm_copy_trail_points(this.handle, bytePtr, count);
    const view = new Float32Array(this.wasm.memory.buffer, bytePtr, written * TRAIL_FLOATS_PER_POINT);
    return view.slice();
  }

  /**
   * Drain runtime events: `[{ name, payload, time }]` (`started`, `looped`, `finished`,
   * `audio_cue`). Loops over batches so queued events are never lost to buffer limits.
   */
  drainEvents() {
    if (!this.handle) return [];
    const all = [];
    while (this.wasm.exports.wanga_wasm_event_count(this.handle) > 0) {
      const ptr = this.wasm.exports.wanga_wasm_scratch(EVENTS_CAPACITY);
      const written = this.wasm.exports.wanga_wasm_drain_events_json(this.handle, ptr, EVENTS_CAPACITY);
      if (written < 2) throw new Error('Wanga runtime event drain failed');
      const json = textDecoder.decode(new Uint8Array(this.wasm.memory.buffer, ptr, written));
      const batch = JSON.parse(json);
      if (!Array.isArray(batch) || batch.length === 0) {
        throw new Error('Wanga runtime event drain made no progress');
      }
      all.push(...batch);
    }
    return all;
  }

  destroy() {
    if (this.handle) {
      this.wasm.exports.wanga_wasm_destroy(this.handle);
      this.handle = 0;
      this._emitters = null;
    }
  }
}

// ---------------------------------------------------------------------------
// Pure geometry helpers (exported for unit tests and advanced users)
// ---------------------------------------------------------------------------

function vecSub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function vecCross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function vecDot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function vecLen(a) { return Math.sqrt(vecDot(a, a)); }
function vecNorm(a) {
  const l = vecLen(a);
  return l > 1e-8 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 0];
}

/**
 * Expand flat trail samples (16 f32 each) into camera-facing triangle strips.
 * Each `(emitterIndex, strandId)` becomes one strip; `width` is the half-width in metres.
 * Samples for a strand are sorted by `s`.
 *
 * @param {Float32Array} trail flat trail samples from `WangaEffect.copyTrailPoints()`
 * @param {object} [options]
 * @param {number[]|Float32Array} [options.cameraPosition=[0,0,5]] world-space camera position
 * @param {number} [options.sizeScale=1] extra width multiplier
 * @param {Array|Function} [options.emitters=null] emitter render info list or lookup for
 *   per-emitter softness/dispersion; defaults to softness 0.5 and dispersion 0
 * @param {number} [options.maxPoints=Infinity] maximum centerline samples kept
 * @returns {{positions:Float32Array, colors:Float32Array, uvs:Float32Array, params:Float32Array,
 *   seeds:Float32Array, indices:Uint16Array|Uint32Array, vertexCount:number, indexCount:number,
 *   strips:number, truncated:boolean}}
 */
export function expandTrailStrips(trail, options = {}) {
  const {
    cameraPosition = [0, 0, 5],
    sizeScale = 1,
    emitters = null,
    maxPoints = Infinity,
  } = options;
  const cam = [cameraPosition[0], cameraPosition[1], cameraPosition[2]];
  const total = Math.floor((trail ? trail.length : 0) / TRAIL_FLOATS_PER_POINT);
  const maxSamples = Math.max(0, Math.min(total, Number.isFinite(maxPoints) ? Math.floor(maxPoints) : total));

  const groups = new Map();
  let keptPoints = 0;
  let truncated = total > maxSamples;
  for (let i = 0; i < total; i++) {
    const o = i * TRAIL_FLOATS_PER_POINT;
    const key = `${trail[o + 12] | 0}:${trail[o + 13] | 0}`;
    let list = groups.get(key);
    if (!list) { list = []; groups.set(key, list); }
    list.push(o);
    keptPoints++;
  }

  // Worst case: every sample gets two vertices and every consecutive pair one quad.
  const maxVerts = keptPoints * 2;
  const maxIndices = Math.max(0, (keptPoints - 1) * 6) + groups.size * 6;
  const positions = new Float32Array(maxVerts * 3);
  const colors = new Float32Array(maxVerts * 4);
  const uvs = new Float32Array(maxVerts * 2);
  const params = new Float32Array(maxVerts * 4);
  const seeds = new Float32Array(maxVerts);
  const indices = maxVerts > 65535 ? new Uint32Array(maxIndices) : new Uint16Array(maxIndices);

  let vertexCount = 0;
  let indexCount = 0;
  let strips = 0;
  let samples = 0;

  const infoFor = (emitterIndex) => {
    if (typeof emitters === 'function') return emitters(emitterIndex) || null;
    if (Array.isArray(emitters)) return emitters[emitterIndex] || null;
    return null;
  };

  for (const list of groups.values()) {
    if (list.length < 2) continue;
    if (samples + list.length > maxSamples) { truncated = true; continue; }
    const pts = list.map((o) => ({
      p: [trail[o], trail[o + 1], trail[o + 2]],
      c: [trail[o + 3], trail[o + 4], trail[o + 5], trail[o + 6]],
      seed: trail[o + 7],
      age: trail[o + 8],
      s: trail[o + 9],
      width: trail[o + 10],
      mode: trail[o + 11],
      emitter: trail[o + 12] | 0,
      strand: trail[o + 14],
      branch: trail[o + 15],
    }));
    pts.sort((a, b) => a.s - b.s);
    const n = pts.length;
    const info = infoFor(pts[0].emitter);
    const softness = info ? info.softness : 0.5;
    const dispersion = info ? info.dispersion : 0;
    const modeKind = pts[0].mode === 0 ? 0 : (pts[0].branch > 0 ? 1 : 2);
    const baseVertex = vertexCount;

    for (let i = 0; i < n; i++) {
      const cur = pts[i].p;
      const prev = pts[i === 0 ? 0 : i - 1].p;
      const next = pts[i === n - 1 ? n - 1 : i + 1].p;
      const tangent = vecNorm(vecSub(next, prev));
      let side = vecNorm(vecCross(tangent, vecSub(cam, cur)));
      if (vecLen(side) < 1e-6) {
        const axis = Math.abs(tangent[1]) < 0.92 ? [0, 1, 0] : [1, 0, 0];
        side = vecNorm(vecCross(tangent, axis));
        if (vecLen(side) < 1e-6) side = [1, 0, 0];
      }
      const w = Math.max(0, pts[i].width) * sizeScale;
      const left = [cur[0] - side[0] * w, cur[1] - side[1] * w, cur[2] - side[2] * w];
      const right = [cur[0] + side[0] * w, cur[1] + side[1] * w, cur[2] + side[2] * w];
      const v0 = vertexCount++;
      const v1 = vertexCount++;
      positions.set(left, v0 * 3);
      positions.set(right, v1 * 3);
      colors.set(pts[i].c, v0 * 4);
      colors.set(pts[i].c, v1 * 4);
      uvs[v0 * 2] = pts[i].s; uvs[v0 * 2 + 1] = -1;
      uvs[v1 * 2] = pts[i].s; uvs[v1 * 2 + 1] = 1;
      params[v0 * 4] = softness; params[v0 * 4 + 1] = dispersion; params[v0 * 4 + 2] = modeKind; params[v0 * 4 + 3] = pts[i].strand;
      params[v1 * 4] = softness; params[v1 * 4 + 1] = dispersion; params[v1 * 4 + 2] = modeKind; params[v1 * 4 + 3] = pts[i].strand;
      seeds[v0] = pts[i].seed;
      seeds[v1] = pts[i].seed;
    }
    for (let i = 0; i < n - 1; i++) {
      const a = baseVertex + i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.set([a, b, c, b, d, c], indexCount);
      indexCount += 6;
    }
    samples += n;
    strips++;
  }

  return {
    positions: vertexCount ? positions.subarray(0, vertexCount * 3).slice() : new Float32Array(0),
    colors: vertexCount ? colors.subarray(0, vertexCount * 4).slice() : new Float32Array(0),
    uvs: vertexCount ? uvs.subarray(0, vertexCount * 2).slice() : new Float32Array(0),
    params: vertexCount ? params.subarray(0, vertexCount * 4).slice() : new Float32Array(0),
    seeds: vertexCount ? seeds.subarray(0, vertexCount).slice() : new Float32Array(0),
    indices: indexCount ? indices.subarray(0, indexCount).slice() : new Uint16Array(0),
    vertexCount,
    indexCount,
    strips,
    truncated: truncated || samples < keptPoints,
  };
}

/**
 * Compose the column-major instance matrix for a procedural mesh particle.
 * The emitter `world_matrix[16]` contributes orientation and anisotropic scale relative
 * to its largest axis; `size` (already world-scaled by the runtime) sets overall size;
 * `position` is the particle's world-space center.
 *
 * @param {ArrayLike<number>} worldMatrix column-major 4x4
 * @param {number[]} position world-space xyz
 * @param {number} size world-space size multiplier
 * @param {Float32Array} [out] optional 16-float output
 * @returns {Float32Array} `[col0.xyz0, col1.xyz0, col2.xyz0, translation.xyz1]`
 */
export function composeMeshInstance(worldMatrix, position, size, out = new Float32Array(16)) {
  const m = worldMatrix && worldMatrix.length >= 16 ? worldMatrix : [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const cols = [
    [m[0], m[1], m[2]],
    [m[4], m[5], m[6]],
    [m[8], m[9], m[10]],
  ];
  const lens = cols.map(vecLen);
  const maxLen = Math.max(lens[0], lens[1], lens[2], 1e-8);
  const s = Math.max(0, size);
  for (let c = 0; c < 3; c++) {
    const len = lens[c];
    const normalized = len > 1e-8 ? [cols[c][0] / len, cols[c][1] / len, cols[c][2] / len] : [c === 0 ? 1 : 0, c === 1 ? 1 : 0, c === 2 ? 1 : 0];
    const scale = s * (len > 1e-8 ? len / maxLen : 1);
    out[c * 4] = normalized[0] * scale;
    out[c * 4 + 1] = normalized[1] * scale;
    out[c * 4 + 2] = normalized[2] * scale;
    out[c * 4 + 3] = 0;
  }
  out[12] = position[0];
  out[13] = position[1];
  out[14] = position[2];
  out[15] = 1;
  return out;
}

function computeSmoothNormals(positions, indices) {
  const normals = new Float32Array(positions.length);
  for (let i = 0; i < indices.length; i += 3) {
    const ia = indices[i] * 3, ib = indices[i + 1] * 3, ic = indices[i + 2] * 3;
    const a = [positions[ia], positions[ia + 1], positions[ia + 2]];
    const b = [positions[ib], positions[ib + 1], positions[ib + 2]];
    const c = [positions[ic], positions[ic + 1], positions[ic + 2]];
    const n = vecCross(vecSub(b, a), vecSub(c, a));
    for (const idx of [ia, ib, ic]) {
      normals[idx] += n[0];
      normals[idx + 1] += n[1];
      normals[idx + 2] += n[2];
    }
  }
  for (let i = 0; i < normals.length; i += 3) {
    const n = vecNorm([normals[i], normals[i + 1], normals[i + 2]]);
    normals[i] = n[0]; normals[i + 1] = n[1]; normals[i + 2] = n[2];
  }
  return normals;
}

function finishGeometry(positions, indices, normals = null) {
  const pos = positions instanceof Float32Array ? positions : new Float32Array(positions);
  const idx = pos.length / 3 > 65535
    ? (indices instanceof Uint32Array ? indices : Uint32Array.from(indices))
    : (indices instanceof Uint16Array ? indices : Uint16Array.from(indices));
  return {
    positions: pos,
    normals: normals || computeSmoothNormals(pos, idx),
    indices: idx,
    vertexCount: pos.length / 3,
    triangleCount: idx.length / 3,
  };
}

function flatGeometry(triangles) {
  // triangles: flat array of [ax,ay,az, bx,by,bz, cx,cy,cz] per triangle
  const positions = new Float32Array(triangles);
  const normals = new Float32Array(positions.length);
  for (let i = 0; i < positions.length; i += 9) {
    const a = [positions[i], positions[i + 1], positions[i + 2]];
    const b = [positions[i + 3], positions[i + 4], positions[i + 5]];
    const c = [positions[i + 6], positions[i + 7], positions[i + 8]];
    const n = vecNorm(vecCross(vecSub(b, a), vecSub(c, a)));
    for (let k = 0; k < 3; k++) {
      normals[i + k * 3] = n[0]; normals[i + k * 3 + 1] = n[1]; normals[i + k * 3 + 2] = n[2];
    }
  }
  const idx = new (positions.length / 3 > 65535 ? Uint32Array : Uint16Array)(positions.length / 3);
  for (let i = 0; i < idx.length; i++) idx[i] = i;
  return finishGeometry(positions, idx, normals);
}

function buildTube(samples, radiusAt, radialSegments, closed = false) {
  // samples: array of [x,y,z] centerline points
  const rings = samples.length;
  const positions = new Float32Array(rings * (radialSegments + 1) * 3);
  const indices = [];
  for (let i = 0; i < rings; i++) {
    const prev = samples[closed ? (i - 1 + rings) % rings : Math.max(0, i - 1)];
    const next = samples[closed ? (i + 1) % rings : Math.min(rings - 1, i + 1)];
    const tangent = vecNorm(vecSub(next, prev));
    const ref = Math.abs(tangent[1]) < 0.92 ? [0, 1, 0] : [1, 0, 0];
    const nrm = vecNorm(vecCross(tangent, ref));
    const bin = vecNorm(vecCross(tangent, nrm));
    const r = radiusAt(i / Math.max(1, rings - 1));
    for (let j = 0; j <= radialSegments; j++) {
      const a = (j / radialSegments) * Math.PI * 2;
      const cx = Math.cos(a), sx = Math.sin(a);
      const dir = [nrm[0] * cx + bin[0] * sx, nrm[1] * cx + bin[1] * sx, nrm[2] * cx + bin[2] * sx];
      const o = (i * (radialSegments + 1) + j) * 3;
      positions[o] = samples[i][0] + dir[0] * r;
      positions[o + 1] = samples[i][1] + dir[1] * r;
      positions[o + 2] = samples[i][2] + dir[2] * r;
    }
  }
  const ringCount = closed ? rings : rings - 1;
  for (let i = 0; i < ringCount; i++) {
    const i1 = (i + 1) % rings;
    for (let j = 0; j < radialSegments; j++) {
      const a = i * (radialSegments + 1) + j;
      const b = i * (radialSegments + 1) + j + 1;
      const c = i1 * (radialSegments + 1) + j;
      const d = i1 * (radialSegments + 1) + j + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  return finishGeometry(positions, indices);
}

function buildTorus(majorRadius, minorRadius, majorSegments, minorSegments) {
  const positions = new Float32Array((majorSegments + 1) * (minorSegments + 1) * 3);
  const normals = new Float32Array(positions.length);
  const indices = [];
  let p = 0;
  for (let i = 0; i <= majorSegments; i++) {
    const u = (i / majorSegments) * Math.PI * 2;
    const cu = Math.cos(u), su = Math.sin(u);
    for (let j = 0; j <= minorSegments; j++) {
      const v = (j / minorSegments) * Math.PI * 2;
      const cv = Math.cos(v), sv = Math.sin(v);
      const r = majorRadius + minorRadius * cv;
      positions[p] = r * cu;
      positions[p + 1] = minorRadius * sv;
      positions[p + 2] = r * su;
      normals[p] = cv * cu; normals[p + 1] = sv; normals[p + 2] = cv * su;
      p += 3;
    }
  }
  for (let i = 0; i < majorSegments; i++) {
    for (let j = 0; j < minorSegments; j++) {
      const a = i * (minorSegments + 1) + j;
      const b = a + 1;
      const c = a + minorSegments + 1;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  return finishGeometry(positions, indices, normals);
}

function buildOrb(radius, rings, segments) {
  const positions = new Float32Array((rings + 1) * (segments + 1) * 3);
  const normals = new Float32Array(positions.length);
  const indices = [];
  let p = 0;
  for (let i = 0; i <= rings; i++) {
    const theta = (i / rings) * Math.PI;
    const st = Math.sin(theta), ct = Math.cos(theta);
    for (let j = 0; j <= segments; j++) {
      const phi = (j / segments) * Math.PI * 2;
      const nx = st * Math.cos(phi), ny = ct, nz = st * Math.sin(phi);
      positions[p] = nx * radius; positions[p + 1] = ny * radius; positions[p + 2] = nz * radius;
      normals[p] = nx; normals[p + 1] = ny; normals[p + 2] = nz;
      p += 3;
    }
  }
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < segments; j++) {
      const a = i * (segments + 1) + j;
      const b = a + 1;
      const c = a + segments + 1;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  return finishGeometry(positions, indices, normals);
}

function buildCrystal() {
  const tris = [];
  const sides = 6;
  const top = [0, 0.66, 0];
  const bottom = [0, -0.56, 0];
  const upper = [], lower = [];
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2 + 0.15;
    const r1 = 0.26 * (1 + 0.08 * Math.sin(i * 2.1));
    const r2 = 0.19 * (0.9 + 0.1 * Math.cos(i * 1.7));
    upper.push([Math.cos(a) * r1, 0.18, Math.sin(a) * r1]);
    lower.push([Math.cos(a + 0.22) * r2, -0.18, Math.sin(a + 0.22) * r2]);
  }
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    tris.push(...top, ...upper[i], ...upper[j]);
    tris.push(...upper[i], ...lower[i], ...upper[j]);
    tris.push(...upper[j], ...lower[i], ...lower[j]);
    tris.push(...lower[i], ...bottom, ...lower[j]);
  }
  return flatGeometry(tris);
}

function buildBlock() {
  const x = 0.36, y = 0.26, z = 0.22;
  const c = [
    [-x, -y, -z], [x, -y, -z], [x, y, -z], [-x, y, -z],
    [-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z],
  ];
  const faces = [
    [0, 2, 1], [0, 3, 2],
    [4, 5, 6], [4, 6, 7],
    [0, 1, 5], [0, 5, 4],
    [2, 3, 7], [2, 7, 6],
    [1, 2, 6], [1, 6, 5],
    [3, 0, 4], [3, 4, 7],
  ];
  const tris = [];
  for (const f of faces) tris.push(...c[f[0]], ...c[f[1]], ...c[f[2]]);
  return flatGeometry(tris);
}

function buildTentacle() {
  const rings = 14;
  const samples = [];
  for (let i = 0; i < rings; i++) {
    const t = i / (rings - 1);
    const y = -0.65 + t * 1.3;
    const bend = Math.sin(t * Math.PI * 1.4) * 0.14;
    samples.push([bend, y, Math.cos(t * Math.PI * 1.1) * 0.07]);
  }
  return buildTube(samples, (t) => 0.11 * (1 - t) + 0.025, 8, false);
}

function buildMonolith() {
  const tris = [];
  const bx = 0.24, bz = 0.16, tx = 0.17, tz = 0.11;
  const bottom = [[-bx, -0.72, -bz], [bx, -0.72, -bz], [bx, -0.72, bz], [-bx, -0.72, bz]];
  const top = [[-tx, 0.42, -tz], [tx, 0.42, -tz], [tx, 0.42, tz], [-tx, 0.42, tz]];
  const apex = [0, 0.78, 0];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    tris.push(...bottom[i], ...top[i], ...bottom[j]);
    tris.push(...bottom[j], ...top[i], ...top[j]);
    tris.push(...top[i], ...apex, ...top[j]);
  }
  tris.push(...bottom[0], ...bottom[2], ...bottom[1], ...bottom[0], ...bottom[3], ...bottom[2]);
  return flatGeometry(tris);
}

function buildTorusKnot() {
  const rings = 72;
  const samples = [];
  for (let i = 0; i < rings; i++) {
    const t = (i / rings) * Math.PI * 2;
    const r = 0.42 + 0.2 * Math.cos(3 * t);
    samples.push([Math.cos(2 * t) * r * 0.95, Math.sin(3 * t) * 0.26, Math.sin(2 * t) * r * 0.95]);
  }
  return buildTube(samples, () => 0.065, 8, true);
}

/**
 * Generate one procedural mesh primitive centred near the origin with unit-ish extents.
 * @param {number} kind 0 orb, 1 crystal, 2 block, 3 ring, 4 tentacle, 5 monolith, 6 torus
 * @returns {{positions:Float32Array, normals:Float32Array, indices:Uint16Array|Uint32Array,
 *   vertexCount:number, triangleCount:number}}
 */
export function createMeshGeometry(kind) {
  switch (kind | 0) {
    case 0: return buildOrb(0.5, 12, 18);
    case 1: return buildCrystal();
    case 2: return buildBlock();
    case 3: return buildTorus(0.55, 0.085, 32, 8);
    case 4: return buildTentacle();
    case 5: return buildMonolith();
    case 6: return buildTorusKnot();
    default: return buildOrb(0.5, 12, 18);
  }
}

// ---------------------------------------------------------------------------
// Shaders (ported from crates/wanga-render/shaders/*.wgsl)
// ---------------------------------------------------------------------------

const SPRITE_VERT = /* glsl */ `
  attribute vec2 aCorner;
  attribute vec3 aVelocity;
  attribute float aSize;
  attribute vec4 aColor;
  attribute float aSprite;
  attribute float aSeed;
  attribute float aAge;
  attribute vec2 aParams;
  attribute float aAlign;
  attribute float aStretch;
  uniform float uSizeScale;
  varying vec2 vCorner;
  varying vec4 vColor;
  varying float vSprite;
  varying float vSeed;
  varying float vAge;
  varying vec2 vParams;
  void main() {
    vCorner = aCorner;
    vColor = aColor;
    vSprite = aSprite;
    vSeed = aSeed;
    vAge = aAge;
    vParams = aParams;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vec2 offset = aCorner * aSize * uSizeScale;
    if (aAlign > 0.5) {
      vec3 vv = mat3(modelViewMatrix) * aVelocity;
      float sp = length(vv.xy);
      if (sp > 1e-4) {
        vec2 dir = vv.xy / sp;
        vec2 perp = vec2(-dir.y, dir.x);
        offset = dir * (aCorner.x * aSize * uSizeScale * (1.0 + aStretch * sp))
               + perp * (aCorner.y * aSize * uSizeScale);
      }
    }
    mv.xy += offset;
    gl_Position = projectionMatrix * mv;
  }
`;

// Procedural sprite fragment shader ported from crates/wanga-render/shaders/sprite.wgsl.
// 0 glow, 1 spark, 2 star, 3 shard, 4 petal, 5 smoke, 6 ring, 7 rune, 8 bolt,
// 9 orb, 10 prism, 11 caustic, 12 contour.
const SPRITE_FRAG = /* glsl */ `
  varying vec2 vCorner;
  varying vec4 vColor;
  varying float vSprite;
  varying float vSeed;
  varying float vAge;
  varying vec2 vParams;
  const float TAU = 6.2831853;
  mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
  float band(float x, float w) { float k = x / w; return exp(-k * k); }
  float hash21(vec2 p) {
    vec2 q = fract(p * vec2(123.34, 456.21));
    return fract((q.x + q.y) * dot(q, q + 45.32));
  }
  float vnoise2(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 w = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), w.x),
               mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), w.x), w.y);
  }
  float fbm3(vec2 p) {
    float v = 0.0, amp = 0.52;
    for (int i = 0; i < 3; i++) {
      v += amp * vnoise2(p);
      p = rot(0.65) * (p * 2.07 + vec2(17.3, 9.2));
      amp *= 0.5;
    }
    return v;
  }
  vec2 wangaShape(vec2 p, int kind, float seed, float age, float soft) {
    float r = length(p);
    vec2 q;
    vec2 dq;
    float shape = 0.0;
    float core = 0.0;
    if (kind == 1) {
      float ends = smoothstep(1.0, 0.04, abs(p.x));
      float w = mix(0.045, 0.11, soft) * (0.35 + 0.65 * ends);
      float streak = band(p.y, w) * ends;
      float hot = band(r, 0.15) * smoothstep(1.0, 0.72, r);
      shape = clamp(streak + hot * 0.85, 0.0, 1.0);
      core = hot * 0.6;
    } else if (kind == 2) {
      float spin = (seed - 0.5) * TAU + age * (seed - 0.5) * 2.2;
      q = rot(spin) * p;
      dq = rot(0.785398) * q;
      float rays = band(q.y, 0.075) * smoothstep(1.0, 0.0, abs(q.x)) + band(q.x, 0.075) * smoothstep(1.0, 0.0, abs(q.y));
      float diag = band(dq.y, 0.06) * smoothstep(0.72, 0.0, abs(dq.x)) + band(dq.x, 0.06) * smoothstep(0.72, 0.0, abs(dq.y));
      float hot = band(r, 0.2);
      shape = clamp((rays * 0.72 + diag * 0.45 + hot) * smoothstep(1.0, 0.8, r), 0.0, 1.0);
      core = hot * 0.7;
    } else if (kind == 3) {
      q = rot(seed * TAU + age * (seed - 0.5) * 5.2) * p;
      float d = abs(q.x) * 1.6 + abs(q.y) * 0.95 + max(0.0, -q.y) * 0.35;
      float edge = 1.0 - smoothstep(0.78 - soft * 0.14, 0.88, d);
      float facet = 0.58 + 0.42 * smoothstep(-0.3, 0.35, q.x * 0.8 + q.y * 0.45);
      float bevel = smoothstep(0.55, 0.80, d) * edge;
      shape = edge * facet;
      core = bevel * 0.65;
    } else if (kind == 4) {
      float dir = seed > 0.5 ? 1.0 : -1.0;
      q = rot(seed * TAU + age * (1.2 + seed * 2.6) * dir) * p;
      float s = clamp((q.y + 0.82) / 1.62, 0.0, 1.0);
      float lobe = 1.32 * s * pow(max(1.0 - s, 0.0), 0.3);
      float aa = mix(0.035, 0.11, soft);
      float body = smoothstep(-aa, aa, lobe - abs(q.x));
      float notch = band(q.x, 0.14) * smoothstep(0.34, 0.9, s);
      float mask = body * smoothstep(1.0, 0.9, s) * smoothstep(0.0, 0.03, s) * (1.0 - notch * 0.8);
      float vein = band(q.x, 0.075) * smoothstep(0.66, 0.08, s) * smoothstep(0.0, 0.1, s);
      shape = mask * (0.55 + 0.45 * smoothstep(-0.85, 0.65, q.y));
      core = vein * mask * 0.5;
    } else if (kind == 5) {
      q = rot(seed * TAU + age * (seed - 0.5) * 1.4) * p;
      float n = fbm3(q * 2.7 + vec2(seed * 19.3, seed * 7.1 + age * 0.45));
      float radial = pow(clamp(1.0 - r, 0.0, 1.0), mix(1.6, 0.9, soft)) * smoothstep(1.0, 0.58, r);
      float erode = smoothstep(0.28 + age * 0.34, 0.92, n * 0.95 + radial * 0.55);
      shape = clamp(radial * erode, 0.0, 1.0);
    } else if (kind == 6) {
      float radius = mix(0.62, 0.84, age * 0.35);
      float ring = band(r - radius, mix(0.075, 0.15, soft));
      float echo = band(r - radius * 0.65, 0.1) * 0.26;
      shape = clamp((ring + echo) * smoothstep(1.0, 0.88, r), 0.0, 1.0);
      core = ring * 0.45;
    } else if (kind == 7) {
      float dir = seed > 0.5 ? 1.0 : -1.0;
      q = rot(seed * TAU + age * 1.25 * dir) * p;
      float ang = atan(q.y, q.x);
      float outer = band(r - 0.88, 0.032);
      float mid = band(r - 0.68, 0.022) * 0.8;
      float ticks = smoothstep(0.55, 0.95, cos(ang * 18.0)) * band(r - 0.78, 0.04) * 0.7;
      float R = 0.74;
      float star = 0.0;
      for (int k = 0; k < 6; k++) {
        float a = float(k) * 1.0471976 + 0.5235988;
        float d = abs(dot(q, vec2(cos(a), sin(a))) - R * 0.5);
        star = max(star, band(d, 0.034));
      }
      star *= 1.0 - smoothstep(R * 0.94, R, r);
      float hot = band(r, 0.07) * 0.55;
      shape = clamp(outer + mid + ticks + star * 0.85 + hot, 0.0, 1.0);
      core = (outer + hot) * 0.45;
    } else if (kind == 8) {
      float jag = (vnoise2(vec2(p.x * 6.5 + seed * 31.0, age * 14.0 + seed * 11.0)) - 0.5) * 0.46
                + (vnoise2(vec2(p.x * 16.0 + seed * 13.0, age * 26.0)) - 0.5) * 0.16;
      float d = abs(p.y - jag);
      float filament = band(d, 0.036) + band(d, 0.15) * 0.52;
      float ends = smoothstep(1.0, 0.65, abs(p.x));
      shape = clamp(filament * ends, 0.0, 1.0);
      core = band(d, 0.036) * 0.92;
    } else if (kind == 10) {
      q = rot(seed * TAU + age * (seed - 0.5) * 4.2) * p;
      float bx = max(abs(q.x) * 1.25, abs(q.y) * 1.05);
      float edge = 1.0 - smoothstep(0.72 - soft * 0.08, 0.80, bx);
      float bevel = smoothstep(0.52, 0.74, bx) * edge;
      float facet = 0.48 + 0.52 * smoothstep(-0.4, 0.4, q.x * 0.9 + q.y * 0.6);
      float spec = pow(clamp(1.0 - abs(q.x - q.y * 0.6) * 2.4, 0.0, 1.0), 5.0) * edge;
      shape = edge * facet;
      core = bevel * 0.85 + spec * 0.9;
    } else {
      float warp = (fbm3(p * 2.4 + vec2(seed * 7.0, age * 0.8)) - 0.5) * 0.32;
      float wave = fract((r + warp) * 5.0 - age * 1.8);
      float ring = band(wave - 0.5, mix(0.06, 0.14, soft));
      shape = ring * smoothstep(1.0, 0.72, r);
      core = ring * 0.65;
    }
    return vec2(shape, core);
  }
  void main() {
    float soft = clamp(vParams.x, 0.0, 1.0);
    float dispersion = clamp(vParams.y, 0.0, 1.5);
    vec2 p = vCorner;
    float r2 = dot(p, p);
    float r = sqrt(max(r2, 0.0));
    float alpha = vColor.a;
    float peak = max(max(vColor.r, vColor.g), vColor.b);
    int k = int(vSprite + 0.5);
    if (k == 0) {
      if (r2 > 1.0) discard;
      float e = clamp(1.0 - r, 0.0, 1.0);
      float a = pow(e, mix(4.0, 1.2, soft)) * alpha;
      gl_FragColor = vec4(vColor.rgb * a, a);
      return;
    }
    if (r2 > 1.0) discard;
    if (k == 11) {
      vec2 q = rot(vSeed * TAU) * p * 2.8 + vec2(vSeed * 11.0, vAge * 1.4);
      float n_r = abs(vnoise2(q + vec2(0.16, 0.08)) - 0.5);
      float n_g = abs(vnoise2(q) - 0.5);
      float n_b = abs(vnoise2(q - vec2(0.16, 0.08)) - 0.5);
      vec3 c_rgb = vec3(exp(-n_r * 14.0), exp(-n_g * 14.0), exp(-n_b * 14.0));
      float mask = smoothstep(1.0, 0.35, r);
      float a = clamp(max(c_rgb.r, max(c_rgb.g, c_rgb.b)) * mask * alpha, 0.0, 1.0);
      if (a <= 0.002) discard;
      gl_FragColor = vec4(vColor.rgb * c_rgb * 1.55 * mask * alpha, a);
      return;
    }
    if (k == 9) {
      float z = sqrt(max(1.0 - r2, 0.0));
      vec3 n = normalize(vec3(p, z));
      vec3 v = vec3(0.0, 0.0, 1.0);
      float NoV = max(n.z, 0.001);
      float fres = pow(1.0 - NoV, 2.8);
      vec3 l1 = normalize(vec3(-0.55, 0.65, 0.52));
      vec3 l2 = normalize(vec3(0.62, -0.25, 0.74));
      float s1 = pow(max(dot(n, normalize(l1 + v)), 0.0), 42.0);
      float s2 = pow(max(dot(n, normalize(l2 + v)), 0.0), 22.0);
      float film_nm = 440.0 + 260.0 * fract(vSeed + vAge * 0.35 + n.y * 0.25);
      float path = 12.56637 * 2.1 * film_nm * sqrt(0.8142 + 0.1858 * NoV * NoV);
      vec3 irid = pow(max(0.5 + 0.5 * cos(path / vec3(615.0, 537.0, 452.0) + vec3(0.37)), vec3(0.0)), vec3(1.25));
      float edge_aa = smoothstep(1.0, 0.90, r);
      float a = edge_aa * alpha;
      float refl_band = 0.25 + 0.75 * smoothstep(-0.35, 0.75, reflect(-v, n).y);
      vec3 base_c = mix(vColor.rgb * refl_band * 0.65, irid * peak * 0.95, clamp(0.45 + dispersion * 0.5, 0.0, 1.0));
      vec3 rgb = base_c * (0.35 + 1.15 * fres) + vec3(1.6, 1.7, 1.9) * (s1 * 1.4 + s2 * 0.65);
      gl_FragColor = vec4(rgb * a, a);
      return;
    }
    vec2 sc = wangaShape(p, k, vSeed, vAge, soft);
    float shape = sc.x;
    float core = sc.y;
    if (shape <= 0.002) discard;
    if (k == 8 && dispersion > 0.05) {
      float jag = (vnoise2(vec2(p.x * 6.5 + vSeed * 31.0, vAge * 14.0 + vSeed * 11.0)) - 0.5) * 0.46
                + (vnoise2(vec2(p.x * 16.0 + vSeed * 13.0, vAge * 26.0)) - 0.5) * 0.16;
      float d = abs(p.y - jag);
      vec3 spec = 0.55 + 0.45 * cos(TAU * (vec3(p.x * 1.6 + vSeed * 3.0) + vec3(0.0, 0.30, 0.64)));
      float a = shape * alpha;
      vec3 rgb = mix(vColor.rgb, spec * peak * 1.2, smoothstep(0.03, 0.14, d) * dispersion);
      gl_FragColor = vec4((rgb + vec3(core * 1.4)) * a, a);
      return;
    }
    float a = shape * alpha;
    gl_FragColor = vec4((vColor.rgb + vec3(core * peak * 0.35)) * a, a);
  }
`;

const TRAIL_VERT = /* glsl */ `
  attribute vec4 aColor;
  attribute vec2 aUv;
  attribute vec4 aParams;
  attribute float aSeed;
  varying vec4 vColor;
  varying vec2 vUv;
  varying vec4 vParams;
  varying float vSeed;
  void main() {
    vColor = aColor;
    vUv = aUv;
    vParams = aParams;
    vSeed = aSeed;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// Ported from crates/wanga-render/shaders/ribbon_vfx.wgsl: ribbon (modeKind 0),
// branched lightning beam (1) and orbital beam arc (2). Width/taper are already baked
// into the runtime trail samples.
const TRAIL_FRAG = /* glsl */ `
  varying vec4 vColor;
  varying vec2 vUv;
  varying vec4 vParams;
  varying float vSeed;
  uniform float uTime;
  const float TAU = 6.2831853;
  vec3 spectralRainbow(float x) {
    return 0.55 + 0.45 * cos(TAU * (vec3(x) + vec3(0.0, 0.28, 0.62)));
  }
  void main() {
    float across = abs(vUv.y);
    float along = vUv.x;
    float soft = clamp(vParams.x, 0.0, 1.0);
    float disp = clamp(vParams.y, 0.0, 1.5);
    int kind = int(vParams.z + 0.5);
    float strand = vParams.w;
    float seed = vSeed;
    vec4 color = vColor;
    vec3 rgb = color.rgb;
    if (kind == 0) {
      float streak = 0.68 + 0.32 * sin(along * 22.0 - uTime * 9.0 + seed * TAU) * cos(vUv.y * 5.0);
      float core = exp(-pow(across / mix(0.22, 0.45, soft), 2.0));
      float halo = exp(-pow(across / 0.82, 2.0)) * 0.45;
      float fade_end = smoothstep(0.0, 0.06, along) * pow(1.0 - along, 0.65);
      float intensity = (core + halo) * streak * fade_end;
      if (disp > 0.05) {
        vec3 spec = spectralRainbow(along * 1.4 + vUv.y * 0.35 + seed);
        rgb = mix(rgb, rgb * (0.6 + 0.9 * spec), clamp(disp * 0.55, 0.0, 0.85));
      }
      float a = clamp(intensity * color.a, 0.0, 1.0);
      if (a <= 0.003) discard;
      float peak = max(rgb.r, max(rgb.g, rgb.b));
      gl_FragColor = vec4((rgb + vec3(core * peak * 0.35)) * a, a);
      return;
    }
    if (kind == 1) {
      float core = exp(-pow(across / 0.14, 2.0));
      float halo = exp(-pow(across / 0.68, 2.0)) * 0.55;
      float spec_phase = along * 3.8 + seed * 5.0 + uTime * 2.2 + strand * 0.4;
      vec3 rainbow = spectralRainbow(spec_phase);
      float fringe = smoothstep(0.08, 0.55, across) * disp;
      float peak = max(rgb.r, max(rgb.g, rgb.b));
      rgb = mix(rgb, rainbow * peak * 1.25, fringe * 0.82);
      vec3 white_hot = vec3(2.4, 2.55, 2.8) * core * (strand > 0.5 ? 0.55 : 1.0);
      float a = clamp((core + halo) * color.a, 0.0, 1.0);
      if (a <= 0.003) discard;
      gl_FragColor = vec4((rgb * halo + white_hot) * a, a);
      return;
    }
    float core = exp(-pow(across / 0.24, 2.0));
    float ticks = 0.72 + 0.28 * smoothstep(0.6, 0.95, cos(along * 64.0));
    float a = clamp(core * ticks * color.a, 0.0, 1.0);
    if (a <= 0.003) discard;
    gl_FragColor = vec4(rgb * a, a);
  }
`;

const MESH_VERT = /* glsl */ `
  attribute vec4 aInst0;
  attribute vec4 aInst1;
  attribute vec4 aInst2;
  attribute vec4 aInst3;
  attribute vec4 aColor;
  attribute vec3 aParams;
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying vec4 vColor;
  varying vec3 vParams;
  void main() {
    vec3 wp = aInst0.xyz * position.x + aInst1.xyz * position.y + aInst2.xyz * position.z + aInst3.xyz;
    vec3 wn = aInst0.xyz * normal.x + aInst1.xyz * normal.y + aInst2.xyz * normal.z;
    vWorld = wp;
    vNormal = wn;
    vColor = aColor;
    vParams = aParams;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(wp, 1.0);
  }
`;

// Universal metallic / iridescent mesh shading (fallback branch of mesh_vfx.wgsl).
const MESH_FRAG = /* glsl */ `
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying vec4 vColor;
  varying vec3 vParams;
  vec3 thinFilm(float thickness, float NoV) {
    float path = 12.56637 * 2.1 * thickness * sqrt(0.8142 + 0.1858 * NoV * NoV);
    return pow(max(0.5 + 0.5 * cos(path / vec3(615.0, 537.0, 452.0) + vec3(0.37)), vec3(0.0)), vec3(1.25));
  }
  vec3 studioEnv(vec3 d) {
    vec3 c = mix(vec3(0.10, 0.12, 0.16), vec3(1.10, 1.18, 1.35), smoothstep(-0.25, 0.85, d.y));
    float band = exp(-pow((d.y - 0.45) / 0.22, 2.0));
    return c + vec3(0.9, 0.85, 0.75) * band;
  }
  void main() {
    float alpha = vColor.a;
    if (alpha <= 0.005) discard;
    vec3 N = normalize(vNormal);
    if (!gl_FrontFacing) N = -N;
    vec3 V = normalize(cameraPosition - vWorld);
    float NoV = max(dot(N, V), 0.001);
    float fresnel = pow(1.0 - NoV, 3.2);
    vec3 R = reflect(-V, N);
    vec3 l_key = normalize(vec3(-0.48, 0.72, 0.50));
    vec3 l_rim = normalize(vec3(0.64, 0.32, -0.70));
    float NoL = max(dot(N, l_key), 0.0);
    float spec_k = pow(max(dot(N, normalize(l_key + V)), 0.0), 48.0);
    float spec_r = pow(max(dot(N, normalize(l_rim + V)), 0.0), 28.0);
    float seed = vParams.x;
    float dispersion = clamp(vParams.y, 0.0, 1.0);
    vec3 irid = thinFilm(480.0 + seed * 260.0, NoV);
    vec3 refl = studioEnv(R) * mix(vec3(0.85, 0.90, 1.0), irid, dispersion);
    vec3 rgb = vColor.rgb * (0.25 + 0.75 * NoL + fresnel * 0.85)
             + refl * (0.35 + 0.85 * fresnel)
             + vec3(spec_k * 1.6 + spec_r * 0.9);
    gl_FragColor = vec4(rgb * alpha, alpha);
  }
`;

// ---------------------------------------------------------------------------
// three.js renderer
// ---------------------------------------------------------------------------

function blendMaterialOptions(THREE, blend, depthTest, depthWrite) {
  const alpha = blend === 1;
  const dst = alpha ? (THREE.OneMinusSrcAlphaFactor ?? THREE.OneFactor) : THREE.OneFactor;
  return {
    transparent: true,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: dst,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: dst,
    depthTest,
    depthWrite,
  };
}

function cameraPositionFrom(camera, fallback) {
  if (camera) {
    const m = camera.matrixWorld && camera.matrixWorld.elements;
    if (m && m.length >= 16) return [m[12], m[13], m[14]];
    const p = camera.position;
    if (Array.isArray(p) && p.length >= 3) return [p[0], p[1], p[2]];
    if (p && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z)) return [p.x, p.y, p.z];
  }
  if (fallback && fallback.length >= 3) return [fallback[0], fallback[1], fallback[2]];
  return [0, 0, 5];
}

const SPRITE_CORNERS = [
  [-1, -1], [1, -1], [-1, 1],
  [-1, 1], [1, -1], [1, 1],
];

function allocSpriteArrays(capacity) {
  const corners = new Float32Array(capacity * 6 * 2);
  for (let i = 0; i < capacity; i++) {
    for (let c = 0; c < 6; c++) {
      corners[(i * 6 + c) * 2] = SPRITE_CORNERS[c][0];
      corners[(i * 6 + c) * 2 + 1] = SPRITE_CORNERS[c][1];
    }
  }
  return {
    position: new Float32Array(capacity * 6 * 3),
    aCorner: corners,
    aVelocity: new Float32Array(capacity * 6 * 3),
    aSize: new Float32Array(capacity * 6),
    aColor: new Float32Array(capacity * 6 * 4),
    aSprite: new Float32Array(capacity * 6),
    aSeed: new Float32Array(capacity * 6),
    aAge: new Float32Array(capacity * 6),
    aParams: new Float32Array(capacity * 6 * 2),
    aAlign: new Float32Array(capacity * 6),
    aStretch: new Float32Array(capacity * 6),
  };
}

const SPRITE_ATTR_SIZES = {
  position: 3, aCorner: 2, aVelocity: 3, aSize: 1, aColor: 4, aSprite: 1, aSeed: 1,
  aAge: 1, aParams: 2, aAlign: 1, aStretch: 1,
};

function allocTrailArrays(capacityPoints) {
  return {
    position: new Float32Array(capacityPoints * 2 * 3),
    aColor: new Float32Array(capacityPoints * 2 * 4),
    aUv: new Float32Array(capacityPoints * 2 * 2),
    aParams: new Float32Array(capacityPoints * 2 * 4),
    aSeed: new Float32Array(capacityPoints * 2),
  };
}

/**
 * Build a complete three.js effect object.
 *
 * @param {object} THREE three.js namespace (`import * as THREE from 'three'`)
 * @param {object} wasm result of `loadWangaRuntime()`
 * @param {string|object} json `.wfx.json` text or parsed object
 * @param {object} [options]
 * @param {number} [options.maxParticles=16384] maximum live particles read/drawn per frame
 * @param {number} [options.maxTrailPoints=65536] maximum trail samples read per frame
 * @param {number} [options.sizeScale=1] extra multiplier on particle sizes and strip widths
 * @param {boolean} [options.autoPlay=true] restart the effect on creation
 * @param {number|null} [options.tier=null] optional initial scalability tier 0..3
 * @param {object|null} [options.camera=null] camera used for camera-facing ribbon/beam strips
 * @param {number[]} [options.cameraPosition=null] fallback camera position `[x,y,z]`
 * @param {(event: {name: string, payload: string, time: number}) => void} [options.onEvent]
 * @param {boolean} [options.depthTest=true]
 * @param {boolean} [options.depthWrite=false]
 */
export function createThreeEffect(THREE, wasm, json, options = {}) {
  const {
    maxParticles = 16384,
    maxTrailPoints = 65536,
    sizeScale = 1,
    autoPlay = true,
    onEvent = null,
    depthTest = true,
    depthWrite = false,
    tier = null,
    camera: initialCamera = null,
    cameraPosition: initialCameraPosition = null,
  } = options;

  const effect = WangaEffect.create(wasm, json);
  if (tier !== null && tier !== undefined) effect.setTier(tier);
  if (autoPlay) effect.restart();

  const root = new THREE.Group();
  root.frustumCulled = false;
  if ('matrixAutoUpdate' in root) root.matrixAutoUpdate = false;

  let activeCamera = initialCamera;
  let cameraPosition = cameraPositionFrom(initialCamera, initialCameraPosition);
  let disposed = false;
  const spriteLayers = [];
  const trailLayers = [];
  const meshLayers = new Map();
  const meshGeometries = new Map();
  const allMaterials = new Set();
  const allGeometries = new Set();

  function registerMesh(mesh) {
    mesh.frustumCulled = false;
    if ('matrixAutoUpdate' in mesh) mesh.matrixAutoUpdate = false;
    root.add(mesh);
  }

  // --- sprite layers (additive + alpha) ---
  function createSpriteLayer(blend) {
    const capacity = Math.min(Math.max(1, maxParticles), 512);
    const arrays = allocSpriteArrays(capacity);
    const geometry = new THREE.BufferGeometry();
    for (const [name, arr] of Object.entries(arrays)) {
      geometry.setAttribute(name, new THREE.BufferAttribute(arr, SPRITE_ATTR_SIZES[name]));
    }
    geometry.setDrawRange(0, 0);
    const material = new THREE.ShaderMaterial({
      uniforms: { uSizeScale: { value: sizeScale } },
      vertexShader: SPRITE_VERT,
      fragmentShader: SPRITE_FRAG,
      ...blendMaterialOptions(THREE, blend, depthTest, depthWrite),
    });
    allMaterials.add(material);
    allGeometries.add(geometry);
    const mesh = new THREE.Mesh(geometry, material);
    registerMesh(mesh);
    const layer = { blend, geometry, material, mesh, capacityUsed: { particles: capacity } };
    spriteLayers.push(layer);
    return layer;
  }

  function ensureSpriteCapacity(layer, needed) {
    if (needed <= layer.capacityUsed.particles) return;
    let capacity = layer.capacityUsed.particles;
    while (capacity < needed) capacity = Math.min(maxParticles, Math.max(capacity * 2, needed));
    if (capacity < needed) capacity = needed;
    const old = layer.geometry;
    const arrays = allocSpriteArrays(capacity);
    for (const [name, arr] of Object.entries(arrays)) {
      old.setAttribute(name, new THREE.BufferAttribute(arr, SPRITE_ATTR_SIZES[name]));
    }
    layer.capacityUsed.particles = capacity;
  }

  // --- trail layers (additive + alpha) ---
  function allocTrailLayerResources(layer, capacityPoints) {
    const arrays = allocTrailArrays(capacityPoints);
    const geometry = layer.geometry || new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(arrays.position, 3));
    geometry.setAttribute('aColor', new THREE.BufferAttribute(arrays.aColor, 4));
    geometry.setAttribute('aUv', new THREE.BufferAttribute(arrays.aUv, 2));
    geometry.setAttribute('aParams', new THREE.BufferAttribute(arrays.aParams, 4));
    geometry.setAttribute('aSeed', new THREE.BufferAttribute(arrays.aSeed, 1));
    const indexArray = capacityPoints * 2 > 65535 ? new Uint32Array(capacityPoints * 6) : new Uint16Array(capacityPoints * 6);
    geometry.setIndex(new THREE.BufferAttribute(indexArray, 1));
    geometry.setDrawRange(0, 0);
    layer.geometry = geometry;
    layer.capacityUsed = capacityPoints;
  }

  function createTrailLayer(blend) {
    const layer = { blend, geometry: null, material: null, mesh: null, capacityUsed: 0 };
    allocTrailLayerResources(layer, Math.min(Math.max(1, maxTrailPoints), 1024));
    layer.material = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: TRAIL_VERT,
      fragmentShader: TRAIL_FRAG,
      side: THREE.DoubleSide ?? 2,
      ...blendMaterialOptions(THREE, blend, depthTest, depthWrite),
    });
    allMaterials.add(layer.material);
    allGeometries.add(layer.geometry);
    layer.mesh = new THREE.Mesh(layer.geometry, layer.material);
    registerMesh(layer.mesh);
    trailLayers.push(layer);
    return layer;
  }

  function ensureTrailCapacity(layer, neededPoints) {
    if (neededPoints <= layer.capacityUsed) return;
    let capacity = layer.capacityUsed;
    while (capacity < neededPoints) capacity = Math.min(Math.max(1, maxTrailPoints), Math.max(capacity * 2, neededPoints));
    const oldGeometry = layer.geometry;
    const arrays = allocTrailArrays(capacity);
    oldGeometry.setAttribute('position', new THREE.BufferAttribute(arrays.position, 3));
    oldGeometry.setAttribute('aColor', new THREE.BufferAttribute(arrays.aColor, 4));
    oldGeometry.setAttribute('aUv', new THREE.BufferAttribute(arrays.aUv, 2));
    oldGeometry.setAttribute('aParams', new THREE.BufferAttribute(arrays.aParams, 4));
    oldGeometry.setAttribute('aSeed', new THREE.BufferAttribute(arrays.aSeed, 1));
    const indexArray = capacity * 2 > 65535 ? new Uint32Array(capacity * 6) : new Uint16Array(capacity * 6);
    oldGeometry.setIndex(new THREE.BufferAttribute(indexArray, 1));
    layer.capacityUsed = capacity;
  }

  // --- instanced mesh layers (7 mesh kinds x 2 blends, created lazily) ---
  function getMeshGeometry(kind) {
    let data = meshGeometries.get(kind);
    if (!data) {
      data = createMeshGeometry(kind);
      meshGeometries.set(kind, data);
    }
    return data;
  }

  function allocMeshLayerResources(layer, capacityInstances) {
    const base = getMeshGeometry(layer.kind);
    const geometry = layer.geometry || new THREE.InstancedBufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(base.positions.slice(), 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(base.normals.slice(), 3));
    geometry.setIndex(new THREE.BufferAttribute(base.indices.slice(), 1));
    const mk = (n) => new THREE.InstancedBufferAttribute(new Float32Array(capacityInstances * n), n);
    geometry.setAttribute('aInst0', mk(4));
    geometry.setAttribute('aInst1', mk(4));
    geometry.setAttribute('aInst2', mk(4));
    geometry.setAttribute('aInst3', mk(4));
    geometry.setAttribute('aColor', mk(4));
    geometry.setAttribute('aParams', mk(3));
    geometry.instanceCount = 0;
    layer.geometry = geometry;
    layer.capacityUsed = capacityInstances;
  }

  function getMeshLayer(kind, blend) {
    const key = `${kind}:${blend}`;
    let layer = meshLayers.get(key);
    if (layer) return layer;
    layer = { kind, blend, geometry: null, material: null, mesh: null, capacityUsed: 0 };
    allocMeshLayerResources(layer, Math.min(Math.max(1, maxParticles), 32));
    layer.material = new THREE.ShaderMaterial({
      vertexShader: MESH_VERT,
      fragmentShader: MESH_FRAG,
      ...blendMaterialOptions(THREE, blend, depthTest, depthWrite),
    });
    allMaterials.add(layer.material);
    allGeometries.add(layer.geometry);
    layer.mesh = new THREE.Mesh(layer.geometry, layer.material);
    registerMesh(layer.mesh);
    meshLayers.set(key, layer);
    return layer;
  }

  function ensureMeshCapacity(layer, needed) {
    if (needed <= layer.capacityUsed) return;
    let capacity = layer.capacityUsed;
    while (capacity < needed) capacity = Math.min(Math.max(1, maxParticles), Math.max(capacity * 2, needed));
    const geometry = layer.geometry;
    const mk = (n) => new THREE.InstancedBufferAttribute(new Float32Array(capacity * n), n);
    geometry.setAttribute('aInst0', mk(4));
    geometry.setAttribute('aInst1', mk(4));
    geometry.setAttribute('aInst2', mk(4));
    geometry.setAttribute('aInst3', mk(4));
    geometry.setAttribute('aColor', mk(4));
    geometry.setAttribute('aParams', mk(3));
    layer.capacityUsed = capacity;
  }

  createSpriteLayer(0);
  createSpriteLayer(1);
  createTrailLayer(0);
  createTrailLayer(1);

  const instanceScratch = new Float32Array(16);

  function writeSpriteLayer(layer, particles, offsets, infos) {
    ensureSpriteCapacity(layer, offsets.length);
    const attr = layer.geometry.attributes;
    const pos = attr.position.array;
    const vel = attr.aVelocity.array;
    const size = attr.aSize.array;
    const color = attr.aColor.array;
    const sprite = attr.aSprite.array;
    const seed = attr.aSeed.array;
    const age = attr.aAge.array;
    const prm = attr.aParams.array;
    const align = attr.aAlign.array;
    const stretch = attr.aStretch.array;
    let out = 0;
    for (const s of offsets) {
      const info = infos[particles[s + 13] | 0];
      if (!info) continue;
      const px = particles[s], py = particles[s + 1], pz = particles[s + 2];
      const pSize = particles[s + 3], px4 = particles[s + 4], py4 = particles[s + 5], pz4 = particles[s + 6], pw = particles[s + 7];
      const vx = particles[s + 8], vy = particles[s + 9], vz = particles[s + 10];
      const ageN = particles[s + 11], shape = particles[s + 14], seedV = particles[s + 15];
      const vBase = out * 6;
      for (let j = 0; j < 6; j++) {
        const v = vBase + j;
        pos[v * 3] = px; pos[v * 3 + 1] = py; pos[v * 3 + 2] = pz;
        vel[v * 3] = vx; vel[v * 3 + 1] = vy; vel[v * 3 + 2] = vz;
        size[v] = pSize;
        color[v * 4] = px4; color[v * 4 + 1] = py4; color[v * 4 + 2] = pz4; color[v * 4 + 3] = pw;
        sprite[v] = shape;
        seed[v] = seedV;
        age[v] = ageN;
        prm[v * 2] = info.softness; prm[v * 2 + 1] = info.dispersion;
        align[v] = info.alignment;
        stretch[v] = info.stretch;
      }
      out++;
    }
    for (const key of Object.keys(attr)) attr[key].needsUpdate = true;
    layer.geometry.setDrawRange(0, out * 6);
    layer.mesh.visible = out > 0;
    layer.material.uniforms.uSizeScale.value = sizeScale;
    layer.drawn = out;
  }

  function clearSpriteLayer(layer) {
    layer.geometry.setDrawRange(0, 0);
    layer.mesh.visible = false;
    layer.drawn = 0;
  }

  function writeTrailLayer(layer, batch, time) {
    if (batch.vertexCount === 0) {
      layer.geometry.setDrawRange(0, 0);
      layer.mesh.visible = false;
      layer.drawn = 0;
      return;
    }
    ensureTrailCapacity(layer, Math.ceil(batch.vertexCount / 2)); // capacity in centerline samples
    const attr = layer.geometry.attributes;
    attr.position.array.set(batch.positions, 0);
    attr.aColor.array.set(batch.colors, 0);
    attr.aUv.array.set(batch.uvs, 0);
    attr.aParams.array.set(batch.params, 0);
    attr.aSeed.array.set(batch.seeds, 0);
    for (const key of Object.keys(attr)) attr[key].needsUpdate = true;
    const indexAttr = layer.geometry.index;
    if (indexAttr) {
      indexAttr.array.set(batch.indices, 0);
      indexAttr.needsUpdate = true;
    }
    layer.geometry.setDrawRange(0, batch.indexCount);
    layer.mesh.visible = true;
    layer.material.uniforms.uTime.value = time;
    layer.drawn = batch.indexCount;
  }

  function clearTrailLayer(layer) {
    layer.geometry.setDrawRange(0, 0);
    layer.mesh.visible = false;
    layer.drawn = 0;
  }

  function appendTrail(dst, trail, o) {
    for (let k = 0; k < TRAIL_FLOATS_PER_POINT; k++) dst.push(trail[o + k]);
  }

  /**
   * Pull the current simulation state and rebuild every draw layer.
   * Call after `effect.advance()` (or at least once per frame).
   */
  function sync() {
    if (disposed) return;
    if (effect.handle === 0) {
      for (const layer of spriteLayers) clearSpriteLayer(layer);
      for (const layer of trailLayers) clearTrailLayer(layer);
      for (const layer of meshLayers.values()) { layer.geometry.instanceCount = 0; layer.mesh.visible = false; }
      return;
    }
    if (activeCamera && typeof activeCamera.updateMatrixWorld === 'function') {
      try { activeCamera.updateMatrixWorld(); } catch { /* camera not in a scene */ }
    }
    cameraPosition = cameraPositionFrom(activeCamera, cameraPosition);

    const infos = effect.emitters;
    const particles = effect.copyParticles(maxParticles);
    const particleCount = particles.length / FLOATS_PER_PARTICLE;

    // Bucket particles by renderer kind. Sprite buckets store flat indices; mesh buckets
    // store particle offsets.
    const spriteBuckets = [[], []];
    const meshBuckets = new Map();
    for (let i = 0; i < particleCount; i++) {
      const s = i * FLOATS_PER_PARTICLE;
      const info = infos[particles[s + 13] | 0];
      if (!info) continue;
      if (info.renderer_kind === 0) {
        const blend = info.blend === 1 ? 1 : 0;
        if (spriteBuckets[blend].length < maxParticles) spriteBuckets[blend].push(s);
      } else if (info.renderer_kind === 3) {
        if (!(particles[s + 3] > 1e-6)) continue;
        const key = `${info.mesh_kind | 0}:${info.blend === 1 ? 1 : 0}`;
        let list = meshBuckets.get(key);
        if (!list) { list = []; meshBuckets.set(key, list); }
        if (list.length < maxParticles) list.push(s);
      }
    }
    for (let blend = 0; blend < 2; blend++) {
      const layer = spriteLayers[blend];
      if (spriteBuckets[blend].length === 0) clearSpriteLayer(layer);
      else writeSpriteLayer(layer, particles, spriteBuckets[blend], infos);
    }

    // Mesh instance layers.
    for (const layer of meshLayers.values()) layer.seen = false;
    for (const [key, list] of meshBuckets) {
      const [kindStr, blendStr] = key.split(':');
      const layer = getMeshLayer(Number(kindStr), Number(blendStr));
      layer.seen = true;
      const count = Math.min(list.length, maxParticles);
      ensureMeshCapacity(layer, count);
      const attr = layer.geometry.attributes;
      const c0 = attr.aInst0.array, c1 = attr.aInst1.array, c2 = attr.aInst2.array, c3 = attr.aInst3.array;
      const color = attr.aColor.array, prm = attr.aParams.array;
      for (let k = 0; k < count; k++) {
        const s = list[k];
        const info = infos[particles[s + 13] | 0];
        const size = particles[s + 3] * sizeScale;
        composeMeshInstance(info.world_matrix, [particles[s], particles[s + 1], particles[s + 2]], size, instanceScratch);
        c0[k * 4] = instanceScratch[0]; c0[k * 4 + 1] = instanceScratch[1]; c0[k * 4 + 2] = instanceScratch[2]; c0[k * 4 + 3] = 0;
        c1[k * 4] = instanceScratch[4]; c1[k * 4 + 1] = instanceScratch[5]; c1[k * 4 + 2] = instanceScratch[6]; c1[k * 4 + 3] = 0;
        c2[k * 4] = instanceScratch[8]; c2[k * 4 + 1] = instanceScratch[9]; c2[k * 4 + 2] = instanceScratch[10]; c2[k * 4 + 3] = 0;
        c3[k * 4] = instanceScratch[12]; c3[k * 4 + 1] = instanceScratch[13]; c3[k * 4 + 2] = instanceScratch[14]; c3[k * 4 + 3] = 1;
        color[k * 4] = particles[s + 4]; color[k * 4 + 1] = particles[s + 5]; color[k * 4 + 2] = particles[s + 6]; color[k * 4 + 3] = particles[s + 7];
        prm[k * 3] = particles[s + 15]; prm[k * 3 + 1] = info.dispersion; prm[k * 3 + 2] = particles[s + 11];
      }
      for (const key2 of Object.keys(attr)) attr[key2].needsUpdate = true;
      layer.geometry.instanceCount = count;
      layer.mesh.count = count;
      layer.mesh.visible = count > 0;
      layer.drawn = count;
    }
    for (const layer of meshLayers.values()) {
      if (!layer.seen) {
        layer.geometry.instanceCount = 0;
        layer.mesh.count = 0;
        layer.mesh.visible = false;
        layer.drawn = 0;
      }
    }

    // Trails: group samples by blend, then expand each blend into camera-facing strips.
    const totalTrails = effect.trailPointCount;
    const trailTake = Math.min(totalTrails, maxTrailPoints);
    const trails = trailTake > 0 ? effect.copyTrailPoints(trailTake) : null;
    const addTrail = [];
    const alphaTrail = [];
    if (trails) {
      for (let i = 0; i < trailTake; i++) {
        const o = i * TRAIL_FLOATS_PER_POINT;
        const info = infos[trails[o + 12] | 0];
        if (!info) continue;
        if (info.blend === 1) appendTrail(alphaTrail, trails, o);
        else appendTrail(addTrail, trails, o);
      }
    }
    const time = effect.time;
    for (let blend = 0; blend < 2; blend++) {
      const layer = trailLayers[blend];
      const flat = blend === 0 ? addTrail : alphaTrail;
      if (flat.length === 0) {
        clearTrailLayer(layer);
        continue;
      }
      const batch = expandTrailStrips(Float32Array.from(flat), {
        cameraPosition,
        sizeScale,
        emitters: infos,
        maxPoints: maxTrailPoints,
      });
      writeTrailLayer(layer, batch, time);
    }
    if (trails) {
      for (let blend = 0; blend < 2; blend++) trailLayers[blend].material.uniforms.uTime.value = time;
    }
  }

  /** Update the camera used for trail billboarding and mesh lights. Legacy pixelScale helper. */
  function syncProjection(camera) {
    if (camera) {
      activeCamera = camera;
      cameraPosition = cameraPositionFrom(camera, cameraPosition);
    }
  }

  let lastEvents = [];
  /**
   * Advance the effect by `dt` seconds, refresh all layers and dispatch events.
   * @param {number} dt
   * @param {{camera?: object, viewportHeight?: number}} [frame]
   */
  function update(dt, frame) {
    if (frame && frame.camera) syncProjection(frame.camera);
    effect.advance(dt);
    sync();
    const events = effect.drainEvents();
    lastEvents = events;
    if (onEvent) for (const ev of events) onEvent(ev);
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const geometry of allGeometries) geometry.dispose();
    for (const material of allMaterials) material.dispose();
    allGeometries.clear();
    allMaterials.clear();
    spriteLayers.length = 0;
    trailLayers.length = 0;
    meshLayers.clear();
    effect.destroy();
  }

  const api = {
    object3d: root,
    group: root,
    points: root, // legacy alias
    effect,
    wasm,
    spriteLayers,
    trailLayers,
    meshLayers,
    update,
    sync,
    syncProjection,
    dispose,
    get events() { return lastEvents; },
  };

  sync();
  return api;
}

export { FLOATS_PER_PARTICLE, TRAIL_FLOATS_PER_POINT };
