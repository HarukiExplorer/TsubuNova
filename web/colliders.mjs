import {readMesh} from './geometry.mjs';
import {tr} from './i18n.mjs';

const axis=[-1000,1000,.5,'cm'],angle=[-180,180,.5,'°'];
export const colliderLimits={x:axis,y:axis,z:axis,size:[1,1000,.5,'cm'],yaw:angle,pitch:angle,roll:angle};
export const colliderDefaults={x:0,y:0,z:0,size:100,yaw:0,pitch:0,roll:0};
export const faceBudget=4096;
const plane={points:4,faces:2,xyz:[0,-1,-1,0,1,-1,0,1,1,0,-1,1],ids:[0,1,2,0,2,3]};
const decoded=new Map();

function geometry(c) {
  if(c.kind==='wall'&&c.mesh===undefined) return plane;
  if(c.kind!=='mesh'||typeof c.mesh!=='string') throw Error(tr('collider.invalid'));
  let shape=decoded.get(c.mesh);
  if(!shape) {
    shape=readMesh(c.mesh);
    if(decoded.size>=8) decoded.delete(decoded.keys().next().value);
    decoded.set(c.mesh,shape);
  }
  return shape;
}

export function validateColliders(layers) {
  let count=0,work=0;
  for(const {physics,count:particles} of layers) {
    const c=physics?.collider;
    if(!c) continue;
    const n=geometry(c).faces;
    count+=n;
    // Bound worst-case work for overlapping triangles, even if no subtree is skipped.
    work+=particles*n;
    if(work>524288) throw Error(tr('collider.work'));
    if(count>faceBudget) throw Error(tr('collider.budget'));
  }
}

// Scene objects are stationary in Z-up effect space. Rotate around X, Y,
// then Z before translating. Guide lines use the exact simulation vertices.
export function collisionShape(c) {
  const {x,y,z,size,yaw,pitch,roll}={...colliderDefaults,...c};
  const [a,b,d]=[roll,pitch,yaw].map(v=>v*Math.PI/180);
  const sa=Math.sin(a),ca=Math.cos(a),sb=Math.sin(b),cb=Math.cos(b),sd=Math.sin(d),cd=Math.cos(d);
  const {xyz,points,faces,ids}=geometry(c),position=new Float32Array(xyz.length);
  for(let i=0;i<xyz.length;i+=3) {
    const u=xyz[i],v=xyz[i+1]*ca-xyz[i+2]*sa,w=xyz[i+1]*sa+xyz[i+2]*ca;
    const r=u*cb+w*sb;
    position[i]=x+size*(r*cd-v*sd);
    position[i+1]=y+size*(r*sd+v*cd);
    position[i+2]=z+size*(w*cb-u*sb);
  }
  return {points,faces,ids,position};
}

// Build a stackless, median-split BVH once. Each 8-word node holds its
// bounds, next subtree offset, and a leaf count. Leaves contain triangle
// origins and two edges. Only this module generates the native buffer.
function tree(c) {
  const {position:p,ids,faces}=collisionShape(c);
  const tris=Array.from({length:faces},(_,i)=>{
    const a=ids[3*i]*3,b=ids[3*i+1]*3,d=ids[3*i+2]*3;
    const min=[],max=[];
    for(let k=0;k<3;k++) {
      min.push(Math.min(p[a+k],p[b+k],p[d+k]));
      max.push(Math.max(p[a+k],p[b+k],p[d+k]));
    }
    return {a,b,d,min,max};
  });
  const words=[];
  function visit(list) {
    const offset=words.length,leaf=list.length<=4;
    const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
    for(const item of list) for(let k=0;k<3;k++) {
      lo[k]=Math.min(lo[k],item.min[k]);hi[k]=Math.max(hi[k],item.max[k]);
    }
    words.push(...lo,...hi,0,leaf?list.length:0);
    if(leaf) {
      for(const {a,b,d} of list) {
        for(let k=0;k<3;k++) words.push(p[a+k]);
        for(const j of [b,d]) for(let k=0;k<3;k++) words.push(p[j+k]-p[a+k]);
      }
    } else {
      let axis=0;
      for(let k=1;k<3;k++) if(hi[k]-lo[k]>hi[axis]-lo[axis]) axis=k;
      list.sort((a,b)=>(a.min[axis]+a.max[axis])-(b.min[axis]+b.max[axis]));
      const mid=list.length>>>1;
      visit(list.slice(0,mid));visit(list.slice(mid));
    }
    words[offset+6]=words.length;
  }
  visit(tris);
  return Float32Array.from(words);
}
const cache=new Map();
export function colliderData(c) {
  // Editor sliders can mutate transforms. Cache by value, never by identity.
  const key=JSON.stringify([c.kind,c.mesh,...Object.keys(colliderLimits).map(k=>c[k])]);
  if(!cache.has(key)) {
    if(cache.size>=8) cache.delete(cache.keys().next().value);
    cache.set(key,tree(c));
  }
  return cache.get(key);
}
