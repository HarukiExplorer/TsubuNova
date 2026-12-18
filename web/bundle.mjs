import {tr} from './i18n.mjs';
import {checksum,maxCardBytes,parseCard} from './card.mjs';
import {parseProject,validatedSnapshot} from './project.mjs';
import {serializeViews,parseViewFile,maxViewBytes} from './views.mjs';
import {trimFrames} from './clip.mjs';
import {recordingInfo,recordingLimit,sourceBudget,fileBudget} from './recording.mjs';

// A deliberately small subset of ZIP. Only our fixed ASCII names, stored
// members and matching local/central headers are accepted. Nothing is ever
// extracted to a path or expanded from untrusted compressed data.
const encoder=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true});
export const maxBundleBytes=sourceBudget+maxCardBytes+128*1024;
const projectName='project.tsubunova.json',viewsName='camera.views.json';
const audioName=id=>'audio/'+id+'.wav';
const limits=new Map([['manifest.json',4096],[projectName,65536],['preview.png',maxCardBytes],[viewsName,maxViewBytes]]);
function check(ok) {if(!ok) throw Error(tr('bundle.invalid'));}
function header(name,data,start) {
  const local=new Uint8Array(30+name.length),central=new Uint8Array(46+name.length);
  const a=new DataView(local.buffer),b=new DataView(central.buffer);
  a.setUint32(0,0x04034b50,true);
  a.setUint16(4,20,true);
  a.setUint16(12,33,true);
  a.setUint32(14,checksum(data,0,data.length),true);
  a.setUint32(18,data.length,true);
  a.setUint32(22,data.length,true);
  a.setUint16(26,name.length,true);
  local.set(encoder.encode(name),30);
  b.setUint32(0,0x02014b50,true);
  b.setUint16(4,20,true);
  central.set(local.subarray(4,30),6);
  b.setUint32(42,start,true);
  central.set(local.subarray(30),46);
  return {local,central};
}
function footer(count,start,size) {
  const bytes=new Uint8Array(22),v=new DataView(bytes.buffer);
  v.setUint32(0,0x06054b50,true);
  v.setUint16(8,count,true);v.setUint16(10,count,true);
  v.setUint32(12,size,true);v.setUint32(16,start,true);
  return bytes;
}
function store(files) {
  let start=0,size=0;
  const chunks=[],index=[];
  for(const [name,data] of files) {
    const {local,central}=header(name,data,start);
    chunks.push(local,data);index.push(central);
    start+=local.length+data.length;size+=central.length;
  }
  check(start+size+22<=maxBundleBytes);
  return new Blob([...chunks,...index,footer(files.size,start,size)],{type:'application/zip'});
}
function read(bytes) {
  check(bytes instanceof Uint8Array&&bytes.length<=maxBundleBytes);
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.length);
  const files=new Map(),index=[];
  let pos=0,total=0;
  function match(expected) {
    check(pos+expected.length<=bytes.length&&expected.every((x,i)=>bytes[pos+i]===x));
    pos+=expected.length;
  }
  while(pos+30<=bytes.length&&v.getUint32(pos,true)===0x04034b50) {
    check(files.size<limits.size+recordingLimit);
    const count=v.getUint16(pos+26,true),size=v.getUint32(pos+18,true);
    const start=pos+30+count;
    check(count>0&&count<=80&&size>0&&start+size<=bytes.length);
    const name=decoder.decode(bytes.subarray(pos+30,start));
    const audio=/^audio\/[a-f0-9]{64}\.wav$/.test(name);
    check(name.length===count&&!files.has(name)&&size<=(audio?fileBudget:limits.get(name)));
    if(audio) {total+=size;check(total<=sourceBudget);}
    const data=bytes.subarray(start,start+size);
    const {local,central}=header(name,data,pos);
    match(local);pos+=size;
    index.push(central);files.set(name,data);
  }
  const start=pos;
  for(const central of index) match(central);
  match(footer(files.size,start,pos-start));
  check(pos===bytes.length);
  return files;
}
export const recordingIds=p=>[...new Set(p.layers.map(l=>l.sfx?.sample).filter(Boolean))].sort();
function manifest(ids,views) {
  return JSON.stringify({format:'tsubunova.bundle',version:1,recordings:ids,views},null,2)+'\n';
}
// Even a hidden layer must point inside the original recording. Check the
// resampled length before importing any files into the tab's audio rack.
function checkCuts(project,id,bytes) {
  const {rate,frames}=recordingInfo(bytes);
  const length=Math.round(frames*48000/rate);
  for(const {sfx} of project.layers) if(sfx?.sample===id&&sfx.trim) {
    try {trimFrames(length,sfx.trim);}
    catch {throw Error(tr('sound.badTrim'));}
  }
}
function checkedCard(bytes,text) {
  const {project,view}=parseCard(bytes);
  check(validatedSnapshot(project)===text);
  return view;
}

export async function makeBundle(project,preview,slots,getOriginal) {
  const text=validatedSnapshot(project),ids=recordingIds(project);
  checkedCard(preview,text);
  const files=new Map([
    ['manifest.json',encoder.encode(manifest(ids,!!slots))],
    [projectName,encoder.encode(text)],['preview.png',preview]
  ]);
  if(slots) {
    const value=serializeViews(slots);
    parseViewFile(value);
    files.set(viewsName,encoder.encode(value));
  }
  let total=0;
  for(const id of ids) {
    const data=await getOriginal(id);
    check(data instanceof Uint8Array&&data.length<=fileBudget);
    total+=data.length;check(total<=sourceBudget);
    checkCuts(project,id,data);
    files.set(audioName(id),data);
  }
  return store(files);
}

export function readBundle(bytes) {
  try {
    const files=read(bytes);
    const text=decoder.decode(files.get(projectName));
    const project=parseProject(text);
    check(validatedSnapshot(project)===text);
    const view=checkedCard(files.get('preview.png'),text);
    const ids=recordingIds(project),views=files.has(viewsName)?decoder.decode(files.get(viewsName)):null;
    if(views!==null) parseViewFile(views);
    check(decoder.decode(files.get('manifest.json'))===manifest(ids,views!==null));
    check(files.size===3+ids.length+Number(views!==null));
    // The audio worker verifies all fingerprints and decodes all clips
    // before installing any of them. Never transfer the archive buffer.
    const audio=ids.map(expected=>{
      const bytes=files.get(audioName(expected));check(bytes);
      checkCuts(project,expected,bytes);
      return {expected,bytes:new Uint8Array(bytes)};
    });
    return {project,view,views,audio};
  } catch {throw Error(tr('bundle.invalid'));}
}
