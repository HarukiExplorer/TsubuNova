// Builds the standalone PixiJS 3D runtime archive once (code + WASM + demo page).
// Per-effect data exports come from `node scripts/export.mjs --engine pixi3d`
// and contain TsubuNovaLibrary.json, an index.html demo page and manifest/README/license.
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {posix} from 'node:path';
import {fileURLToPath} from 'node:url';
import {zip,webModuleClosure,buildPixi3DLibraryData} from '../lib/export.mjs';
import {presets} from '../web/presets.mjs';

export function pixi3dRuntimeFiles() {
  const files=new Map();
  for(const rel of webModuleClosure())
    files.set('runtime/web/'+rel,readFileSync(new URL('../web/'+rel,import.meta.url)));
  files.set('runtime/web/offscreen.mjs',readFileSync(new URL('../pixi3d/offscreen.mjs',import.meta.url)));
  files.set('runtime/lib/pixi3d-shader.mjs',readFileSync(new URL('../lib/pixi3d-shader.mjs',import.meta.url)));
  for(const wasm of ['tsubunova.wasm','tsubunova-hd.wasm'])
    files.set('runtime/web/'+wasm,readFileSync(new URL('../web/'+wasm,import.meta.url)));
  for(const name of ['library.mjs','TsubuNovaPixi3DNative.mjs','TsubuNovaNativeMaterials.mjs',
    'TsubuNovaPixi3D.mjs','TsubuNovaPixi3DMaterial.mjs','index.html'])
    files.set(name,readFileSync(new URL('../pixi3d/'+name,import.meta.url)));
  // Bundled sample effect so the runtime demo runs out of the box before any data ZIP is loaded.
  const sample=presets[0];
  files.set('TsubuNovaLibrary.json',Buffer.from(JSON.stringify(
    buildPixi3DLibraryData([sample],[sample.name.toLowerCase().replace(/[^a-z0-9]+/g,'-')]))));
  files.set('README.txt',readFileSync(new URL('../pixi3d/INSTALL.txt',import.meta.url)));
  files.set('LICENSE.txt',readFileSync(new URL('../LICENSE',import.meta.url)));
  // Verify relative imports inside the runtime close over the archive itself.
  for(const [name,body] of files) {
    if(!name.endsWith('.mjs')) continue;
    for(const m of body.toString().matchAll(/(?:from|import)\s*\(?\s*['"](\.[^'"]+)['"]/g)) {
      const target=posix.normalize(posix.join(posix.dirname(name),m[1]));
      if(!files.has(target)) throw Error(name+' is missing runtime module '+target);
    }
  }
  return files;
}

if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1]) {
  const files=pixi3dRuntimeFiles();
  const dir=new URL('../output/',import.meta.url);
  mkdirSync(dir,{recursive:true});
  const file=new URL('TsubuNova-Pixi3D-Runtime.zip',dir);
  writeFileSync(file,zip(files,{compress:true}));
  console.log(fileURLToPath(file),files.size,'files');
}
