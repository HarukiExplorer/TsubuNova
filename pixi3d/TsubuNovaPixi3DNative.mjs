// Native PixiJS 3D renderer for TsubuNova effects (no offscreen frame textures).
// Simulation runs in TsubuNova's official WASM kernel; each frame its output is
// split into world-space 3D meshes placed inside `view.root` / a per-instance
// `Container3D` anchor:
//   1. Solid rock/debris facets -> opaque Mesh3D writing depth into the scene depth buffer.
//   2. Under-smoke particles     -> Mesh3D of oriented quads (alphaMode 'blend', depth-tested).
//   3. Volumetric smoke          -> world-space bounding-box Mesh3D raymarching a real 3D texture.
//   4. Over-smoke particles      -> Mesh3D of oriented quads (alphaMode 'blend', depth-tested).
// Moving or orbiting the Pixi3D camera re-evaluates particle simulation for that
// exact camera pose, and every particle is a real 3D primitive with native depth
// testing against other objects in the scene.
import { Buffer, BufferImageSource, BufferUsage, Texture } from 'pixi.js';
import { Box, Container3D, Geometry3D, Matrix4, Mesh3D, Vector3 } from '@pixi/3d';
import { createKernel } from './runtime/web/renderer.mjs';
import { shaderPlan } from './runtime/web/shader.mjs';
import { timeline } from './runtime/web/timing.mjs';
import { portableField, volumetric } from './runtime/web/volume.mjs';
import { filterLights } from './runtime/web/light-filter.mjs';
import { maxQuads as kernelMaxQuads, validate } from './runtime/web/project.mjs';
import { buildNativeSurfaceShaders } from './runtime/lib/pixi3d-shader.mjs';
import { TsubuNovaNativeParticleMaterial, TsubuNovaVolumeMaterial } from './TsubuNovaNativeMaterials.mjs';
import { loadPixi3DLibrary, resolvePixi3DLoaderUrls } from './library.mjs';

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const len = a => Math.hypot(a[0], a[1], a[2]);
const unit = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

function boxGeometry() {
  const positions = new Float32Array([
    0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0,
    0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1
  ]);
  const indices = new Uint32Array([
    0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7,
    0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5,
    2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7
  ]);
  return new Geometry3D({
    positions,
    indices,
    bounds3D: new Box(new Vector3(0, 0, 0), new Vector3(1, 1, 1))
  });
}

function quadIndices(maxQuads) {
  const idx = new Uint32Array(maxQuads * 6);
  for (let i = 0; i < maxQuads; i++) {
    const a = i * 4;
    idx.set([a, a + 1, a + 2, a, a + 2, a + 3], i * 6);
  }
  return idx;
}

// Dynamic 3D quad mesh fed directly from WASM's 40-byte-quad vertex stream.
// Each vertex is 10 floats: xyz (rewritten to anchor-local meters), uv, rgb, (intensity, kind).
// Buffers start small (initialQuads) and double only when a frame needs more space.
// maxQuads is a hard safety cap (defaults to the kernel's maximum quad capacity).
export class NativeQuadBatch {
  constructor(material, options = {}) {
    if (typeof options === 'number') options = { maxQuads: options };
    this.maxQuads = Math.max(1, options.maxQuads ?? kernelMaxQuads);
    this.initialQuads = Math.max(1, Math.min(this.maxQuads, options.initialQuads ?? 4096));
    this.onLimit = options.onLimit;
    this.label = options.label;
    this.material = material;
    this.mesh = new Mesh3D({ material });
    this.mesh.castShadow = false;
    if ('receiveShadow' in this.mesh) this.mesh.receiveShadow = false;
    this.lastDropped = 0;
    this._warnedLimit = false;
    this._build(this.initialQuads);
  }

  _build(capacity) {
    this.capacity = capacity;
    this._active = 0;
    // All positions start at (0, 0, 0): degenerate zero-area quads draw zero pixels.
    this.data = new Float32Array(capacity * 40);
    const buffer = new Buffer({
      data: this.data,
      usage: BufferUsage.VERTEX | BufferUsage.COPY_DST,
      label: 'tsubunova-native-quads'
    });
    this.buffer = buffer;
    // indexCount is fixed at capacity for the lifetime of the geometry: Pixi's
    // Geometry treats indexCount as a plain field, and @pixi/3d draw bundles cache
    // it. Shrinking indexCount without rebuilding never changes drawElements counts,
    // which previously redrew stale quads (ghost lights). Inactive quads are instead
    // collapsed to zero area below.
    const geometry = new Geometry3D({
      attributes: {
        aPosition: { buffer, format: 'float32x3', stride: 40, offset: 0 },
        aUV: { buffer, format: 'float32x2', stride: 40, offset: 12 },
        aTnColor: { buffer, format: 'float32x3', stride: 40, offset: 20 },
        aTnProps: { buffer, format: 'float32x2', stride: 40, offset: 32 }
      },
      indices: quadIndices(capacity),
      indexCount: capacity * 6,
      dynamic: true,
      bounds3D: new Box(new Vector3(-1000, -1000, -1000), new Vector3(1000, 1000, 1000))
    });
    const old = this.geometry;
    this.geometry = geometry;
    this.mesh.geometry = geometry;
    if (old) old.destroy(true);
  }

  upload(out, startQuad, endQuad, unitScale) {
    const sourceQuads = Math.floor(out.length / 40);
    const begin = Math.max(0, Math.min(sourceQuads, Math.floor(startQuad) || 0));
    const requested = Math.max(0, Math.min(Math.floor(endQuad), sourceQuads) - begin);
    if (requested <= 0) {
      // Hide the mesh immediately; previously active slots are left behind but
      // invisible until the next upload collapses them before drawing again.
      this.lastDropped = 0;
      this.mesh.visible = false;
      this._pendingClear = true;
      return 0;
    }
    if (requested > this.capacity) {
      this._build(Math.min(this.maxQuads, Math.max(requested, this.capacity * 2)));
    }
    // Upload count is computed after any buffer resize, never from stale capacity.
    const count = Math.max(0, Math.min(this.capacity, this.maxQuads, requested));
    const dropped = requested - count;
    this.lastDropped = dropped;
    if (dropped > 0) {
      if (!this._warnedLimit) {
        this._warnedLimit = true;
        console.warn(`TsubuNova ${this.label ?? 'particle'} batch hit maxQuads hard limit (${this.maxQuads}): ${dropped} of ${requested} quads omitted.`);
      }
      this.onLimit?.({ batch: this.label, requested, uploaded: count, maxQuads: this.maxQuads, dropped });
    }
    const data = this.data;
    data.set(out.subarray(begin * 40, (begin + count) * 40));
    const s = unitScale;
    for (let v = 0; v < count * 4; v++) {
      const i = v * 10;
      const x = data[i], y = data[i + 1], z = data[i + 2];
      // TsubuNova (x, y, z) cm, ground at z=0 -> local Pixi (x, z, y) meters.
      data[i] = x * s;
      data[i + 1] = z * s;
      data[i + 2] = y * s;
    }
    // Collapse every slot from count..prevActive to a single point so all six
    // indices of each inactive quad form zero-area triangles.
    const prev = this._active;
    for (let q = count; q < prev; q++) {
      const base = q * 40;
      for (let v = 0; v < 4; v++) {
        const i = base + v * 10;
        data[i] = 0;
        data[i + 1] = 0;
        data[i + 2] = 0;
      }
    }
    this._active = count;
    this._pendingClear = false;
    this.buffer.update();
    this.mesh.visible = true;
    return count;
  }

  hide() { this.mesh.visible = false; }

  destroy() {
    this.mesh.removeFromParent();
    this.geometry.destroy(true);
    this.material.destroy();
  }
}

class NativeEffectInstance {
  constructor(runtime, entry, options = {}) {
    this.runtime = runtime;
    this.id = entry.id;
    this.effectId = entry.effectId;
    this.name = entry.name;
    this.project = entry.project;
    this.surface = entry.surfaceResolved;
    this.plan = runtime._planFor(this.project);
    this.duration = this.project.duration;
    this.time = options.time ?? 0;
    this.speed = options.speed ?? 1;
    this.loop = options.loop ?? this.project.loop ?? false;
    this.playing = options.autoPlay ?? true;
    this.unitScale = options.unitScale ?? runtime.options.unitScale ?? 0.01;
    this.maxQuads = options.maxQuads ?? runtime.options.maxQuads ?? kernelMaxQuads;
    this.initialQuads = options.initialQuads ?? runtime.options.initialQuads ?? 4096;
    this.droppedQuads = 0;
    this.opacity = options.opacity ?? 1;
    this.soundUrl = options.sound ?? entry.sound ?? null;

    const exposure = 2 ** (this.project.look?.exposure ?? 0);
    const shared = { surface: this.surface, exposure, opacity: this.opacity };
    this.solidMat = new TsubuNovaNativeParticleMaterial(shared);
    this.solidMat.alphaMode = 'opaque';
    this.solidMat.state.blend = false;
    this.solidMat.state.depthMask = true;
    this.solidMat.state.depthTest = true;
    this.solidMat.state.culling = false;
    this.underMat = new TsubuNovaNativeParticleMaterial(shared);
    this.overMat = new TsubuNovaNativeParticleMaterial(shared);

    this.anchor = new Container3D({ position: options.position ?? { x: 0, y: 0, z: 0 } });
    if (options.quaternion) this.anchor.quaternion = options.quaternion;
    this.anchor.label = `TsubuNova:${this.name}`;

    const onQuadLimit = info => {
      this.droppedQuads += info.dropped;
      (options.onQuadLimit ?? runtime.options.onQuadLimit)?.({ ...info, instance: this });
    };
    this.solid = new NativeQuadBatch(this.solidMat, { initialQuads: this.initialQuads, maxQuads: this.maxQuads, onLimit: onQuadLimit, label: 'solid' });
    this.under = new NativeQuadBatch(this.underMat, { initialQuads: this.initialQuads, maxQuads: this.maxQuads, onLimit: onQuadLimit, label: 'under' });
    this.over = new NativeQuadBatch(this.overMat, { initialQuads: this.initialQuads, maxQuads: this.maxQuads, onLimit: onQuadLimit, label: 'over' });
    this.anchor.addChild(this.solid.mesh);
    this.anchor.addChild(this.under.mesh);

    this.volumeMat = null;
    this.volumeMesh = null;
    this._plumeTextures = new Map();
    this._volumeBox = runtime._volumeBox;

    this.anchor.addChild(this.over.mesh);
    runtime.parent.addChild(this.anchor);

    this._listeners = new Set();
    this._cueListeners = new Set();
    this._audio = null;
    this._renderOrderBase = options.renderOrder ?? 0;
    this._destroyed = false;
    this._playbackVersion = 0;
    this._zeroCuePending = this.time <= 0;
    if (this.playing && options.soundAutoplay !== false) this._startSound();
  }

  get meshes() { return [this.solid.mesh, this.under.mesh, this.over.mesh, ...(this.volumeMesh ? [this.volumeMesh] : [])]; }

  onComplete(fn) { this._listeners.add(fn); return () => this._listeners.delete(fn); }
  onCue(fn) { this._cueListeners.add(fn); return () => this._cueListeners.delete(fn); }

  play(reset = false) {
    if (this._destroyed) return this;
    this._playbackVersion++;
    if (reset || this.time >= this.duration) this.seek(0);
    this.playing = true;
    this._startSound();
    return this;
  }
  pause() {
    if (!this._destroyed) {
      this._playbackVersion++;
      this.playing = false;
      this._audio?.pause();
    }
    return this;
  }
  stop() { this.pause(); this.seek(0); return this; }
  seek(seconds) {
    if (this._destroyed) return this;
    this._playbackVersion++;
    this.time = Math.max(0, Math.min(this.duration, Number(seconds) || 0));
    this._zeroCuePending = this.time <= 0;
    this.renderFrame();
    return this;
  }
  setOpacity(value) {
    this.opacity = Math.max(0, Math.min(1, value));
    this.underMat.opacity = this.opacity;
    this.overMat.opacity = this.opacity;
    this.solidMat.opacity = this.opacity;
    if (this.volumeMat) this.volumeMat.opacity = this.opacity;
    return this;
  }

  _startSound() {
    if (!this.soundUrl || typeof Audio === 'undefined') return;
    try {
      this._audio = new Audio(new URL(this.soundUrl, this.runtime.libraryUrl).href);
      this._audio.play().catch(() => {});
    } catch { this._audio = null; }
  }

  _advance(dt) {
    if (!this.playing || this._destroyed) return;
    const prev = this.time;
    let next = prev + dt * this.speed;
    const dur = this.duration;
    const looped = this.loop && next >= dur && dur > 0;
    let completed = false;
    if (this.loop && dur > 0) next = ((next % dur) + dur) % dur;
    else if (next >= dur) {
      next = dur;
      this.playing = false;
      completed = true;
    }
    // Finalize time and the rendered frame before notifying any listener.
    this.time = next;
    this.renderFrame();
    if (this._destroyed) return;

    const version = this._playbackVersion;
    const zeroCue = this._zeroCuePending;
    this._zeroCuePending = false;
    for (const m of this.project.markers ?? []) {
      const hit = (zeroCue && m.time === 0) || (looped ? (m.time > prev || m.time <= next) : (m.time > prev && m.time <= next));
      if (!hit) continue;
      const info = { id: m.cue?.id ?? m.name, name: m.name, time: m.time, instance: this };
      for (const fn of [...this._cueListeners]) {
        if (this._destroyed || this._playbackVersion !== version) return;
        fn(info);
      }
    }
    if (!completed) return;
    for (const fn of [...this._listeners]) {
      if (this._destroyed) return;
      fn(this);
    }
  }

  update(dt) {
    if (this._destroyed) return;
    if (!this.playing) { this.renderFrame(); return; }
    this._advance(dt);
  }

  renderFrame(externalField) {
    if (!this._destroyed) this.runtime._renderInstance(this, externalField);
  }

  _ensureVolume(plumeTex, detailTex) {
    if (!this.volumeMat) {
      this.volumeMat = new TsubuNovaVolumeMaterial({ plume: plumeTex, detail: detailTex, opacity: this.opacity });
      this.volumeMesh = new Mesh3D({ geometry: this._volumeBox, material: this.volumeMat });
      this.volumeMesh.castShadow = false;
      if ('receiveShadow' in this.volumeMesh) this.volumeMesh.receiveShadow = false;
      // Insert before `over` in child order (renderOrder handles draw order regardless).
      this.anchor.addChild(this.volumeMesh);
    }
    this.volumeMat.textures.plume = plumeTex;
    this.volumeMat.textures.detail = detailTex;
  }

  destroy() {
    if (this._destroyed) return;
    this._destroyed = true;
    this._playbackVersion++;
    this.playing = false;
    this._audio?.pause();
    this._listeners.clear();
    this._cueListeners.clear();
    this.solid.destroy();
    this.under.destroy();
    this.over.destroy();
    if (this.volumeMesh) this.volumeMesh.removeFromParent();
    if (this.volumeMat) this.volumeMat.destroy();
    for (const { texture } of this._plumeTextures.values()) texture.destroy(true);
    this._plumeTextures.clear();
    this.anchor.removeFromParent();
    this.runtime._instances.delete(this);
  }
}

export class TsubuNovaPixi3DNativeRuntime {
  constructor(app, view, library, modules, options = {}) {
    this.app = app;
    this.view = view;
    this.parent = options.parent ?? view.root ?? view.scene ?? app.stage;
    this.libraryUrl = options.libraryUrl ?? import.meta.url;
    this.modules = modules;
    this.options = options;
    this.effects = library.effects ?? [];
    this.unitScale = options.unitScale ?? 0.01;
    this._instances = new Set();
    this._kernels = {};
    this._setCache = new WeakMap();
    this._plans = new WeakMap();
    this._detailTextures = {};
    this._volumeBox = boxGeometry();
    this._tickerFn = null;
    this._anchorWorld = new Matrix4();
  }

  list() {
    return this.effects.map(({ id, effectId, name, project }) => ({
      id, effectId, name, duration: project.duration, layers: project.layers.length
    }));
  }

  find(ref) {
    if (typeof ref === 'number') return this.effects[ref];
    if (ref && typeof ref === 'object' && ref.project) return ref;
    return this.effects.find(e => e.id === ref || e.effectId === ref || e.name === ref);
  }

  _planFor(project) {
    let plan = this._plans.get(project);
    if (!plan) { plan = shaderPlan([project]); this._plans.set(project, plan); }
    return plan;
  }

  _kernelFor(project) {
    const high = project.look?.quality === 'high' &&
      project.layers.some(l => l.enabled && l.motion === 'volume');
    const key = high ? 'hd' : 'std';
    if (!this._kernels[key]) this._kernels[key] = createKernel(this.modules[key]);
    return this._kernels[key];
  }

  _detailTexture(kernel) {
    const high = kernel === this._kernels.hd;
    const key = high ? 'hd' : 'std';
    if (!this._detailTextures[key]) {
      const api = kernel.native;
      const bytes = new Uint8Array(api.memory.buffer, api.volumeNoise(), 32 * 32 * 32).slice();
      const source = new BufferImageSource({
        resource: bytes, width: 32, height: 32, depth: 32, format: 'r8unorm',
        alphaMode: 'no-premultiply-alpha', scaleMode: 'linear', addressMode: 'repeat'
      });
      this._detailTextures[key] = new Texture({ source });
    }
    return this._detailTextures[key];
  }

  spawn(ref, options = {}) {
    let entry = this.find(ref);
    if (!entry && ref && typeof ref === 'object' && Array.isArray(ref.layers)) {
      // Raw TsubuNova project JSON passed directly (not from the library list).
      entry = { id: ref.id ?? `custom-${Math.random().toString(36).slice(2, 8)}`, effectId: ref.id, name: ref.name ?? 'Effect', project: ref };
    }
    if (!entry) throw Error(`Unknown TsubuNova effect: ${String(ref)}. Use runtime.list() to see available ids.`);
    if (entry.surface && typeof entry.surface === 'object' && entry.surface.wgsl) {
      entry.surfaceResolved = entry.surface;
    } else {
      const surfaceIndex = entry.surfaceIndex;
      const librarySurface = runtimeSurface(this, entry, surfaceIndex);
      entry.surfaceResolved = librarySurface;
    }
    const inst = new NativeEffectInstance(this, entry, options);
    this._instances.add(inst);
    inst.renderFrame();
    return inst;
  }

  _simulate(inst) {
    const kernel = this._kernelFor(inst.project);
    if (this._setCache.get(kernel) !== inst.project) {
      kernel.set(inst.project, inst.plan);
      this._setCache.set(kernel, inst.project);
    }

    const camObj = this.view.camera;
    const camMat = camObj.getGlobalTransform ? camObj.getGlobalTransform(this._camMat ?? (this._camMat = new Matrix4())) : camObj.worldTransform;
    const ce = camMat.elements;
    const C_world = [ce[12], ce[13], ce[14]];
    const R0 = unit([ce[0], ce[1], ce[2]]);
    const F_fwd = unit([-(ce[8] || 0), -(ce[9] || 0), -(ce[10] || 1)]);
    const R_cam = unit(sub(R0, mul(F_fwd, dot(R0, F_fwd))));

    const aw = inst.anchor.getGlobalTransform(this._anchorWorld);
    const ae = aw.elements;
    const origin = [ae[12], ae[13], ae[14]];
    const a0 = unit([ae[0], ae[1], ae[2]]);
    const a1 = unit([ae[4], ae[5], ae[6]]);
    const a2 = unit([ae[8], ae[9], ae[10]]);
    const toTnDir = d => [dot(d, a0), dot(d, a2), dot(d, a1)];

    // Camera position in TN cm relative to the anchor's ground origin (0, 0, 0).
    const cRel = sub(C_world, origin);
    const camPosTn = [dot(cRel, a0) / inst.unitScale, dot(cRel, a2) / inst.unitScale, dot(cRel, a1) / inst.unitScale];
    const focusPoint = [0, 0, inst.project.focus];
    const dFocus = sub(camPosTn, focusPoint);
    const D = Math.max(1e-3, len(dFocus));
    const eye = mul(dFocus, 1 / D);
    const r0 = toTnDir(R_cam);
    const right = unit(sub(r0, mul(eye, dot(r0, eye))));
    const up = unit(cross(right, eye));

    const ortho = camObj.mode === 'orthographic';
    const persp = ortho ? 0 : 2 * Math.tan((camObj.fov ?? 50) * Math.PI / 360) / (camObj.zoom || 1);
    const size = this.view.getSize ? this.view.getSize() : { width: this.app.renderer.width, height: this.app.renderer.height };
    const w = Math.max(1, size.width || 1280), h = Math.max(1, size.height || 720);
    const aspect = w / h;
    const span = ortho ? ((camObj.orthographicSize ?? 10) * 2 / aspect / (camObj.zoom || 1)) / inst.unitScale : D * persp;

    const layers = timeline(inst.project.layers);
    const cinematicMotions = ['horizon', 'fireball', 'infall', 'gather', 'ice', 'shader', 'rock', 'volume', 'debris', 'beam'];
    const cam = {
      right, up, eye, span, perspective: persp, focus: inst.project.focus,
      // project.lod start/end are expressed in meters, D is in TN centimeters.
      aspect, height: h, distance: D * inst.unitScale,
      layers,
      look: inst.project.look,
      detailScale: inst.project.layers.find(l => l.enabled && l.motion === 'volume')?.size * 0.7,
      cinematic: layers.some(l => l.enabled && cinematicMotions.includes(l.motion))
    };

    const out = kernel.frame(inst.project.seed, inst.time, cam, undefined);
    return { cam, kernel, out, camPosTn, D, eye };
  }

  _renderInstance(inst, externalField) {
    const { cam, kernel, out, camPosTn, D, eye } = this._simulate(inst);
    const h = cam.height;
    if (cam.cinematic && !cam.batches) filterLights(out, cam, h);
    const rockQuads = cam.rockQuads ?? 0;
    const underQuads = Math.max(rockQuads, cam.underQuads ?? rockQuads);
    const totalQuads = out.length / 40;
    inst.droppedQuads = 0;
    inst.solid.upload(out, 0, Math.min(rockQuads, totalQuads), inst.unitScale);
    inst.under.upload(out, Math.min(rockQuads, totalQuads), Math.min(underQuads, totalQuads), inst.unitScale);
    inst.over.upload(out, Math.min(underQuads, totalQuads), totalQuads, inst.unitScale);

    // Keep draw order deterministic: under -> volume -> over via renderOrder
    // (alphaMode 'blend' meshes sort by renderOrder first, then back-to-front).
    const bucket = Math.round(D / 25); // 25 cm depth buckets for cross-instance sorting
    inst.under.mesh.renderOrder = inst._renderOrderBase + bucket * 4;
    inst.over.mesh.renderOrder = inst._renderOrderBase + bucket * 4 + 2;

    const slope = Math.abs(eye[0] * -0.2471 + eye[1] * -0.1224 + eye[2] * 0.9612);
    inst.solidMat.data.uSlope = slope;
    inst.underMat.data.uSlope = slope;
    inst.overMat.data.uSlope = slope;

    const field = externalField && externalField.bytes && externalField.n
      ? externalField
      : (volumetric(cam) && cam.gas?.length > 0 ? portableField(cam, kernel) : null);
    if (field) {
      const n = field.n;
      let plume = inst._plumeTextures.get(n);
      if (!plume) {
        const source = new BufferImageSource({
          resource: new Uint8Array(field.bytes), width: n, height: n, depth: n,
          format: 'rgba8unorm', alphaMode: 'no-premultiply-alpha',
          scaleMode: 'linear', addressMode: 'clamp-to-edge'
        });
        plume = { source, texture: new Texture({ source }) };
        inst._plumeTextures.set(n, plume);
      } else {
        plume.source.resource = field.bytes;
        plume.source.update();
      }
      const detailTex = this._detailTexture(kernel);
      inst._ensureVolume(plume.texture, detailTex);
      const vm = inst.volumeMat;
      vm.data.uCamGrid = [
        (camPosTn[0] - field.lower[0]) / field.cell,
        (camPosTn[1] - field.lower[1]) / field.cell,
        (camPosTn[2] - field.lower[2]) / field.cell
      ];
      vm.data.uLower = [...field.lower];
      const u = field.uniforms;
      vm.data.uPattern = [u[14], u[15], u[6], u[7]];
      vm.data.uN = n;
      vm.data.uCell = field.cell;
      vm.data.uExposure = 2 ** (inst.project.look?.exposure ?? 0);
      vm.data.uOpacity = inst.opacity;
      vm.update();

      const s = inst.unitScale, spanCm = field.cell * n;
      inst.volumeMesh.position.set(field.lower[0] * s, field.lower[2] * s, field.lower[1] * s);
      inst.volumeMesh.scale.set(spanCm * s, spanCm * s, spanCm * s);
      inst.volumeMesh.renderOrder = inst._renderOrderBase + bucket * 4 + 1;
      inst.volumeMesh.visible = true;
    } else if (inst.volumeMesh) {
      inst.volumeMesh.visible = false;
    }
  }

  update(dt) {
    for (const inst of [...this._instances]) inst.update(dt);
  }

  _startTicker() {
    if (this.options.autoUpdate === false || this._tickerFn) return;
    this._tickerFn = ticker => this.update(Math.min(0.1, (ticker.deltaMS || 16.67) / 1000));
    this.app.ticker.add(this._tickerFn);
  }

  destroy() {
    if (this._tickerFn) this.app.ticker.remove(this._tickerFn);
    this._tickerFn = null;
    for (const inst of [...this._instances]) inst.destroy();
    for (const tex of Object.values(this._detailTextures)) tex.destroy(true);
    this._detailTextures = {};
    this._volumeBox.destroy(true);
    this._kernels = {};
  }
}

function runtimeSurface(runtime, entry, surfaceIndex) {
  const shaders = runtime.surfaceShaders ?? [];
  if (typeof surfaceIndex === 'number' && shaders[surfaceIndex]) return shaders[surfaceIndex];
  if (entry.project && entry.project.layers) {
    const plan = runtime._planFor(entry.project);
    return buildNativeSurfaceShaders(plan.programs);
  }
  return buildNativeSurfaceShaders([]);
}

export async function loadTsubuNovaPixi3DNative(app, view, options = {}) {
  const { baseUrl, libraryUrl, wasmBaseUrl } = resolvePixi3DLoaderUrls(options, import.meta.url);
  // With untrustedLibrary: true the library is cut down to projects that pass
  // the editor's validator, and its surface shaders are rebuilt at spawn time.
  const { effects, surfaceShaders } = await loadPixi3DLibrary({
    ...options, libraryUrl, baseUrl, allowModuleLibrary: options.allowModuleLibrary === true,
    validateProject: validate
  });
  const library = { effects };
  const wasmUrl = name => new URL(name, wasmBaseUrl).href;
  const [stdBytes, hdBytes] = await Promise.all([
    fetch(wasmUrl('tsubunova.wasm')).then(r => {
      if (!r.ok) throw Error(`Failed to fetch TsubuNova WASM (${r.status})`);
      return r.arrayBuffer();
    }),
    fetch(wasmUrl('tsubunova-hd.wasm')).then(r => {
      if (!r.ok) throw Error(`Failed to fetch TsubuNova HD WASM (${r.status})`);
      return r.arrayBuffer();
    })
  ]);
  const [stdModule, hdModule] = await Promise.all([WebAssembly.compile(stdBytes), WebAssembly.compile(hdBytes)]);
  const runtime = new TsubuNovaPixi3DNativeRuntime(app, view, library, { std: stdModule, hd: hdModule }, {
    unitScale: 0.01, autoUpdate: true, ...options, libraryUrl
  });
  runtime.surfaceShaders = surfaceShaders;
  runtime._startTicker();
  return runtime;
}
