import {formats} from './formats.mjs';
import {tr} from './i18n.mjs';
import {newProjects} from './part-library.mjs';
import {partCredit,shelfLimit} from './part-reuse.mjs';
import {parseProject,validatedSnapshot} from './project.mjs';
import {fileBudget,sourceBudget,recordingLimit} from './recording.mjs';
import {audioName,checkCuts,decoder,encoder,read,recordingIds,store} from './portable-zip.mjs';

const manifest='manifest.json',maxManifest=128*1024;
const projectFile=i=>'parts/'+String(i+1).padStart(2,'0')+'.tsubunova.json';
const limits=new Map([[manifest,maxManifest]]);
for(let i=0;i<shelfLimit;i++) limits.set(projectFile(i),65536);
export const packLimit=sourceBudget+shelfLimit*65536+maxManifest+16384;
const check=ok=>{if(!ok) throw Error(tr('pack.invalid'));};
const validCount=n=>Number.isInteger(n)&&n>=1&&n<=shelfLimit;
export const packRecordings=entries=>[...new Set(entries.flatMap(e=>recordingIds(e.project)))].sort();

function index(info,entries,recordings) {
  const parts=entries.map(({project,credit},i)=>({file:projectFile(i),name:project.name,
    ...(credit?{credit:partCredit(credit)}:{})}));
  return JSON.stringify({...formats.parts,info:partCredit(info),parts,recordings},null,2)+'\n';
}
async function verifyOriginal(entries,id,bytes) {
  check(bytes instanceof Uint8Array&&bytes.length<=fileBudget);
  const digest=await crypto.subtle.digest('SHA-256',bytes);
  check(Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('')===id);
  for(const {project} of entries) {
    if(recordingIds(project).includes(id)) checkCuts(project,id,bytes);
  }
}

// Explicit opt-in only. Neither the user's shelf IDs nor their personal
// labels, favorites, file names or unrelated samples enter this archive.
export async function makePartPack(entries,info,{includeAudio=false,getOriginal}={}) {
  check(Array.isArray(entries)&&validCount(entries.length)&&typeof includeAudio==='boolean');
  const projects=entries.map(e=>encoder.encode(validatedSnapshot(e.project)));
  const ids=includeAudio?packRecordings(entries):[];
  if(ids.length>recordingLimit) throw Error(tr('sound.full'));
  const files=new Map([[manifest,encoder.encode(index(info,entries,ids))]]);
  projects.forEach((bytes,i)=>files.set(projectFile(i),bytes));
  let total=0;
  for(const id of ids) {
    const bytes=await getOriginal(id);
    total+=bytes.length;
    if(total>sourceBudget) throw Error(tr('sound.full'));
    await verifyOriginal(entries,id,bytes);
    files.set(audioName(id),bytes);
  }
  return store(files,limits,packLimit);
}

export async function readPartPack(bytes) {
  try {
    const files=read(bytes,limits,packLimit);
    const text=decoder.decode(files.get(manifest));
    const {info,parts,recordings}=JSON.parse(text);
    check(Array.isArray(parts)&&validCount(parts.length)&&Array.isArray(recordings));
    check(recordings.length<=recordingLimit&&files.size===1+parts.length+recordings.length);
    const entries=parts.map(({credit},i)=>{
      const raw=decoder.decode(files.get(projectFile(i)));
      const project=parseProject(raw);
      check(validatedSnapshot(project)===raw);
      return {project,...(credit?{credit:partCredit(credit)}:{})};
    });
    const ids=packRecordings(entries);
    // Reconstruct every field, including exact names and order. No manifest
    // value is used as a file name or an instruction to resolve a URL.
    check(text===index(info,entries,recordings.length?ids:[]));
    const audio=[];
    for(const expected of recordings) {
      const original=files.get(audioName(expected));
      await verifyOriginal(entries,expected,original);
      audio.push({expected,bytes:new Uint8Array(original)});
    }
    const credit=partCredit(info);
    return {info:credit,entries:entries.map(e=>({...e,credit:e.credit??credit})),audio,referenced:ids.length};
  } catch {throw Error(tr('pack.invalid'));}
}

// The worker publishes its batch only after every recording decodes. A
// different tab can still change the shelf while the worker is busy. Undo
// newly added clips on a late storage error without removing prior links.
export async function installPartPack(pack,existing,{includeAudio=false,job,save,capacity=shelfLimit}) {
  const selected=new Set(newProjects(pack.entries.map(e=>e.project),existing,capacity));
  const entries=pack.entries.filter(e=>selected.has(e.project));
  const audio=includeAudio===true?pack.audio:[];
  const linked=audio.length?await job('import-clips',null,{audio,trackAdded:true}):[];
  try {
    await save(entries);
  } catch(e) {
    await Promise.all(linked.filter(clip=>clip.added).map(({id})=>job('forget',null,{id})));
    throw e;
  }
  return {n:entries.length,skipped:pack.entries.length-entries.length,linked:linked.length};
}
