import {checksum} from './card.mjs';
import {fields,serializeProject,validate} from './project.mjs';
import {timeline} from './timing.mjs';
import {forceValues} from './forces.mjs';

export const liveName='TsubuNova.tnlive';
// Each frame is a fixed header, 34 little-endian floats per layer and CRC32.
// Never transmit text, code, filenames, shader source or raw asset data.
export const liveStride=34,liveBytes=layers=>36+4*liveStride*layers;
const magic=0x314c4e54; // TNL1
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
  return new TextEncoder().encode(serializeProject({...global,layers:entries,cast:castRig(project)}));
}

export async function liveKey(project) {
  const digest=await crypto.subtle.digest('SHA-256',liveStructure(project));
  return new Uint8Array(digest,0,16);
}

export function liveFrame(project,id,{active=true,time=-1}={}) {
  validate(project);
  if(!(id instanceof Uint8Array)||id.length!==16||!Number.isFinite(time)||
    (time!==-1&&(time<0||time>project.duration))) throw Error('Invalid Live Link frame');
  const layers=timeline(project.layers);
  const bytes=new Uint8Array(liveBytes(layers.length));
  const data=new DataView(bytes.buffer);
  data.setUint32(0,magic,true);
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
  data.setUint32(offset,checksum(bytes,0,offset),true);
  return bytes;
}

export function liveIdentity(bytes) {
  if(!(bytes instanceof Uint8Array)||bytes.length<liveBytes(1)||bytes.length>liveBytes(24)) return null;
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  if(view.getUint32(0,true)!==magic||view.getUint32(20,true)>1||
    bytes.length!==liveBytes(view.getUint32(24,true))||
    view.getUint32(bytes.length-4,true)!==checksum(bytes,0,bytes.length-4)) return null;
  return keyString(bytes.subarray(4,20));
}
