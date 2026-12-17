import {tr} from './i18n.mjs';
// Wavefront OBJ of the source surface, independent of camera, flight and time.
export function rockOBJ(core,project,index) {
  const layer=project.layers[index];
  if(layer?.motion!=='rock') throw Error(tr('render.rock'));
  core.set({layers:[{...layer,trigger:-1,keys:[],enabled:true,delay:0,radius:0,height:0,offset:0,gravity:0}]});
  const frame=core.frame((project.seed+index*1000003)>>>0,0,{right:[1,0,0],up:[0,0,1]});
  const points=new Map(),lines=['# TsubuNova / Z up / cm','o TsubuNovaRock'],faces=[];
  function point(i) {
    const key=[frame[i],frame[i+1],frame[i+2]].map(x=>(x+0).toFixed(8)).join(' ');
    if(!points.has(key)) {points.set(key,points.size+1);lines.push('v '+key);}
    return points.get(key);
  }
  for(let i=0;i<frame.length;i+=40) {
    const a=point(i),b=point(i+10),c=point(i+20),d=point(i+30);
    faces.push('f '+[a,b,c].join(' '));
    if(c!==d) faces.push('f '+[a,c,d].join(' '));
  }
  return [...lines,'s off',...faces,''].join('\n');
}
