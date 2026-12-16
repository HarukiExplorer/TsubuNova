import {tr} from '../web/i18n.mjs';
import {readFileSync} from 'node:fs';
import {camera,createKernel} from '../web/renderer.mjs';
import {portableField} from '../web/volume.mjs';
import {validate} from '../web/project.mjs';

// FLX2: little-endian dimension, frame count, duration. Per frame, one
// byte offset, lower.xyz and world extent. The payload is zero-run encoded
// RGBA8 (square-root radiance and integrated opacity), x runs fastest.
export function encodeVoxels(bytes) {
  const out=Buffer.allocUnsafe(bytes.length*1.5+4);
  let cursor=0;
  for(let i=0;i<bytes.length;) {
    const active=bytes[i+3]>0,start=i;
    do {i+=4;} while(i<bytes.length&&i-start<32767*4&&active===(bytes[i+3]>0));
    out.writeUInt16LE((i-start)/4+(active?0x8000:0),cursor);cursor+=2;
    if(active) {out.set(bytes.subarray(start,i),cursor);cursor+=i-start;}
  }
  return Buffer.from(out.subarray(0,cursor));
}
const modules=new Map();
export const needsVolume=p=>p.look&&p.look.quality!=='legacy'&&p.layers.some(l=>l.motion==='volume'&&l.enabled);
export const cacheSettings=p=>({n:p.look?.quality==='high'?64:32,fps:p.look?.quality==='low'?12:18});
export function bakeVolume(p,{n=cacheSettings(p).n,fps=cacheSettings(p).fps,maxBytes=192*1024*1024}={}) {
  if(!needsVolume(validate(p))) return null;
  if(![32,64].includes(n)||!Number.isInteger(fps)||fps<1||fps>30) throw Error(tr('render.bake'));
  const count=Math.ceil(p.duration*fps)+1;
  if(!modules.has(n)) modules.set(n,new WebAssembly.Module(readFileSync(
    new URL(n===64?'../web/tsubunova-hd.wasm':'../web/tsubunova.wasm',import.meta.url))));
  const core=createKernel(modules.get(n));
  const sim={...p,layers:p.layers.map(l=>l.motion==='volume'?l:{...l,enabled:false})};
  const cam=camera({yaw:0,pitch:0,zoom:1},sim,320,180);
  core.set(sim);
  const table=Buffer.alloc(16+count*20);
  table.write('FLX2');table.writeUInt32LE(n,4);table.writeUInt32LE(count,8);table.writeFloatLE(p.duration,12);
  const parts=[table],empty=encodeVoxels(new Uint8Array(n**3*4));
  let offset=table.length;
  for(let i=0;i<count;i++) {
    const t=p.duration*i/(count-1);
    core.frame(p.seed,t,cam);
    const field=cam.gas.length?portableField(cam,core,n):null;
    const data=field?encodeVoxels(field.bytes):empty;
    const h=16+i*20;
    table.writeUInt32LE(offset,h);
    if(field) {
      for(let k=0;k<3;k++) table.writeFloatLE(field.lower[k],h+4+k*4);
      table.writeFloatLE(field.span,h+16);
    }
    parts.push(data);offset+=data.length;
    if(offset>maxBytes) throw Error(tr('render.large'));
  }
  return Buffer.concat(parts,offset);
}
