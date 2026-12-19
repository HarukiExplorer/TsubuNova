import {formats,hasFormat} from './formats.mjs';
import {tr} from './i18n.mjs';
import {validate} from './project.mjs';
import {captureView} from './views.mjs';

// An editable card is a 1280×720 RGB preview and one private, ancillary
// PNG chunk. Never decode an imported image or trust it as an editor preview.
export const maxCardBytes=4*1024*1024;
const maxPayload=66*1024;
const signature=[137,80,78,71,13,10,26,10];
const bad=()=>{throw Error(tr('card.invalid'));};
const table=Uint32Array.from({length:256},(_,n)=>{
  for(let i=0;i<8;i++) n=(n>>>1)^((n&1)?0xedb88320:0);
  return n;
});
export function checksum(bytes,start,end) {
  let n=0xffffffff;
  for(let i=start;i<end;i++) n=table[(n^bytes[i])&255]^(n>>>8);
  return (n^0xffffffff)>>>0;
}

// The web demo uses CompressionStream and the same strict four-chunk
// layout as the desktop renderer. Never embed an imported preview image.
export function packCard({width,height,payload},compressed) {
  const utf8=new TextEncoder();
  function chunk(name,data) {
    const bytes=new Uint8Array(data.length+12);
    const view=new DataView(bytes.buffer);
    view.setUint32(0,data.length);
    bytes.set(utf8.encode(name),4);
    bytes.set(data,8);
    view.setUint32(bytes.length-4,checksum(bytes,4,bytes.length-4));
    return bytes;
  }
  const header=new Uint8Array(13),view=new DataView(header.buffer);
  view.setUint32(0,width);view.setUint32(4,height);
  header[8]=8;header[9]=2;
  return new Blob([new Uint8Array(signature),chunk('IHDR',header),chunk('IDAT',compressed),
    chunk('tnPJ',utf8.encode(payload)),chunk('IEND',new Uint8Array())],{type:'image/png'});
}

export function cardView(view,duration) {
  const slot=view&&captureView(view,view.time);
  if(!slot||slot.time>duration) throw Error(tr('card.view'));
  return slot;
}

export function parseCard(bytes) {
  if(!(bytes instanceof Uint8Array)||bytes.length>maxCardBytes||
     signature.some((b,i)=>bytes[i]!==b)) bad();
  const data=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  let offset=8,payload;
  // Cards use the exact layout emitted by the local renderer. Reject trailing
  // bytes, other chunks and duplicates. PNG editors can discard private data.
  for(const expected of ['IHDR','IDAT','tnPJ','IEND']) {
    if(bytes.length-offset<12) bad();
    const length=data.getUint32(offset);
    const end=offset+8+length;
    if(end>bytes.length-4||checksum(bytes,offset+4,end)!==data.getUint32(end)) bad();
    const type=String.fromCharCode(...bytes.subarray(offset+4,offset+8));
    if(type!==expected) bad();
    const start=offset+8;
    if(type==='IHDR') {
      if(length!==13||data.getUint32(start)!==1280||data.getUint32(start+4)!==720||
        ![8,2,0,0,0].every((v,i)=>bytes[start+8+i]===v)) bad();
    } else if(type==='tnPJ') {
      if(!length||length>maxPayload) bad();
      payload=bytes.subarray(start,end);
    } else if(type==='IDAT'&&length===0||type==='IEND'&&length!==0) bad();
    offset=end+4;
  }
  if(offset!==bytes.length) bad();
  let value;
  try {value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(payload));}
  catch {bad();}
  if(!hasFormat(value,formats.card)||
      Object.keys(value).length!==4||!value.project||!value.view) bad();
  const project=validate(value.project);
  return {project,view:cardView(value.view,project.duration)};
}
