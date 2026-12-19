import {formats} from './formats.mjs';
import {checksum} from './card.mjs';
import {fields,serializeProject,validate} from './project.mjs';
import {timeline} from './timing.mjs';
import {forceValues} from './forces.mjs';

export const liveName='TsubuNova.tnlive';
// Each frame is a fixed header, 34 little-endian floats per layer and CRC32.
// Never transmit text, code, filenames, shader source or raw asset data.
export const liveStride=34,liveBytes=layers=>36+4*liveStride*layers;
const {live:magic,tracked}=formats; // TNL1 and TNL2
export const receiptName='TsubuNova.tnack',receiptSize=36,liveLimit=liveBytes(24)+8;
const ack=formats.receipt; // TNA1, key, 8-byte request ID, frame CRC, receipt CRC
const asView=b=>new DataView(b.buffer,b.byteOffset,b.length);
export function receiptIdentity(bytes) {
  if(!(bytes instanceof Uint8Array)||bytes.length!==receiptSize) return null;
  const v=asView(bytes);
  return v.getUint32(0,true)===ack&&v.getUint32(32,true)===checksum(bytes,0,32)?keyString(bytes.subarray(4,20)):null;
}
export function receiptBytes(key,frame) {
  if(!(key instanceof Uint8Array)||key.length!==16) throw Error('Invalid Live Link key');
  const bytes=new Uint8Array(receiptSize),v=asView(bytes);
  v.setUint32(0,ack,true);bytes.set(key,4);
  if(frame) {
    if(liveIdentity(frame)!==keyString(key)||asView(frame).getUint32(0,true)!==tracked||
       asView(frame).getUint32(20,true)!==1) return null;
    bytes.set(frame.subarray(-12),20);
  }
  v.setUint32(32,checksum(bytes,0,32),true);
  return bytes;
}
export const keyString=id=>Array.from(id,x=>x.toString(16).padStart(2,'0')).join('');

// Only a complete Cast rig has a launch point independent of its impact.
// Use motion and links so renaming a layer or translating the editor is safe.
export function castRig({layers}) {
  const [seal,pull,core,tail,dust]=layers;
  if(seal?.motion!=='shader'||pull?.motion!=='infall'||core?.motion!=='shader'||
     tail?.motion!=='arc'||dust?.motion!=='arc') return false;
  const a=core.travel;
  if(!a||a.x>=0||a.y!==0||a.toX!==0||a.toY!==0||a.toZ!==0) return false;
  return [seal,pull].every(({travel:t})=>t&&t.x===a.x&&t.toX===a.x&&t.y===0&&
    t.toY===0&&t.z===a.z&&t.toZ===a.z&&t.lift===0)&&
    [core,tail,dust].every(l=>l.trigger===0&&l.event==='end'&&l.travel)&&
    [tail,dust].every(({travel:t})=>t.x===0&&t.y===0&&t.z===a.z&&t.toX===0&&
      t.toY===0&&t.toZ===0&&t.lift===0);
}
// Only an enabled branch linked to projectile contact is an impact.
// A miss can still have unrelated layers appended by the artist.
export function castImpact(project) {
  const {layers}=project;
  if(!castRig(project)) return false;
  return layers.some((l,i)=>{
    if(!l.enabled||i<5) return false;
    for(let n=0;n<layers.length&&l&&l.trigger>=0;n++) {
      if(l.trigger===2) return l.event==='end';
      l=layers[l.trigger];
    }
    return false;
  });
}
// Inputs determining allocation, shader selection or cached geometry need a
// new export. Resolve paths first so a linked layer can inherit motion keys.
export function liveStructure(project) {
  validate(project);
  const {audio,layers,...global}=project;
  const entries=timeline(layers).map(l=>{
    const {sfx,group,locked,color,endColor,size,glow,life,radius,height,turns,spread,
      gravity,trail,offset,delay,trigger,event,cueAt,physics,obstacle,...fixed}=l;
    return {...fixed,ribbon:trail>0,forces:!!physics,collider:physics?.collider};
  });
  const impact=castImpact(project);
  return new TextEncoder().encode(serializeProject({...global,layers:entries,cast:castRig(project),...(impact?{impact}:{})}));
}

export async function liveKey(project) {
  const digest=await crypto.subtle.digest('SHA-256',liveStructure(project));
  return new Uint8Array(digest,0,16);
}

export function liveFrame(project,id,{active=true,time=-1,request}={}) {
  validate(project);
  if(!(id instanceof Uint8Array)||id.length!==16||!Number.isFinite(time)||
    (time!==-1&&(time<0||time>project.duration))) throw Error('Invalid Live Link frame');
  const layers=timeline(project.layers);
  if(request!==undefined&&(!(request instanceof Uint8Array)||request.length!==8)) throw Error('Invalid Live Link request');
  const bytes=new Uint8Array(liveBytes(layers.length)+(request?8:0));
  const data=new DataView(bytes.buffer);
  data.setUint32(0,request?tracked:magic,true);
  bytes.set(id,4);
  data.setUint32(20,active?1:0,true);
  data.setUint32(24,layers.length,true);
  data.setFloat32(28,time,true);
  let offset=32;
  for(const l of layers) {
    const values=[...fields(l,0,project.look).slice(3,20),l.obstacle??0,
      ...(l.physics?forceValues(l.physics):Array(16).fill(0))];
    if(values.length!==liveStride) throw Error('Invalid Live Link layout');
    for(const value of values) {
      data.setFloat32(offset,value,true);
      offset+=4;
    }
  }
  if(request) {bytes.set(request,offset);offset+=8;}
  data.setUint32(offset,checksum(bytes,0,offset),true);
  return bytes;
}

export function validLiveSize(size) {
  return Number.isInteger(size)&&size>=liveBytes(1)&&size<=liveLimit&&[0,8].includes((size-36)%(4*liveStride));
}

export function inactiveFrame(previous) {
  if(!liveIdentity(previous)) throw Error('Invalid Live Link frame');
  // Always restore a v1 idle packet so older editors can open it.
  const bytes=Uint8Array.from(previous.subarray(0,liveBytes(asView(previous).getUint32(24,true))));
  const data=asView(bytes);
  data.setUint32(0,magic,true);data.setUint32(20,0,true);
  data.setUint32(bytes.length-4,checksum(bytes,0,bytes.length-4),true);
  return bytes;
}

export function liveIdentity(bytes) {
  if(!(bytes instanceof Uint8Array)||bytes.length<liveBytes(1)||bytes.length>liveLimit) return null;
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const type=view.getUint32(0,true),layers=view.getUint32(24,true);
  if((type!==magic&&type!==tracked)||layers<1||layers>24||view.getUint32(20,true)>1||
    bytes.length!==liveBytes(layers)+(type===tracked?8:0)||
    view.getUint32(bytes.length-4,true)!==checksum(bytes,0,bytes.length-4)) return null;
  return keyString(bytes.subarray(4,20));
}
