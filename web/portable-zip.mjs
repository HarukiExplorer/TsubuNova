// A deliberately small subset of ZIP. Only fixed ASCII names, stored
// members and matching local/central headers are accepted. Nothing is ever
// extracted to a path or expanded from untrusted compressed data.
import {tr} from './i18n.mjs';
import {checksum} from './card.mjs';
import {trimFrames} from './clip.mjs';
import {recordingInfo,recordingLimit,sourceBudget,fileBudget} from './recording.mjs';

export const encoder=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true});
export const audioName=id=>'audio/'+id+'.wav';
function check(ok) {if(!ok) throw Error(tr('bundle.invalid'));}
function budget(name,limits) {
  return /^audio\/[a-f0-9]{64}\.wav$/.test(name)?fileBudget:limits.get(name)??0;
}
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
export function store(files,limits,maxBytes) {
  let total=0,recordings=0,start=0,size=0;
  const chunks=[],index=[];
  for(const [name,data] of files) {
    check(data instanceof Uint8Array&&data.length>0&&data.length<=budget(name,limits));
    if(name.startsWith('audio/')) {total+=data.length;check(++recordings<=recordingLimit&&total<=sourceBudget);}
    const {local,central}=header(name,data,start);
    chunks.push(local,data);index.push(central);
    start+=local.length+data.length;size+=central.length;
  }
  check(start+size+22<=maxBytes);
  return new Blob([...chunks,...index,footer(files.size,start,size)],{type:'application/zip'});
}
export function read(bytes,limits,maxBytes) {
  check(bytes instanceof Uint8Array&&bytes.length<=maxBytes);
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.length);
  const files=new Map(),index=[];
  let pos=0,total=0,recordings=0;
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
    const audio=name.startsWith('audio/');
    check(name.length===count&&!files.has(name)&&size<=budget(name,limits));
    if(audio) {total+=size;check(++recordings<=recordingLimit&&total<=sourceBudget);}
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
// Even a hidden layer must point inside the original recording. Check the
// resampled length before importing any files into the tab's audio rack.
export function checkCuts(project,id,bytes) {
  const {rate,frames}=recordingInfo(bytes);
  const length=Math.round(frames*48000/rate);
  for(const {sfx} of project.layers) if(sfx?.sample===id&&sfx.trim) {
    try {trimFrames(length,sfx.trim);}
    catch {throw Error(tr('sound.badTrim'));}
  }
}
