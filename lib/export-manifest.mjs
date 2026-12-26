import {formats} from '../web/formats.mjs';
import {createHash} from 'node:crypto';
import {tr} from '../web/i18n.mjs';
import {maxManifest} from '../web/export-plan.mjs';
import {version} from './version.mjs';

export {identities,planUpdate,maxManifest} from '../web/export-plan.mjs';
export const manifestName='TsubuNova.manifest.json';
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const encode=value=>Buffer.from(JSON.stringify(value,null,2)+'\n');
const format=formats.game;
const bad=()=>{throw Error(tr('identity.invalid'));};

// Only retire numbered tracks from a previous audio-enabled game export.
// Never suggest removing another file that happens to share its directory.
function audioAsset(path,base) {
  if(!Object.hasOwn(base.files,'TsubuNova.audio.json')||
     !Object.hasOwn(base.files,'Audio/CREDITS.txt')) return false;
  if(path==='TsubuNova.audio.json'||path==='Audio/CREDITS.txt') return true;
  const match=/^Audio\/Clip(0|[1-9]\d?)\.wav$/.exec(path);
  return !!match&&Number(match[1])<base.effects.length;
}

export function finishExport(files,{order,effects,engine,pipeline,base,changesOnly,levels}) {
  const hashes=Object.fromEntries([...files].map(([path,bytes])=>[path,digest(bytes)]));
  const manifest={format,version,engine,pipeline,effects,files:hashes};
  const bytes=encode(manifest);
  if(bytes.length>maxManifest) bad();
  const changed=Object.keys(hashes).filter(k=>hashes[k]!==base?.files[k]);
  const retired=Object.keys(base?.files??{}).filter(k=>!Object.hasOwn(hashes,k));
  // Report only generated caches, meshes, audio assets and Live Link templates.
  // A modified manifest must never suggest retiring an unrelated project file.
  for(const path of retired) {
    if(audioAsset(path,base)) continue;
    if(!/^(?:Meshes\/\d+-Rock-\d+\.obj|(?:Live\/\d+\/)?TsubuNova\.(?:tnlive|tnack)|(?:TsubuNova\/Bakes|Assets\/TsubuNova\/Resources\/TsubuNova|addons\/tsubunova)\/Volume\d+\.bytes)$/.test(path)) bad();
  }
  const summary={changed,retired,changesOnly,total:Object.keys(hashes).length};
  if(changesOnly) {
    for(const k of files.keys()) if(base.files[k]===hashes[k]) files.delete(k);
    files.set('TsubuNova.changes.json',encode({base:digest(encode(base)),...summary}));
  }
  files.set(manifestName,bytes);
  return {files,order,manifest,summary,...(levels?{levels}:{})};
}
