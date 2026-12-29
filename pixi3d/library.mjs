// Pure library loading and normalization helpers shared by both PixiJS 3D
// runtimes. Kept free of pixi.js / @pixi/3d imports so it runs in browsers,
// bundlers and Node tests alike.
//
// Data-only TsubuNova exports ship TsubuNovaLibrary.json; legacy .mjs library
// modules are still accepted when libraryUrl points to a .mjs file.

export function normalizePixi3DLibrary(source, { withSurfaceIndex = true } = {}) {
  const mod = Array.isArray(source) ? { effects: source } : (source ?? {});
  const list = mod.effects ?? mod.default ?? [];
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

export async function loadPixi3DLibrary(options = {}) {
  const { library, baseUrl = import.meta.url } = options;
  if (library) return normalizePixi3DLibrary(library);
  const url = new URL(options.libraryUrl ?? './TsubuNovaLibrary.json', baseUrl);
  if (url.pathname.endsWith('.json')) {
    const res = await fetch(url.href);
    if (!res.ok) throw Error(`Failed to fetch TsubuNova library JSON (${res.status}): ${url.href}`);
    return normalizePixi3DLibrary(await res.json());
  }
  return normalizePixi3DLibrary(await import(/* @vite-ignore */ url.href));
}
