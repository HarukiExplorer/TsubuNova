import {applyAxes,axes,defaultPose,dot,minus,plus,times} from './pose.mjs';
import {pathControls} from './timing.mjs';
import {castLayout} from './cast.mjs';
import {tr} from './i18n.mjs';

export const surfaces=['metal','soil','water'];
export const propagation=['none','chain','reflect','split'];
export const residues=['none','smoke','fire','melt'];
export const responseDefaults=()=>({material:'metal',path:'none',residue:'none',
  normal:[-.7,0,.7],distance:105,heading:25});
const finite=(v,a,b)=>Number.isFinite(v)&&v>=a&&v<=b;
const rad=Math.PI/180;
const invalid=()=>{throw Error(tr('impact.invalid'));};
export const unit=v=>{
  if(!Array.isArray(v)||v.length!==3||!v.every(n=>finite(n,-2000,2000))) invalid();
  const length=Math.hypot(...v);
  if(length<1e-6) invalid();
  return times(v,1/length);
};
export function checkResponse(data) {
  if(!data||typeof data!=='object'||Array.isArray(data)||
      Object.keys(data).some(k=>!Object.hasOwn(responseDefaults(),k))) invalid();
  const spec={...responseDefaults(),...data};
  if(!surfaces.includes(spec.material)||!propagation.includes(spec.path)||!residues.includes(spec.residue)||
     !finite(spec.distance,40,180)||!finite(spec.heading,-180,180)) invalid();
  return {...spec,normal:unit(spec.normal)};
}

// Motion is authored along local +Z. Rotate the entire response, including
// the force field, so particles and rings agree on the contact surface.
export function alignZ(direction,origin=[0,0,0]) {
  const [u,v,w]=unit(direction);
  return {...defaultPose,x:origin[0],y:origin[1],z:origin[2],
    ry:Math.atan2(Math.hypot(u,v),w)/rad,rz:Math.atan2(v,u)/rad};
}

export function incoming(p) {
  const rig=castLayout(p),l=rig?p.layers[rig.core]:null,t=l?.travel;
  if(!t) return [1,0,0];
  const [,,handle]=pathControls(t);
  const v=minus([t.toX,t.toY,t.toZ],handle);
  return Math.hypot(...v)<1e-5?[1,0,0]:unit(applyAxes(axes(l.pose),times(v,1/Math.hypot(...v))));
}

export function reflected(incident,normal) {
  const d=unit(incident),n=unit(normal);
  return minus(d,times(n,2*dot(d,n)));
}

// Additional targets are relative to the contact in centimetres. The
// exported layer positions remain editable in any supported runtime.
export function legs(p,spec) {
  const {path,normal,distance,heading}=checkResponse(spec);
  const origin=[0,0,0];
  if(path==='none') return [];
  if(path==='reflect') return [[origin,times(reflected(incoming(p),normal),distance)]];
  const vector=(angle,lift,r=distance)=>[Math.cos(angle*rad)*Math.cos(lift*rad)*r,
    Math.sin(angle*rad)*Math.cos(lift*rad)*r,Math.sin(lift*rad)*r];
  if(path==='split') return [[-56,14],[0,40],[56,8]].map(([turn,lift])=>[origin,vector(heading+turn,lift)]);
  const a=vector(heading-84,39,distance*.78);
  const b=plus(a,vector(heading+23,-26,distance*.84));
  const c=plus(b,vector(heading+122,35,distance*.83));
  return [[origin,a],[a,b],[b,c]];
}
