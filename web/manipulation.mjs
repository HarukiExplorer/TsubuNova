import {defaultPose,axes,layerSpace,applyAxes,plus,minus,dot,times,canPose} from './pose.mjs';
import {pathControls,handleKeys,emptyTravel,beamRoute,carriesTravel,follows,timeline} from './timing.mjs';
import {selection,protectLocked} from './editing.mjs';
import {validate} from './project.mjs';
import {tr} from './i18n.mjs';

const round=n=>+n.toFixed(6);
export const unit=i=>[0,1,2].map(k=>Number(i===k));

export const sum=vectors=>vectors.reduce(plus,[0,0,0]);
export const average=points=>times(sum(points),1/points.length);
const rad=Math.PI/180;
const cross=([a,b,c],[x,y,z])=>[b*z-c*y,c*x-a*z,a*y-b*x];
export const snap=(n,step)=>step?Math.round(n/step)*step:n;

// Work in CSS pixels so rendering at a lower resolution cannot move a handle.
export function projectPoint(cam,w,h,world) {
  const v=minus(world,[0,0,cam.focus]);
  const d=cam.span-dot(v,cam.eye)*cam.perspective;
  return d<cam.span*.065?null:[w*.5+h*dot(v,cam.right)/d,h*.5-h*dot(v,cam.up)/d,d/h];
}
function ray(cam,w,h,[x,y]) {
  const r=plus(times(cam.right,(x-w*.5)/h),times(cam.up,(h*.5-y)/h));
  const start=plus([0,0,cam.focus],times(r,cam.span));
  return {start,dir:minus(cam.eye,times(r,cam.perspective))};
}
export function planePoint(cam,w,h,screen,origin,normal=cam.eye) {
  const {start,dir}=ray(cam,w,h,screen),d=dot(dir,normal);
  return Math.abs(d)<1e-6?null:plus(start,times(dir,dot(minus(origin,start),normal)/d));
}
export function axisMove(cam,w,h,xy,origin,axis) {
  const {start,dir}=ray(cam,w,h,xy),v=cross(dir,axis);
  const d=dot(v,v);
  return d<.0001?null:dot(cross(dir,minus(start,origin)),v)/d;
}
// Euler order matches the runtime columns. At a pole fold X into Z.
function angles([a,b,c]) {
  const flat=Math.hypot(a[0],a[1]);
  const rx=flat<1e-7?0:Math.atan2(b[2],c[2]);
  const ry=Math.atan2(-a[2],flat);
  const rz=flat<1e-7?Math.atan2(-b[0],b[1]):Math.atan2(a[1],a[0]);
  return {rx:round(rx/rad),ry:round(ry/rad),rz:round(rz/rad)};
}
export const routeFor=l=>l.motion==='beam'?beamRoute(l):l.travel??emptyTravel();
export function worldControls(l) {
  const space=layerSpace(l);
  return pathControls(routeFor(l)).map(space.world);
}
export function pathEdit(project,index,k,delta) {
  selection(project,[index]);
  const l=project.layers[index];
  if(!carriesTravel(l)||!Number.isInteger(k)||k<0||k>3) throw Error(tr('travel.invalid'));
  const t={...routeFor(l)},v=layerSpace(l).inverse(delta);
  const keys=k===0?['x','y','z']:k===3?['toX','toY','toZ']:handleKeys.slice(3*k-3,3*k);
  keys.forEach((key,i)=>{t[key]=round((t[key]??0)+v[i]);});
  const layers=project.layers.slice();layers[index]={...l,travel:t};
  return protectLocked(project,validate({...project,layers}));
}

// The origin of an off-centre beam is between its endpoints. A transformed
// group shares a pivot. A following emitter is bound once by its parent.
export function pivot(l) {
  if(l.motion==='beam') {
    const [a,,,b]=worldControls(l);
    return average([a,b]);
  }
  return layerSpace(l).origin;
}
export function poseTargets(project,indices) {
  const chosen=selection(project,indices);
  const roots=indices.filter(i=>{
    const l=project.layers[i];
    if(!canPose(l)) throw Error(tr('pose.lens'));
    if(!follows(l)) return true;
    if(!chosen.has(l.trigger)) throw Error(tr('pose.follows'));
    return false;
  });
  const center=average(roots.map(i=>pivot(project.layers[i])));
  return {roots,center};
}
export function transformEdit(project,indices,{move=[0,0,0],turn=0,axis=2,scale=1}) {
  const {roots,center}=poseTargets(project,indices);
  const layers=project.layers.slice();
  const basis=axes({...defaultPose,[['rx','ry','rz'][axis]]:turn});
  for(const i of roots) {
    const l=layers[i],p={...defaultPose,...l.pose};
    const delta=minus(layerSpace(l).origin,center);
    const shifted=plus(plus(move,center),times(applyAxes(basis,delta),scale));
    const rotation=turn?angles(axes(p).map(v=>applyAxes(basis,v))):{};
    layers[i]={...l,pose:{...p,...rotation,x:round(shifted[0]),y:round(shifted[1]),
      z:round(shifted[2]-l.offset),scale:round(p.scale*scale)}};
  }
  return protectLocked(project,validate({...project,layers}));
}
export function snapPoints(project,indices) {
  return timeline(project.layers).flatMap((l,i)=>{
    if(indices.includes(i)||!l.enabled||!canPose(l)||follows(l)) return [];
    const points=[pivot(l)];
    if(l.travel||l.motion==='beam') {
      const [a,,,b]=worldControls(l);
      points.push(a,b);
    }
    return points;
  });
}

export function dragCommand(d,xy,step,targets) {
  const {cam,w,h,start,center,axis,mode}=d;
  const at=mouse=>planePoint(cam,w,h,mouse,center);
  if(mode==='scale') {
    const amount=(xy[0]-start[0]-xy[1]+start[1])/150;
    return {scale:Math.max(.1,snap(2**amount,step?.1:0))};
  }
  if(mode==='rotate') {
    const k=axis??2,normal=unit(k);
    const a=planePoint(cam,w,h,start,center,normal);
    const b=planePoint(cam,w,h,xy,center,normal);
    let turn=(xy[0]-start[0]-xy[1]+start[1])*.75;
    if(a&&b&&Math.abs(dot(cam.eye,normal))>.12&&axis!==undefined) {
      const x=minus(a,center),y=minus(b,center);
      turn=Math.atan2(dot(normal,cross(x,y)),dot(x,y))/rad;
    }
    return {axis:k,turn:snap(turn,step?15:0)};
  }
  let move;
  if(axis!==undefined) {
    const v=unit(axis),t0=axisMove(cam,w,h,start,center,v),t1=axisMove(cam,w,h,xy,center,v);
    if(t0===null||t1===null) return null;
    move=times(v,t1-t0);
  } else {
    const first=at(start),last=at(xy);
    if(!first||!last) return null;
    move=minus(last,first);
  }
  const end=plus(center,move);
  if(step) {
    move=end.map((x,i)=>axis===undefined||axis===i?snap(x,step)-center[i]:0);
  }
  const p=projectPoint(cam,w,h,end);
  let near=16;
  if(p) for(const t of targets) {
    const q=projectPoint(cam,w,h,t);
    if(!q) continue;
    const distance=Math.hypot(p[0]-q[0],p[1]-q[1]);
    if(distance>=near) continue;
    near=distance;
    move=minus(t,center).map((x,i)=>axis===undefined||axis===i?x:0);
  }
  return {move};
}
