import {tr} from './i18n.mjs';

export const maxPoints=2048,maxFaces=3072;
const maxBytes=4+6*(maxPoints+maxFaces);
const invalid=()=>{throw Error(tr('model.invalid'));};
const limits=()=>{throw Error(tr('model.limit'));};
const integer=(n,max)=>Number.isSafeInteger(n)&&n>=0&&n<=max;
const validPoint=p=>p.length===3&&p.every(n=>Number.isFinite(n)&&Math.abs(n)<=1e12);

// Compact portable geometry. Two little-endian uint16 counts, XYZ snorm16
// around the origin, then triples of uint16 vertex indices. No source paths,
// material links or other file contents are retained in a project.
export function readMesh(value) {
  if(typeof value!=='string'||value.length>4*Math.ceil(maxBytes/3)||value.length%4) invalid();
  let bytes;
  try {
    const raw=atob(value);
    if(btoa(raw)!==value) invalid();
    bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));
  } catch { invalid(); }
  if(bytes.length<4) invalid();
  const data=new DataView(bytes.buffer),points=data.getUint16(0,true),faces=data.getUint16(2,true);
  if(points<3||points>maxPoints||!faces||faces>maxFaces||4+6*(points+faces)!==bytes.length) invalid();
  const xyz=new Float32Array(points*3),ids=new Uint16Array(faces*3);
  for(let i=0;i<xyz.length;i++) {
    const x=data.getInt16(4+i*2,true);
    if(x===-32768) invalid();
    xyz[i]=x/32767;
  }
  for(let i=0;i<ids.length;i++) {
    ids[i]=data.getUint16(4+6*points+i*2,true);
    if(ids[i]>=points) invalid();
  }
  for(let i=0;i<ids.length;i+=3) {
    const a=ids[i]*3,b=ids[i+1]*3,c=ids[i+2]*3;
    const u=xyz[b]-xyz[a],v=xyz[b+1]-xyz[a+1],w=xyz[b+2]-xyz[a+2];
    const x=xyz[c]-xyz[a],y=xyz[c+1]-xyz[a+1],z=xyz[c+2]-xyz[a+2];
    if(Math.hypot(v*z-w*y,w*x-u*z,u*y-v*x)<1e-10) invalid();
  }
  return {xyz,ids,points,faces};
}

export function packMesh(vertices,indices,yUp=false) {
  if(vertices.length>maxPoints||indices.length>maxFaces*3) limits();
  if(vertices.length<3||!vertices.every(validPoint)||!indices.length||indices.length%3||
      !indices.every(i=>integer(i,vertices.length-1))) invalid();
  const pts=yUp?vertices.map(([x,y,z])=>[x,-z,y]):vertices;
  const center=[0,1,2].map(axis=>{
    const values=pts.map(p=>p[axis]);
    return (Math.min(...values)+Math.max(...values))*.5;
  });
  const relative=pts.map(p=>p.map((v,i)=>v-center[i]));
  const radius=Math.max(...relative.map(p=>Math.hypot(...p)));
  if(!(radius>1e-12)) invalid();
  const buffer=new ArrayBuffer(4+vertices.length*6+indices.length*2);
  const data=new DataView(buffer);
  data.setUint16(0,vertices.length,true);data.setUint16(2,indices.length/3,true);
  let offset=4;
  for(const p of relative) for(const n of p) {data.setInt16(offset,Math.round(n/radius*32767),true);offset+=2;}
  for(const index of indices) {data.setUint16(offset,index,true);offset+=2;}
  const value=btoa(String.fromCharCode(...new Uint8Array(buffer)));
  readMesh(value);
  return value;
}
