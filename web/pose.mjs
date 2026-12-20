// A pose is local to the layer base (0, 0, offset). The player receives
// the same orthonormal columns as the editor, with no per-vertex trig.
export const defaultPose=Object.freeze({x:0,y:0,z:0,rx:0,ry:0,rz:0,scale:1});
export const poseLimits=Object.freeze({
  x:[-2000,2000],y:[-2000,2000],z:[-2000,2000],
  rx:[-180,180],ry:[-180,180],rz:[-180,180],scale:[.05,10]
});
export const poseSchema={type:'object',additionalProperties:false,required:Object.keys(poseLimits),
  properties:Object.fromEntries(Object.entries(poseLimits).map(([k,[minimum,maximum]])=>[k,{type:'number',minimum,maximum}])),
  description:'Local position in cm, rotations about X, Y then Z in degrees, and uniform scale. The pivot is at layer offset.'};
export const canPose=l=>l.motion!=='horizon';
const rad=Math.PI/180;
export const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
export const plus=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
export const minus=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
export const times=(a,k)=>[a[0]*k,a[1]*k,a[2]*k];
export function axes({rx,ry,rz}=defaultPose) {
  const a=Math.cos(rx*rad),b=Math.sin(rx*rad),c=Math.cos(ry*rad),d=Math.sin(ry*rad);
  const e=Math.cos(rz*rad),f=Math.sin(rz*rad);
  return [[c*e,c*f,-d],[b*d*e-a*f,b*d*f+a*e,b*c],[a*d*e+b*f,a*d*f-b*e,a*c]];
}
export const applyAxes=([a,b,c],[x,y,z])=>plus(plus(times(a,x),times(b,y)),times(c,z));
export const poseValues=p=>[p.x,p.y,p.z,p.scale,...axes(p).flat()];

export function layerSpace(layer) {
  const p=layer.pose??defaultPose;
  const basis=axes(p),origin=[p.x,p.y,p.z+(layer.offset??0)];
  const vector=v=>times(applyAxes(basis,v),p.scale);
  const inverse=v=>basis.map(b=>dot(b,v)/p.scale);
  return {basis,origin,vector,inverse,
    world:v=>plus(origin,vector(v)),
    local:v=>inverse(minus(v,origin))};
}
