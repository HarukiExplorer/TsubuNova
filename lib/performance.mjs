import {quadCount,total} from '../web/project.mjs';
import {timeline} from '../web/timing.mjs';
import {needsVolume,cacheSettings} from './bake.mjs';
import {tr} from '../web/i18n.mjs';

// Count covered samples in the actual reference rasterizer, before depth rejection.
// A source index follows its quad through mesh sorting and gas proxy removal.
export function counters(cam,width,height) {
  const layers=cam.layers;
  const indices=new Uint8Array(layers.reduce((n,l)=>n+quadCount(l),0));
  let offset=0;
  layers.forEach((l,index)=>{
    const end=offset+quadCount(l);
    indices.fill(index,offset,end);offset=end;
  });
  return {width,height,indices,counts:new Uint32Array(layers.length),pixels:new Uint32Array(width*height)};
}

const round=n=>Math.round(n*1000)/1000;

function heatmap({width,height,pixels}) {
  const cols=32,rows=18,totals=new Float64Array(cols*rows),counts=new Uint32Array(cols*rows);
  let peak=0;
  for(let y=0;y<height;y++) for(let x=0;x<width;x++) {
    const n=pixels[y*width+x];
    const i=Math.floor(y*rows/height)*cols+Math.floor(x*cols/width);
    totals[i]+=n;counts[i]++;
    peak=Math.max(peak,n);
  }
  return {cols,rows,peak,values:Array.from(totals,(n,i)=>round(n/counts[i]))};
}

// Dimensions and sample counts match the FLX2 writer. The raw size describes
// the full sequence before compression, not the resident memory or ZIP size.
export function gasCost(p) {
  if(!needsVolume(p)) return null;
  const {n,fps}=cacheSettings(p);
  const frames=Math.ceil(p.duration*fps)+1;
  return {grid:n,frames,rawBytes:4*n**3*frames};
}

export function drawReport(p,shots) {
  const layers=timeline(p.layers).map((l,index)=>({index,quads:quadCount(l),screens:0,frame:0}));
  const frames=shots.map(({draw},frame)=>{
    let samples=0;
    draw.counts.forEach((n,i)=>{
      const screens=n/(draw.width*draw.height);
      if(layers[i].screens<screens) Object.assign(layers[i],{screens,frame});
      samples+=n;
    });
    return samples/(draw.width*draw.height);
  });
  const frame=frames.indexOf(Math.max(...frames));
  const draw=shots[frame].draw;
  return {profiles,width:draw.width,height:draw.height,frame,screens:round(frames[frame]),samples:frames.map(round),
    heat:heatmap(draw),layers:layers.map(l=>({...l,screens:round(l.screens)})),gas:gasCost(p)};
}

// Hardware-independent starting points. Locked layers, hidden alternatives and
// fixed meshes take precedence over soft targets. An explicit cap remains hard.
export const profiles={
  mobile:{particles:1200,quads:6000,screens:2,gas:'low'},
  balanced:{particles:3000,quads:14000,screens:4,gas:'medium'},
  desktop:{particles:6000,quads:28000,screens:8,gas:'high'}
};
export function optimizeDraw(p,report,profile,budget) {
  if(typeof profile!=='string'||!Object.hasOwn(profiles,profile)) throw Error(tr('perf.invalid'));
  const next=structuredClone(p),goal=profiles[profile];
  const fixed=l=>l.locked||!l.enabled||l.count===1;
  const floor=next.layers.reduce((n,l)=>n+(fixed(l)?l.count:1),0);
  if(!Number.isInteger(budget)||budget<floor||budget>8192) throw Error(tr('perf.locked',{n:floor}));
  const hidden=p.layers.reduce((n,l)=>n+(l.enabled?0:l.count),0);
  const cap=Math.min(budget,Math.max(floor,goal.particles+hidden));
  const stats=report.performance;
  const pressure=Math.max(1,(stats?.screens??0)/goal.screens);
  // Allocate fewer samples to thick layers when they dominate screen coverage.
  // Bisection fits the particle and quad budgets without dropping whole layers.
  const weights=p.layers.map((l,i)=>{
    if(fixed(l)) return 0;
    const fill=(stats?.layers[i]?.screens??0)/goal.screens;
    const crowd=1+Math.min(2,(pressure-1)*Math.min(1,fill));
    return (l.count-1)/crowd;
  });
  // Expensive ribbons reserve eight quads per particle. Prefer keeping
  // inexpensive single-quad glints at the same projected budget.
  const exponents=p.layers.map(l=>quadCount(l)>l.count?1.2:.55);
  function allocate(fraction) {
    let quads=0;
    next.layers.forEach((l,i)=>{
      if(!fixed(p.layers[i])) l.count=1+Math.floor(weights[i]*fraction**exponents[i]);
      quads+=quadCount(l);
    });
    return quads;
  }
  const minQuads=allocate(0);
  const flexible=p.layers.reduce((n,l)=>n+quadCount(l),0)-minQuads;
  // When the meshes alone exceed the target, reserve some headroom for
  // secondary motion rather than reducing every editable layer to one point.
  const reserve=Math.min(goal.quads*.5,Math.ceil(flexible*.55));
  const limit=Math.max(goal.quads,minQuads+reserve);
  const fits=f=>allocate(f)<=limit&&total(next)<=cap;
  if(!fits(1)) {
    let low=0,high=1;
    for(let step=0;step<20;step++) {
      const mid=(low+high)/2;
      if(fits(mid)) low=mid;
      else high=mid;
    }
    allocate(low);
  }
  for(const [i,l] of next.layers.entries()) {
    const before=p.layers[i];
    if(l.count>=before.count||['volume','ice','fireball','horizon','wave','ground','shader'].includes(l.motion)) continue;
    // Compensate brightness modestly. Expanding particle footprints can undo
    // the fill-rate saving we just made.
    l.glow=Math.min(8,round(l.glow*Math.min(1.45,Math.sqrt(before.count/l.count))));
  }
  const tiers=['low','medium','high'];
  if(gasCost(next)&&!next.layers.some(l=>l.locked&&l.motion==='volume')&&
    tiers.indexOf(next.look.quality)>tiers.indexOf(goal.gas)) next.look.quality=goal.gas;
  return next;
}
