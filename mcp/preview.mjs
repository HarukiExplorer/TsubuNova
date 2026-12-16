import {readFileSync} from 'node:fs';
import {deflateSync,crc32} from 'node:zlib';
import {kernel,camera,referenceFrame} from '../web/renderer.mjs';

const simulations=new Map();
function chunk(name,data) {
  const buf=Buffer.alloc(data.length+12);
  buf.writeUInt32BE(data.length);
  buf.write(name,4,4,'ascii');
  data.copy(buf,8);
  buf.writeUInt32BE(crc32(buf.subarray(4,-4)),buf.length-4);
  return buf;
}
export function png(width,size,scanlines,alpha=false,card,level=2) {
  const header=Buffer.alloc(13);
  header.writeUInt32BE(width);header.writeUInt32BE(size,4);
  header[8]=8;header[9]=alpha?6:2;
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),
    chunk('IDAT',deflateSync(scanlines,{level})),...(card?[chunk('tnPJ',card)]:[]),chunk('IEND',Buffer.alloc(0))]);
}
export async function getSimulation(project) {
  const high=project?.look?.quality==='high'&&project.layers.some(l=>l.enabled&&l.motion==='volume');
  const file=high?'../web/tsubunova-hd.wasm':'../web/tsubunova.wasm';
  if(!simulations.has(file)) simulations.set(file,kernel(readFileSync(new URL(file,import.meta.url))));
  return simulations.get(file);
}
export async function preview(p,{time=Math.min(.65,p.duration/2),size=512,yaw=26.36,pitch=15.47,zoom=1,distance=0}={}) {
  if(!Number.isFinite(distance)||distance<0||distance>1000) throw Error('Invalid LOD distance');
  if(time<0||time>p.duration) throw Error('time must be between 0 and '+p.duration+' seconds.');
  if(![256,384,512,768,720,1080].includes(size)) throw Error('Invalid preview size');
  const core=await getSimulation(p);
  const width=size===720||size===1080?size*16/9:size;
  const cam=camera({yaw:yaw*Math.PI/180,pitch:pitch*Math.PI/180,zoom,ortho:false},p,width,size);
  core.set(p);
  cam.distance=distance;
  const frame=core.frame(p.seed,time,cam);
  return {time,size,width,retained:core.lodCount(distance),image:png(width,size,referenceFrame(frame,cam,size,width,core))};
}
