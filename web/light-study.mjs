import {selection} from './editing.mjs';
import {validate} from './project.mjs';
import {castLayout} from './cast.mjs';
import {smoothKeys,carriesTravel,follows,timeline} from './timing.mjs';
import {runtime} from './runtime-schema.mjs';
import {tr} from './i18n.mjs';

const clamp=(v,limit)=>Math.max(-limit,Math.min(limit,v));
const round=n=>Math.round(n*1000)/1000;
const hex=rgb=>'#'+rgb.map(v=>Math.round(v).toString(16).padStart(2,'0')).join('');
const distance=(a,b)=>Math.hypot(...a.map((n,i)=>n-b[i]));
const invalid=()=>Error(tr('study.empty'));

// Alpha-weighted light picks a centroid without retaining pixel data.
// Normalize against the long edge so that a square stays square on X/Z.
export function measureLight(frames) {
  if(![1,9].includes(frames.length)) throw invalid();
  const bins=new Map();
  const points=frames.map(({data,width,height})=>{
    const side=Math.max(width,height);
    if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||
      side>128||!(data instanceof Uint8ClampedArray)||width*height*4!==data.length) throw invalid();
    let mass=0,x=0,z=0;
    for(let i=0;i<data.length;i+=4) {
      const r=data[i],g=data[i+1],b=data[i+2];
      const v=Math.max(r,g,b),a=data[i+3]/255;
      if(v<12||a<.04) continue;
      const weight=a*(v/255)**2*(.65+.7*(v-Math.min(r,g,b))/255);
      x+=weight*((i/4)%width+.5-width/2);
      z+=weight*(height/2-Math.floor(i/(width*4))-.5);
      mass+=weight;
      const id=(r>>5)*64+(g>>5)*8+(b>>5);
      if(!bins.has(id)) bins.set(id,[0,0,0,0]);
      const bin=bins.get(id);
      bin[0]+=r*weight;bin[1]+=g*weight;bin[2]+=b*weight;bin[3]+=weight;
    }
    return {energy:mass/(width*height),x:mass?x/(mass*side):0,z:mass?z/(mass*side):0};
  });
  if(!bins.size) throw invalid();
  const ranked=[...bins.values()].sort((a,b)=>b[3]-a[3]);
  const colors=[];
  for(const [r,g,b,w] of ranked) {
    const rgb=[r/w,g/w,b/w];
    if(colors.every(c=>distance(c,rgb)>48)) colors.push(rgb);
    if(colors.length===5) break;
  }
  const peak=Math.max(...points.map(p=>p.energy));
  const levels=points.map(p=>round(Math.sqrt(p.energy/peak)));
  const path=points.flatMap(({x,z},i)=>levels[i]>.14?[{x,z,t:i}]:[]);
  const motion=path.length>=4&&path.some(p=>Math.hypot(p.x-path[0].x,p.z-path[0].z)>.035);
  return {colors:colors.map(hex),levels,path:motion?path:[]};
}

// Fit two relative Bézier handles using all reliable frame centers.
// Keep the first point at the current origin and cap extrapolation.
export function lightPath(path,span) {
  const first=path[0],last=path.at(-1),range=Math.min(span,480);
  const travel={x:0,y:0,z:0,toY:0,lift:0};
  for(const axis of ['x','z']) {
    const delta=last[axis]-first[axis];
    let aa=0,ab=0,bb=0,av=0,bv=0;
    for(const p of path) {
      const t=(p.t-first.t)/(last.t-first.t),u=1-t;
      const a=3*u*u*t,b=3*u*t*t,v=p[axis]-first[axis]-t*delta;
      aa+=a*a;ab+=a*b;bb+=b*b;av+=a*v;bv+=b*v;
    }
    const determinant=aa*bb-ab*ab;
    const key=axis.toUpperCase();
    travel['to'+key]=round(delta*range);
    travel['out'+key]=round(range*clamp((av*bb-bv*ab)/determinant,1.5));
    travel['in'+key]=round(range*clamp((bv*aa-av*ab)/determinant,1.5));
  }
  return travel;
}

export function studyChoices(project,index,study) {
  selection(project,[index]);
  const layer=project.layers[index];
  const kept=layer.keys?.filter(key=>key.channel!=='glow')??[];
  const used=timeline(project.layers)[index].keys?.filter(key=>key.channel!=='glow').length??0;
  const glow=study.levels.length===9&&used+9<=runtime.MaxKeys;
  const route=!!study.path.length&&carriesTravel(layer)&&!follows(layer)&&
    !['beam','blade'].includes(layer.motion)&&!layer.castRole&&!castLayout(project);
  return {glow,route,kept};
}

export function applyStudy(project,index,study,{palette,glow,route}) {
  const options=studyChoices(project,index,study);
  if(glow&&!options.glow||route&&!options.route||!palette&&!glow&&!route) throw invalid();
  const next=structuredClone(project),layer=next.layers[index];
  if(palette) {
    if(palette.length!==2||!palette.every(c=>study.colors.includes(c))) throw invalid();
    [layer.color,layer.endColor]=palette;
  }
  if(glow) {
    const keys=smoothKeys('glow',...study.levels.map((v,i)=>[i/8,v]));
    layer.keys=[...structuredClone(options.kept),...keys];
  }
  if(route) layer.travel=lightPath(study.path,project.span);
  return validate(next);
}
