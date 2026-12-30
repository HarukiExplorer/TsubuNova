// TsubuNova runtime for PixiJS 3D (@pixi/3d).
// Keeps TsubuNova's official WASM simulation and optics/volume rendering intact and
// places each rendered frame on a view-aligned 3D Mesh3D inside View3D. Every frame
// the WASM simulation and camera projection are evaluated for the current Pixi3D
// camera pose, so orbiting or moving the camera produces true 3D perspective changes.
import { Texture, CanvasSource } from 'pixi.js';
import { Container3D, Mesh3D, PlaneGeometry } from '@pixi/3d';
import { createKernel } from './runtime/web/renderer.mjs';
import { validate } from './runtime/web/project.mjs';
import { createOffscreenRenderer } from './runtime/web/offscreen.mjs';
import { TsubuNovaPixi3DMaterial } from './TsubuNovaPixi3DMaterial.mjs';
import { findPixi3DEffect, loadPixi3DLibrary, resolvePixi3DLoaderUrls } from './library.mjs';
import { previewBounds } from './framing.mjs';

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const len = a => Math.hypot(a[0], a[1], a[2]);
const unit = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

// Inverse of an affine column-major 4x4 matrix.
function invertAffine(e) {
  const a00 = e[0], a01 = e[4], a02 = e[8];
  const a10 = e[1], a11 = e[5], a12 = e[9];
  const a20 = e[2], a21 = e[6], a22 = e[10];
  const b01 = a22 * a11 - a12 * a21;
  const b11 = -a22 * a10 + a12 * a20;
  const b21 = a21 * a10 - a11 * a20;
  let det = a00 * b01 + a01 * b11 + a02 * b21;
  det = det ? 1 / det : 0;
  const i00 = b01 * det, i01 = (-a22 * a01 + a02 * a21) * det, i02 = (a12 * a01 - a02 * a11) * det;
  const i10 = b11 * det, i11 = (a22 * a00 - a02 * a20) * det, i12 = (-a12 * a00 + a02 * a10) * det;
  const i20 = b21 * det, i21 = (-a21 * a00 + a01 * a20) * det, i22 = (a11 * a00 - a01 * a10) * det;
  const tx = e[12], ty = e[13], tz = e[14];
  const itx = -(i00 * tx + i01 * ty + i02 * tz);
  const ity = -(i10 * tx + i11 * ty + i12 * tz);
  const itz = -(i20 * tx + i21 * ty + i22 * tz);
  return [
    i00, i10, i20, 0,
    i01, i11, i21, 0,
    i02, i12, i22, 0,
    itx, ity, itz, 1
  ];
}
function applyPoint(e, p) {
  return [
    e[0] * p[0] + e[4] * p[1] + e[8] * p[2] + e[12],
    e[1] * p[0] + e[5] * p[1] + e[9] * p[2] + e[13],
    e[2] * p[0] + e[6] * p[1] + e[10] * p[2] + e[14]
  ];
}
function applyDir(e, d) {
  return [
    e[0] * d[0] + e[4] * d[1] + e[8] * d[2],
    e[1] * d[0] + e[5] * d[1] + e[9] * d[2],
    e[2] * d[0] + e[6] * d[1] + e[10] * d[2]
  ];
}

// Quaternion from orthonormal basis columns X, Y, Z (column-major 3x3).
function quatFromBasis(X, Y, Z) {
  const r00 = X[0], r01 = Y[0], r02 = Z[0];
  const r10 = X[1], r11 = Y[1], r12 = Z[1];
  const r20 = X[2], r21 = Y[2], r22 = Z[2];
  const trace = r00 + r11 + r22;
  if (trace > 0) {
    const s = 0.5 / Math.sqrt(trace + 1.0);
    return { x: (r21 - r12) * s, y: (r02 - r20) * s, z: (r10 - r01) * s, w: 0.25 / s };
  }
  if (r00 > r11 && r00 > r22) {
    const s = 2.0 * Math.sqrt(1.0 + r00 - r11 - r22);
    return { x: 0.25 * s, y: (r01 + r10) / s, z: (r02 + r20) / s, w: (r21 - r12) / s };
  }
  if (r11 > r22) {
    const s = 2.0 * Math.sqrt(1.0 + r11 - r00 - r22);
    return { x: (r01 + r10) / s, y: 0.25 * s, z: (r12 + r21) / s, w: (r02 - r20) / s };
  }
  const s = 2.0 * Math.sqrt(1.0 + r22 - r00 - r11);
  return { x: (r02 + r20) / s, y: (r12 + r21) / s, z: 0.25 * s, w: (r10 - r01) / s };
}

let sharedQuadGeometry = null;
function quadGeometry() {
  return sharedQuadGeometry ??= new PlaneGeometry({ width: 1, height: 1, flipV: true });
}

// Coordinate bridge between TsubuNova (left-handed numeric basis, Z-up, cm) and
// PixiJS 3D (right-handed Y-up world, meters). Maps TN (x, y, z) to root-local
// (x, z, y) * unitScale so screen-right and screen-up stay aligned.
function makeAnchorBasis(anchor, unitScale) {
  const pos = anchor.getGlobalPosition();
  const origin = [pos.x, pos.y, pos.z];
  anchor.getGlobalTransform();
  const e = anchor.worldTransform.elements;
  const a0 = unit(e ? [e[0], e[1], e[2]] : [1, 0, 0]);
  const a1 = unit(e ? [e[4], e[5], e[6]] : [0, 1, 0]);
  const a2 = unit(e ? [e[8], e[9], e[10]] : [0, 0, 1]);
  const toWorldOffset = ([x, y, z], scale = unitScale) =>
    add(add(mul(a0, x * scale), mul(a2, y * scale)), mul(a1, z * scale));
  const toTnCm = dWorld => [dot(dWorld, a0) / unitScale, dot(dWorld, a2) / unitScale, dot(dWorld, a1) / unitScale];
  const toTnDir = dWorld => [dot(dWorld, a0), dot(dWorld, a2), dot(dWorld, a1)];
  return { origin, toWorldOffset, toTnCm, toTnDir };
}

class TsubuNovaEffectInstance {
  constructor(runtime, entry, options = {}) {
    this.runtime = runtime;
    this.id = entry.id;
    this.name = entry.name;
    this.project = entry.project;
    this.bounds = options.autoFrame ? previewBounds(this.project) : null;
    this.effectId = entry.effectId;
    this.duration = this.project.duration;
    this.time = options.time ?? 0;
    this.speed = options.speed ?? 1;
    this.loop = options.loop ?? this.project.loop ?? false;
    this.playing = options.autoPlay ?? true;
    this.soundUrl = options.sound ?? entry.sound ?? null;

    this.unitScale = options.unitScale ?? runtime.options.unitScale ?? 0.01;
    this.resolution = options.resolution ?? runtime.options.resolution ?? 960;
    const size = runtime.view.getSize();
    const aspect = size.width > 0 && size.height > 0 ? size.width / size.height : 16 / 9;
    this.texWidth = Math.max(128, Math.round(this.resolution));
    this.texHeight = Math.max(72, Math.round(this.texWidth / aspect));

    this.copyCanvas = document.createElement('canvas');
    this.copyCanvas.width = this.texWidth;
    this.copyCanvas.height = this.texHeight;
    this.ctx2d = this.copyCanvas.getContext('2d', { alpha: true });
    this.ctx2d.globalCompositeOperation = 'copy';
    this.source = new CanvasSource({
      resource: this.copyCanvas, alphaMode: 'premultiply-alpha-on-upload', scaleMode: 'linear'
    });
    this.texture = new Texture({ source: this.source });
    this.material = new TsubuNovaPixi3DMaterial({
      texture: this.texture, opacity: options.opacity ?? 1, depthTest: options.depthTest ?? false
    });
    this.mesh = new Mesh3D({ geometry: quadGeometry(), material: this.material });
    this.mesh.castShadow = false;
    this.mesh.renderOrder = options.renderOrder ?? 0;

    this.anchor = new Container3D({
      position: options.position ?? { x: 0, y: 0, z: 0 }
    });
    if (options.quaternion) this.anchor.quaternion = options.quaternion;
    else if (options.rotation) this.anchor.rotation = options.rotation;

    this.anchor.addChild(this.mesh);
    runtime.view.root.addChild(this.anchor);
    this._listeners = new Set();
    this._cueListeners = new Set();
    this._audio = null;
    this._destroyed = false;
    this._playbackVersion = 0;
    this._zeroCuePending = this.time <= 0;
    if (this.playing && options.soundAutoplay !== false) this._startSound();
  }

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
  setOpacity(value) { this.material.opacity = value; return this; }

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
    // Cue markers crossed during this tick, plus time-zero markers once per start/restart.
    const markers = this.project.markers ?? [];
    for (const m of markers) {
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

  renderFrame() {
    if (this._destroyed) return;
    const runtime = this.runtime;
    runtime._renderInstance(this);
  }

  update(dt) {
    if (this._destroyed) return;
    if (!this.playing) { this.renderFrame(); return; }
    this._advance(dt);
  }

  destroy() {
    if (this._destroyed) return;
    this._destroyed = true;
    this._playbackVersion++;
    this.playing = false;
    this._audio?.pause();
    this._listeners.clear();
    this._cueListeners.clear();
    this.mesh.removeFromParent();
    this.anchor.removeFromParent();
    this.material.destroy();
    this.texture.destroy(true);
    this.runtime._instances.delete(this);
  }
}

class TsubuNovaPipeline {
  constructor(core, createOffscreen) {
    this.core = core;
    this.offscreen = createOffscreen(core);
  }
}

export class TsubuNovaPixi3DRuntime {
  constructor(app, view, library, modules, options = {}) {
    this.app = app;
    this.view = view;
    this.library = library;
    this.libraryUrl = options.libraryUrl;
    this.modules = modules;
    this.options = options;
    this.effects = library.effects ?? [];
    this._instances = new Set();
    this._pipelines = {};
    this._tickerFn = null;
    this.unitQuad = quadGeometry();
  }

  list() {
    return this.effects.map(({ id, effectId, name, project }) => ({
      id, effectId, name, duration: project.duration, layers: project.layers.length
    }));
  }

  find(ref) {
    return findPixi3DEffect(this.effects, ref);
  }

  spawn(ref, options = {}) {
    const entry = this.find(ref);
    if (!entry) throw Error(`Unknown TsubuNova effect: ${String(ref)}. Use runtime.list() to see available ids.`);
    const inst = new TsubuNovaEffectInstance(this, entry, options);
    this._instances.add(inst);
    inst.renderFrame();
    return inst;
  }

  _pipelineFor(project) {
    const high = project.look?.quality === 'high' &&
      project.layers.some(l => l.enabled && l.motion === 'volume');
    const key = high ? 'hd' : 'std';
    if (!this._pipelines[key]) {
      const core = createKernel(this.modules[key]);
      this._pipelines[key] = new TsubuNovaPipeline(core, createOffscreenRenderer);
    }
    return this._pipelines[key];
  }

  _renderInstance(inst) {
    const cam = this.view.camera;
    cam.getGlobalPosition();
    const ce = cam.worldTransform.elements;
    const C_world = [ce[12], ce[13], ce[14]];
    const R0 = unit([ce[0], ce[1], ce[2]]);
    const F_fwd = unit([-(ce[8] || 0), -(ce[9] || 0), -(ce[10] || 1)]);
    const R_cam = unit(sub(R0, mul(F_fwd, dot(R0, F_fwd))));
    const U_cam = unit(cross(R_cam, F_fwd));

    const ab = makeAnchorBasis(inst.anchor, inst.unitScale);
    // The texture projection and its quad must share the camera's center.
    const focusPoint = inst.bounds?.center ?? [0, 0, inst.project.focus];
    const focusWorld = add(ab.origin, ab.toWorldOffset(focusPoint, inst.unitScale));

    const dTn = ab.toTnCm(sub(C_world, focusWorld));
    const D = Math.max(1e-4, len(dTn));
    const eye = mul(dTn, 1 / D);
    const r0 = ab.toTnDir(R_cam);
    const right = unit(sub(r0, mul(eye, dot(r0, eye))));
    const up = unit(cross(right, eye));

    const ortho = cam.mode === 'orthographic';
    const persp = ortho ? 0 : 2 * Math.tan((cam.fov ?? 50) * Math.PI / 360) / (cam.zoom || 1);
    const span = ortho
      ? ((cam.orthographicSize ?? 10) * 2 / (cam.zoom || 1)) / inst.unitScale
      : D * persp;

    const pipeline = this._pipelineFor(inst.project);
    const { canvas, aspect } = pipeline.offscreen.render(
      inst.project, inst.time,
      { right, up, eye, span, perspective: persp, focus: focusPoint[2], distance: D * inst.unitScale,
        placement: inst.bounds ? { center: [focusPoint[0], focusPoint[1], 0] } : undefined },
      inst.texWidth, inst.texHeight
    );

    // Copy premultiplied pixels into the instance's own texture canvas.
    if (canvas.width !== inst.copyCanvas.width || canvas.height !== inst.copyCanvas.height) {
      inst.copyCanvas.width = canvas.width;
      inst.copyCanvas.height = canvas.height;
    }
    inst.ctx2d.drawImage(canvas, 0, 0);
    inst.source.update();

    // Place the quad in the focus plane facing the camera, sized so 1 cm in
    // TsubuNova maps to unitScale meters on the quad.
    const H = span * inst.unitScale;
    const W = H * aspect;
    const Zq = unit(cross(R_cam, U_cam)); // local +Z toward viewer
    const localMat = inst.anchor.getGlobalTransform();
    const inv = invertAffine(localMat.elements);

    const localCenter = applyPoint(inv, focusWorld);
    // Convert desired world basis vectors into anchor-local space, then remove
    // anchor scale so scale carries only the quad dimensions.
    const lx = applyDir(inv, R_cam);
    const ly = applyDir(inv, U_cam);
    const lz = applyDir(inv, Zq);
    const sx = Math.hypot(inv[0], inv[1], inv[2]) || 1;
    const sy = Math.hypot(inv[4], inv[5], inv[6]) || 1;
    const sz = Math.hypot(inv[8], inv[9], inv[10]) || 1;
    inst.mesh.position.set(localCenter[0], localCenter[1], localCenter[2]);
    inst.mesh.quaternion = quatFromBasis(unit(lx), unit(ly), unit(lz));
    inst.mesh.scale.set(W / sx, H / sy, 1 / sz);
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
    for (const p of Object.values(this._pipelines)) p.offscreen.dispose();
    this._pipelines = {};
  }
}

// Load a TsubuNova PixiJS 3D export package into an existing Pixi Application and View3D.
// Usage:
//   import { Application } from 'pixi.js';
//   import { View3D } from '@pixi/3d';
//   import { loadTsubuNovaPixi3D } from './TsubuNovaPixi3D.mjs';
//   const app = new Application(); await app.init({ resizeTo: window });
//   const view = new View3D({ autoResize: true }); app.stage.addChild(view);
//   const fx = await loadTsubuNovaPixi3D(app, view);
//   fx.spawn(fx.list()[0].id, { position: { x: 0, y: 0, z: 0 }, loop: true });
export async function loadTsubuNovaPixi3D(app, view, options = {}) {
  const { baseUrl, libraryUrl, wasmBaseUrl } = resolvePixi3DLoaderUrls(options, import.meta.url);
  const { effects } = await loadPixi3DLibrary({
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
  const runtime = new TsubuNovaPixi3DRuntime(app, view, library, { std: stdModule, hd: hdModule }, {
    unitScale: 0.01, resolution: 960, autoUpdate: true, ...options, libraryUrl
  });
  runtime._startTicker();
  return runtime;
}
