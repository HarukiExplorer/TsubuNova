// Pure library loading and normalization helpers shared by both PixiJS 3D
// runtimes. Kept free of pixi.js / @pixi/3d imports so it runs in browsers,
// bundlers and Node tests alike.
//
// Libraries loaded from URLs are JSON-only by default. Legacy .mjs library
// modules require the host application to explicitly pass allowModuleLibrary:
// true in trusted configuration; URL parameters must never enable it.
//
// A library the page did not ship itself, such as one named in a URL parameter,
// must be loaded with untrustedLibrary: true. It is then reduced to project
// JSON checked by the editor's own validator (see untrustedPixi3DLibrary).

const directoryUrl = value => value.endsWith('/') ? value : value + '/';
// Same grammar as web/effect-id.mjs. This file stays free of imports.
const effectIdPattern = /^[a-z][a-z0-9_-]{0,47}$/;

// An ID returned by list() must always address that entry, even if an
// earlier effect has the same display name or a legacy alias.
export function findPixi3DEffect(effects, ref) {
  if (typeof ref === 'number') return effects[ref];
  if (ref && typeof ref === 'object' && ref.project) return ref;
  return effects.find(e => e.id === ref) ??
    effects.find(e => e.effectId === ref) ??
    effects.find(e => e.name === ref);
}

// Relative libraryUrl / wasmBaseUrl values must be resolved against an absolute
// base (document.baseURI in a browser, or an explicit absolute baseUrl), never
// passed as the base argument of new URL() themselves. With no options the
// runtime file lives at <package>/runtime/<module>.mjs, so the JSON library is
// one level up at the package root and WASM files are in ./web/ next to it.
export function resolvePixi3DLoaderUrls(options = {}, moduleUrl = import.meta.url) {
  const hostBase = (typeof document !== 'undefined' && document.baseURI) ||
    (typeof location !== 'undefined' && location.href) || moduleUrl;
  const explicitBase = options.baseUrl != null ? directoryUrl(new URL(options.baseUrl, hostBase).href) : null;
  const base = explicitBase ?? hostBase;
  const moduleDir = new URL('./', moduleUrl).href;
  const libraryUrl = options.libraryUrl != null
    ? new URL(options.libraryUrl, base).href
    : explicitBase
      ? new URL('TsubuNovaLibrary.json', explicitBase).href
      : new URL('../TsubuNovaLibrary.json', moduleDir).href;
  const wasmBaseUrl = options.wasmBaseUrl != null
    ? directoryUrl(new URL(options.wasmBaseUrl, base).href)
    : new URL('./web/', moduleDir).href;
  return { baseUrl: base, libraryUrl, wasmBaseUrl };
}

export function validatePixi3DLibraryJson(source) {
  const mod = Array.isArray(source) ? { effects: source } : source;
  if (!mod || typeof mod !== 'object' || Array.isArray(mod))
    throw Error('TsubuNova library JSON must be an object with an effects array.');
  const list = mod.effects ?? mod.default;
  if (!Array.isArray(list)) throw Error('TsubuNova library JSON must contain an effects array.');
  for (const [i, row] of list.entries()) {
    if (!row || typeof row !== 'object' || Array.isArray(row))
      throw Error(`Invalid TsubuNova library effect at index ${i}.`);
    const project = row.project ?? row;
    if (!project || typeof project !== 'object' || !Array.isArray(project.layers))
      throw Error(`TsubuNova library effect at index ${i} is missing project.layers.`);
  }
  if (mod.surfaceShaders !== undefined && !Array.isArray(mod.surfaceShaders))
    throw Error('TsubuNova library surfaceShaders must be an array.');
  return mod;
}

export function normalizePixi3DLibrary(source, { withSurfaceIndex = true } = {}) {
  const unwrapped = source && !Array.isArray(source) && !source.effects &&
    source.default && typeof source.default === 'object' ? source.default : source;
  const mod = Array.isArray(unwrapped) ? { effects: unwrapped } : (unwrapped ?? {});
  const list = Array.isArray(mod.effects) ? mod.effects : (Array.isArray(mod.default) ? mod.default : []);
  const surfaceShaders = mod.surfaceShaders ?? [];
  const effects = list.map((row, i) => {
    const project = row.project ?? row;
    let surface;
    if (withSurfaceIndex && typeof row.surface === 'number') surface = surfaceShaders[row.surface];
    else if (row.surface && typeof row.surface === 'object') surface = row.surface;
    return {
      ...row,
      id: row.id ?? project.effectId ?? `fx-${i}`,
      effectId: row.effectId ?? row.id ?? `fx-${i}`,
      name: row.name ?? project.name ?? `Effect ${i + 1}`,
      project,
      ...(surface ? { surface } : {})
    };
  });
  return { effects, surfaceShaders };
}

// Keeps only what the project validator accepted. The label and IDs come from
// the checked project. Everything else a row can carry is dropped: display
// names outside the project, precompiled shader source, sound links and unknown
// fields. The runtimes rebuild surface shaders from the project itself.
export function untrustedPixi3DLibrary(source, validateProject) {
  if (typeof validateProject !== 'function')
    throw Error('An untrusted TsubuNova library needs the project validator.');
  const mod = validatePixi3DLibraryJson(source);
  const effects = (mod.effects ?? mod.default).map((row, i) => {
    let project;
    try {
      project = validateProject(row.project ?? row);
    } catch (error) {
      throw Error(`TsubuNova library effect at index ${i} is not a valid project: ${error?.message ?? error}`);
    }
    const id = [row.effectId, row.id, project.effectId]
      .find(value => typeof value === 'string' && effectIdPattern.test(value)) ?? `fx-${i}`;
    return { id, effectId: id, name: project.name, duration: project.duration, project };
  });
  return { effects, surfaceShaders: [] };
}

export async function loadPixi3DLibrary(options = {}) {
  const { library, baseUrl = import.meta.url } = options;
  const untrusted = options.untrustedLibrary === true;
  if (untrusted && typeof options.validateProject !== 'function')
    throw Error('An untrusted TsubuNova library needs the project validator.');
  if (library) {
    return untrusted ? untrustedPixi3DLibrary(library, options.validateProject) : normalizePixi3DLibrary(library);
  }
  const url = new URL(options.libraryUrl ?? './TsubuNovaLibrary.json', baseUrl);
  if (!['http:', 'https:', 'file:'].includes(url.protocol))
    throw Error(`Unsupported TsubuNova library URL protocol: ${url.protocol}`);
  if (!untrusted && options.allowModuleLibrary === true && url.pathname.endsWith('.mjs')) {
    return normalizePixi3DLibrary(await import(/* @vite-ignore */ url.href));
  }
  const res = await fetch(url.href, { headers: { accept: 'application/json' } });
  if (!res.ok) throw Error(`Failed to fetch TsubuNova library JSON (${res.status}): ${url.href}`);
  let data;
  try {
    data = await res.json();
  } catch {
    throw Error(`Library URL did not return valid JSON: ${url.href}`);
  }
  if (untrusted) return untrustedPixi3DLibrary(data, options.validateProject);
  return normalizePixi3DLibrary(validatePixi3DLibraryJson(data));
}
