import {tr} from './i18n.mjs';
import {maxPoints,maxFaces,packMesh} from './geometry.mjs';

export const modelBytes=4*1024*1024;
const invalid=()=>{throw Error(tr('model.invalid'));};
const limits=()=>{throw Error(tr('model.limit'));};
const unsupported=()=>{throw Error(tr('model.unsupported'));};
const utf8=new TextDecoder('utf-8',{fatal:true});
const int=(n,max=Number.MAX_SAFE_INTEGER)=>{
  if(!Number.isSafeInteger(n)||n<0||n>max) invalid();
  return n;
};
function obj(data) {
  const vertices=[],indices=[];
  for(const line of utf8.decode(data).split(/\r\n?|\n/)) {
    if(line.length>16384) invalid();
    const [tag,...items]=line.split('#',1)[0].trim().split(/\s+/);
    if(tag==='v') {
      if(vertices.length>=maxPoints) limits();
      vertices.push(items.slice(0,3).map(Number));
    }
    if(tag==='f') {
      if(items.length<3) invalid();
      if(indices.length+3*(items.length-2)>3*maxFaces) limits();
      const face=items.map(item=>{
        const raw=item.split('/',1)[0];
        if(!/^[+-]?\d+$/.test(raw)||Number(raw)===0) invalid();
        const index=Number(raw);
        return int(index<0?vertices.length+index:index-1,vertices.length-1);
      });
      // OBJ faces must be triangles or convex polygons.
      for(let k=2;k<face.length;k++) indices.push(face[0],face[k-1],face[k]);
    }
  }
  return {vertices,indices};
}

const unit=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
function matrix(node) {
  const values=(v,n)=>{
    if(!Array.isArray(v)||v.length!==n||!v.every(Number.isFinite)) invalid();
    return v;
  };
  if(node.matrix!==undefined) {
    if(node.scale||node.rotation||node.translation) invalid();
    const m=values(node.matrix,16);
    if(m[3]||m[7]||m[11]||m[15]!==1) invalid();
    return m;
  }
  const [x,y,z,w]=values(node.rotation??[0,0,0,1],4);
  if(Math.abs(Math.hypot(x,y,z,w)-1)>.001) invalid();
  const [a,b,c]=values(node.scale??[1,1,1],3);
  return [
    (1-2*(y*y+z*z))*a,2*(x*y+w*z)*a,2*(x*z-w*y)*a,0,
    2*(x*y-w*z)*b,(1-2*(x*x+z*z))*b,2*(y*z+w*x)*b,0,
    2*(x*z+w*y)*c,2*(y*z-w*x)*c,(1-2*(x*x+y*y))*c,0,
    ...values(node.translation??[0,0,0],3),1
  ];
}
const mult=(a,b)=>b.map((_,i)=>{
  const row=i%4,offset=i-row;
  return a[row]*b[offset]+a[row+4]*b[offset+1]+a[row+8]*b[offset+2]+a[row+12]*b[offset+3];
});
function flipped(m) {
  return m[0]*(m[5]*m[10]-m[6]*m[9])-m[4]*(m[1]*m[10]-m[2]*m[9])+m[8]*(m[1]*m[6]-m[2]*m[5])<0;
}

function glb(buffer) {
  const file=new DataView(buffer),u32=offset=>file.getUint32(offset,true);
  if(file.byteLength<28||u32(0)!==0x46546c67||u32(4)!==2||u32(8)!==buffer.byteLength||u32(16)!==0x4e4f534a) invalid();
  const jsonSize=u32(12),bin=20+jsonSize;
  if(jsonSize%4||bin+8>buffer.byteLength||u32(bin+4)!==0x004e4942||u32(bin)%4||bin+8+u32(bin)!==buffer.byteLength) invalid();
  const doc=JSON.parse(utf8.decode(new Uint8Array(buffer,20,jsonSize)));
  if(doc.asset?.version!=='2.0'||doc.extensionsRequired?.length||doc.buffers?.length!==1||
    doc.buffers[0].uri!==undefined||doc.animations?.length||doc.skins?.length) unsupported();
  const size=int(doc.buffers[0].byteLength,u32(bin));
  if(u32(bin)-size>3) invalid();
  const data=new DataView(buffer,bin+8,size);
  const array=(items,max)=>{
    if(!Array.isArray(items)||items.length>max) invalid();
    return items;
  };
  const get=(items,index)=>array(items,8192)[int(index,items.length-1)];
  // Only embedded, non-sparse triangle primitives. Read only POSITION and
  // indices. No image, materials, extension handlers or external I/O.
  function accessor(index,position) {
    const a=get(doc.accessors,index),view=get(doc.bufferViews,a.bufferView);
    if(a.sparse||a.normalized||view.buffer!==0||view.extensions?.EXT_meshopt_compression) unsupported();
    const type=a.componentType;
    if(position?(a.type!=='VEC3'||type!==5126):(a.type!=='SCALAR'||![5121,5123,5125].includes(type))) unsupported();
    const bytes=type===5121?1:type===5123?2:4,step=position?12:bytes;
    const count=int(a.count),start=int(view.byteOffset??0,size),length=int(view.byteLength,size);
    const offset=int(a.byteOffset??0,length),stride=int(view.byteStride??step,252);
    if(count>(position?maxPoints:3*maxFaces)) limits();
    if(!count||start+length>size||stride<step||stride%bytes||(!position&&view.byteStride!==undefined)||
       offset%bytes||(start+offset)%bytes||offset+stride*(count-1)+step>length) invalid();
    return Array.from({length:count},(_,i)=>{
      const at=start+offset+stride*i;
      if(position) return [data.getFloat32(at,true),data.getFloat32(at+4,true),data.getFloat32(at+8,true)];
      return bytes===4?data.getUint32(at,true):bytes===2?data.getUint16(at,true):data.getUint8(at);
    });
  }
  const vertices=[],indices=[],visited=new Set();
  function add(mesh,m) {
    if(mesh.weights) unsupported();
    for(const part of array(mesh.primitives,maxFaces)) {
      if((part.mode??4)!==4||part.targets||part.extensions?.KHR_draco_mesh_compression) unsupported();
      const pts=accessor(part.attributes.POSITION,true),start=vertices.length;
      const ids=part.indices===undefined?pts.map((_,i)=>i):accessor(part.indices,false);
      if(start+pts.length>maxPoints||indices.length+ids.length>3*maxFaces) limits();
      if(!ids.length||ids.length%3) invalid();
      for(const [x,y,z] of pts) vertices.push([0,1,2].map(i=>m[i]*x+m[i+4]*y+m[i+8]*z+m[i+12]));
      const reverse=flipped(m);
      for(let i=0;i<ids.length;i+=3) for(const j of reverse?[0,2,1]:[0,1,2]) indices.push(start+int(ids[i+j],pts.length-1));
    }
  }
  function visit(id,parent,depth) {
    if(depth>64||visited.size>=1024||visited.has(id)) invalid();
    const node=get(doc.nodes,id);
    visited.add(id);
    if(node.skin!==undefined||node.extensions?.EXT_mesh_gpu_instancing) unsupported();
    const local=mult(parent,matrix(node));
    if(!local.every(Number.isFinite)) invalid();
    if(node.mesh!==undefined) add(get(doc.meshes,node.mesh),local);
    for(const child of array(node.children??[],1024)) visit(child,local,depth+1);
  }
  if(doc.scenes?.length) {
    const scene=get(doc.scenes,doc.scene??0);
    for(const root of array(scene.nodes,1024)) visit(root,unit,0);
  } else if(!doc.nodes?.length&&doc.meshes?.length===1) add(doc.meshes[0],unit);
  else unsupported();
  return {vertices,indices};
}

export function importModel(buffer,format,yUp=format==='glb') {
  if(!(buffer instanceof ArrayBuffer)||buffer.byteLength>modelBytes) limits();
  if(!['obj','glb'].includes(format)) unsupported();
  try {
    const {vertices,indices}=format==='obj'?obj(buffer):glb(buffer);
    return packMesh(vertices,indices,yUp);
  } catch(e) {
    if(e.message===tr('model.limit')||e.message===tr('model.unsupported')) throw e;
    invalid();
  }
}
