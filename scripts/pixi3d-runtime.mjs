// Builds the standalone PixiJS 3D runtime archive once (code + WASM + demo page).
// Per-effect data exports come from `node scripts/export.mjs --engine pixi3d`
// and share the exact same runtime/ layout (index.html + TsubuNovaLibrary.json + runtime/).
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {posix} from 'node:path';
import {fileURLToPath} from 'node:url';
import {zip,pixi3dRuntimeEntries,buildPixi3DLibraryData} from '../lib/export.mjs';
import {presets} from '../web/presets.mjs';

export function pixi3dRuntimeFiles() {
  const files=new Map();
  pixi3dRuntimeEntries(files);
  files.set('index.html',readFileSync(new URL('../pixi3d/index.html',import.meta.url)));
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
