import {sampleTimes,samplePlan} from './sample-plan.mjs';
import {variationTime} from '../web/variations.mjs';
import {tr} from '../web/i18n.mjs';
import {setImmediate as yieldTask} from 'node:timers/promises';
import {camera,referenceFrame} from '../web/renderer.mjs';
import {continuous,timeline} from '../web/timing.mjs';
import {hasSurface,quadCount,total,validate} from '../web/project.mjs';
import {counters,drawReport,optimizeDraw} from './performance.mjs';
import {getSimulation,png} from '../mcp/preview.mjs';

const clamp=(n,a,b)=>Math.max(a,Math.min(n,b));
const round=x=>+x.toFixed(4);
const front={yaw:26,pitch:15};
// Exact principal directions expose a vanishing plane that an oblique
// approximation (notably 84 degrees for the top view) can easily miss.
export const directions=[
  {direction:'front',yaw:0,pitch:0},{direction:'right',yaw:-90,pitch:0},{direction:'back',yaw:180,pitch:0},
  {direction:'left',yaw:90,pitch:0},{direction:'top',yaw:0,pitch:90},{direction:'bottom',yaw:0,pitch:-90}
];

export {sampleTimes} from './sample-plan.mjs';
function view(time,angle=front,zoom=1) {return {time,yaw:angle.yaw,pitch:angle.pitch,zoom,...(angle.direction?{direction:angle.direction}:{})};}
export function sequence(p,{times=sampleTimes(p),yaw=26,pitch=15,zoom=1}={}) {
  return times.map(t=>view(t,{yaw,pitch},zoom));
}
export function multiview(p,{time=sampleTimes(p)[3],angles=directions,zoom=1}={}) {
  return angles.map(a=>view(time,a,zoom));
}

// Brightness is measured on the same display-referred RGB as PNG previews.
// Use distance from the known empty plate so dark occulting shapes count too.
function plate(x,y,w,h) {
  const a=clamp(Math.hypot((x-w/2)/h,y/h-.5)/.82,0,1);
  return 1-.65*a*a*(3-2*a);
}
const contrastAt=(r,g,b,bg)=>Math.max(Math.abs(r-17*bg),Math.abs(g-19*bg),Math.abs(b-23*bg));
export function metrics(rgb,w,h) {
  let lit=0,white=0,edge=0,peak=0,sum=0,energy=0,borderEnergy=0;
  const border=Math.max(2,Math.ceil(h*.02));
  for(let y=0,j=0;y<h;y++) for(let x=0;x<w;x++,j+=4) {
    const bg=plate(x,y,w,h);
    const r=rgb[j],g=rgb[j+1],b=rgb[j+2];
    const contrast=contrastAt(r,g,b,bg);
    if(contrast<14) continue;
    lit++;
    // Weight the core more than faint halos and stray particles. Otherwise
    // residual sparks can hide the disappearance of the main silhouette.
    const strength=(contrast/255)**2;
    energy+=strength;
    if(Math.min(r,g,b)>=235) white++;
    if(y<border||y>=h-border||x<border||x>=w-border) {edge++;borderEnergy+=strength;}
    const l=(.2126*r+.7152*g+.0722*b)/255;
    peak=Math.max(peak,l);sum+=l;
  }
  return {coverage:round(lit/(w*h)),white:round(white/Math.max(1,lit)),edge:round(edge/Math.max(1,lit)),edgeEnergy:round(borderEnergy/Math.max(1e-8,energy)),
    peak:round(peak),luminance:round(sum/(w*h)),energy:+(energy/(w*h)).toFixed(7)};
}
// Count visibly different pixels only where at least one effect was visible.
// A tiny spark should not look identical just because the canvas is dark.
export function differenceCounts(a,b,w,h) {
  let changed=0,visible=0;
  for(let y=0,j=0;y<h;y++) for(let x=0;x<w;x++,j+=4) {
    const bg=plate(x,y,w,h);
    if(contrastAt(a[j],a[j+1],a[j+2],bg)<14&&contrastAt(b[j],b[j+1],b[j+2],bg)<14) continue;
    visible++;
    if(Math.max(Math.abs(a[j]-b[j]),Math.abs(a[j+1]-b[j+1]),Math.abs(a[j+2]-b[j+2]))>=14) changed++;
  }
  return {visible,changed};
}
export function pack(frames,w,h,columns) {
  const rows=Math.ceil(frames.length/columns);
  const pad=2,width=columns*(w+pad)-pad,height=rows*(h+pad)-pad,stride=width*3+1;
  const pixels=Buffer.alloc(height*stride);
  frames.forEach(({rgb},i)=>{
    const left=i%columns*(w+pad),top=Math.floor(i/columns)*(h+pad);
    for(let y=0,k=0;y<h;y++) {
      let j=(top+y)*stride+left*3+1;
      for(let x=0;x<w;x++,k+=4) {
        pixels[j++]=rgb[k];pixels[j++]=rgb[k+1];pixels[j++]=rgb[k+2];
      }
    }
  });
  return {image:png(width,height,pixels),layout:{columns,rows,width,height,tileWidth:w,tileHeight:h,gutter:pad}};
}
export async function capture(p,views,w=320,signal,measure=false) {
  validate(p);
  if(!Number.isInteger(w)||w<128||w>512||views.length<1||views.length>12) throw Error(tr('quality.capture'));
  const h=Math.round(w*9/16),core=await getSimulation(p),out=[];
  for(const v of views) {
    signal?.throwIfAborted();
    const {yaw,pitch,time,zoom}=v;
    if(![time,yaw,pitch,zoom].every(Number.isFinite)||time<0||time>p.duration||zoom<.1||zoom>5)
      throw Error(tr('quality.view',{duration:p.duration}));
    const cam=camera({yaw:yaw*Math.PI/180,pitch:pitch*Math.PI/180,zoom,ortho:false},p,w,h);
    if(measure) cam.draw=counters(cam,w,h);
    // Rebind after each yield, including when another client used this core.
    core.set(p);
    const frame=core.frame(p.seed,time,cam);
    const rgb=referenceFrame(frame,cam,h,w,core,true);
    out.push({rgb,draw:cam.draw,info:{...v,...metrics(rgb,w,h)}});
    await yieldTask();
  }
  return out;
}
export async function sheet(p,views,{width=320,columns=3,signal}={}) {
  const frames=await capture(p,views,width,signal);
  const {layout,image}=pack(frames,width,Math.round(width*9/16),Math.min(views.length,columns));
  return {image,meta:{layout,frames:frames.map(x=>x.info)}};
}
export async function variationSheet(p,entries,{time=variationTime(p),yaw,pitch,zoom}={}) {
  const views=sequence(p,{times:[time],yaw,pitch,zoom});
  const frames=[],width=256,height=144;
  for(const entry of entries) {
    const [frame]=entry.project?await capture(entry.project,views,width):[{rgb:Buffer.alloc(width*height*4)}];
    frames.push(frame);
  }
  const {layout,image}=pack(frames,width,height,3);
  const slots=entries.map(({slot,id,changed,error},i)=>({slot,theme:id,changed:!!changed,error,frame:frames[i].info}));
  return {image,meta:{layout,slots}};
}
export async function compare(a,b,{times=sampleTimes(a).slice(1,5),yaw,pitch,zoom,width=256,signal}={}) {
  const views=sequence(a,{times,yaw,pitch,zoom});
  const before=await capture(a,views,width,signal);
  const after=await capture(b,views.map(v=>({...v,time:Math.min(b.duration,round(v.time/a.duration*b.duration))})),width,signal);
  const frames=before.concat(after);
  const {layout,image}=pack(frames,width,Math.round(width*9/16),times.length);
  return {image,meta:{layout,order:'Top: before. Bottom: after at the same fraction of clip duration.',frames:frames.map(x=>x.info)}};
}
function change(a,b) {
  let sum=0;
  for(let j=0;j<a.length;j+=4) sum+=Math.abs(a[j]-b[j])+Math.abs(a[j+1]-b[j+1])+Math.abs(a[j+2]-b[j+2]);
  return round(sum/(a.length/4*3*255));
}

const peakView=frames=>frames.reduce((a,b)=>a.info.energy>=b.info.energy?a:b).info;

// A one-shot can be over by the middle of the timeline. Match the quick
// review's peak unless a specific instant (including zero) was requested.
export async function multiviewSheet(p,options={}) {
  const time=options.time??peakView(await capture(p,sequence(p),160,options.signal)).time;
  return sheet(p,multiview(p,{...options,time}),options);
}
function relativeDifference(a,b,energy) {
  let delta=0;
  for(let i=0;i<a.length;i+=4) {
    const d=Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]));
    delta+=d*d;
  }
  return delta/Math.max(1,255*255*energy*a.length/4);
}

const endsAt=l=>continuous(l)?Infinity:(l.delay??0)+l.life+(l.motion==='volume'?l.linger??0:0);
const isActive=(l,t)=>l.enabled&&(l.delay??0)<=t&&t<endsAt(l);
const isPlane=l=>hasSurface(l)&&l.surface==='plane'&&l.radius>0;

// A bright 3D flash can hide a flat intro or tail. Split the timeline at
// layer boundaries, preferring intervals with the least 3D support. Spend
// no extra renders on clips without planar layers.
function planarStages(layers,duration,peak) {
  const enabled=layers.filter(l=>l.enabled&&(l.delay??0)<duration);
  const planar=l=>isPlane(l)||l.motion==='ground';
  if(!enabled.some(planar)) return [];
  const edges=[...new Set([0,duration,...enabled.flatMap(l=>[l.delay??0,Math.min(duration,endsAt(l))])])].sort((a,b)=>a-b);
  const stages=[];
  for(let i=1;i<edges.length;i++) {
    const start=edges[i-1],length=edges[i]-start;
    if(length<.035||(start<=peak&&peak<edges[i])) continue;
    const time=round(start+.38*length),active=enabled.filter(l=>isActive(l,time));
    if(active.some(planar)) stages.push({time,length,support:active.filter(l=>!planar(l)).length});
  }
  return stages.sort((a,b)=>a.support-b.support||b.length-a.length).slice(0,2).map(s=>s.time);
}

function evaluateAxes(layers,focus,other) {
  const axes=other.map(x=>x.info);
  const weakest=axes.reduce((a,b)=>a.energy<=b.energy?a:b);
  const strongest=axes.reduce((a,b)=>a.energy>=b.energy?a:b);
  const retention=strongest.energy?round(weakest.energy/strongest.energy):0;
  const warnings=[];
  const warn=(code,message,extra={})=>warnings.push({code,message,time:focus.time,...extra});
  const threshold=Math.max(focus.energy,strongest.energy)*.12;
  const weak=axes.filter(f=>f.energy<threshold);
  if(Math.max(focus.coverage,strongest.coverage)>.002&&weak.length)
    warn('flat',tr('quality.flat',{views:weak.map(f=>tr('ui.'+f.direction)).join(', ')}),
      {directions:weak.map(f=>f.direction)});
  const active=layers.filter(l=>isActive(l,focus.time));
  const facing=l=>l.motion==='shader'&&isPlane(l)&&l.shape==='mist';
  // A few outlying sparks should not make a camera-locked card pass. Do
  // not flag a symmetric sphere solely for looking similar from all axes.
  if(active.some(facing)&&strongest.energy>0&&(active.every(facing)||
      other.every(f=>relativeDifference(f.rgb,other[0].rgb,strongest.energy)<.06)))
    warn('billboard',tr('quality.billboard'));
  const planes=warnings.length?layers.flatMap((l,i)=>isPlane(l)&&isActive(l,focus.time)?[i]:[]):[];
  const views={time:focus.time,weakest:weakest.direction,strongest:strongest.direction,planes};
  return {other,views,retention,warnings};
}

async function sampleViews(p,width,signal,time,measure=false) {
  const primary=await capture(p,sequence(p),width,signal,measure);
  const peak=peakView(primary),layers=timeline(p.layers);
  const times=time==null?[peak.time,...planarStages(layers,p.duration,peak.time)]:[time];
  const checkedTimes=[];
  let chosen;
  for(const t of times) {
    const ref=primary.find(f=>f.info.time===t);
    const views=multiview(p,{time:t});
    if(!ref) views.push(view(t));
    const other=await capture(p,views,width,signal,measure);
    const result=evaluateAxes(layers,(ref??other.pop()).info,other);
    checkedTimes.push(t);
    if(!chosen||result.warnings.length) chosen=result;
    if(result.warnings.length) break;
  }
  const {other,views,retention,warnings}=chosen;
  const shots=primary.concat(other),frames=shots.map(x=>x.info);
  if((time==null?frames:frames.slice(6)).every(f=>f.coverage<.0005))
    warnings.unshift({code:'empty',message:tr('quality.empty')});
  return {shots,frames,views:{...views,peakTime:peak.time,checkedTimes},retention,warnings};
}

// A compact, local check after authoring. No PNG encoding or AI request.
export async function checkAngles(p,{signal}={}) {
  const {views,retention,warnings}=await sampleViews(p,160,signal);
  return {...views,retention,warnings};
}

const whiteRisk=f=>f.white>.16&&f.coverage>.005;
const cropRisk=f=>f.edgeEnergy>.018&&f.coverage>.005;

// A deliberate, bounded second pass. Keep the quick authoring check small.
// Columns follow directions. Each row uses its own peak for normalization.
export async function inspectSweep(p,{width=256,signal,directional=false}={}) {
  validate(p);
  if(!Number.isInteger(width)||width<128||width>256||typeof directional!=='boolean') throw Error(tr('quality.capture'));
  const layers=timeline(p.layers),{times,coverage}=samplePlan(p);
  const shots=[],rows=[],warnings=[];
  for(const time of times) {
    signal?.throwIfAborted();
    const frames=await capture(p,[...multiview(p,{time}),view(time)],width,signal);
    const focus=frames.pop(),result=evaluateAxes(layers,focus.info,frames);
    const max=Math.max(...frames.map(f=>f.info.energy));
    const visible=frames.some(f=>f.info.coverage>=.0005)||focus.info.coverage>=.0005;
    const flags=directional?[]:result.warnings;
    for(const [code,risk] of [['white',whiteRisk],['crop',cropRisk]]) {
      const axes=frames.filter(f=>risk(f.info)).map(f=>f.info.direction);
      if(axes.length) flags.push({code,time,directions:axes,message:tr('quality.'+code)});
    }
    if(!visible) flags.push({code:'empty',time,message:tr('quality.empty')});
    for(const f of frames) {
      const metrics=f.info;
      metrics.relative=max>0?round(metrics.energy/max):null;
      metrics.flags=flags.filter(w=>!w.directions||w.directions.includes(metrics.direction)).map(w=>w.code);
    }
    warnings.push(...flags);
    rows.push({...result.views,retention:max>0?result.retention:null,visible,flags});
    shots.push(...frames);
  }
  signal?.throwIfAborted();
  const {layout,image}=pack(shots,width,Math.round(width*9/16),directions.length);
  const candidates=rows.filter(row=>row.visible&&row.retention!==null);
  const lowest=candidates.sort((a,b)=>a.retention-b.retention)[0];
  return {image,meta:{layout,frames:shots.map(f=>f.info),rows,warnings,directional,coverage,
    lowest:lowest?{time:lowest.time,direction:lowest.weakest,retention:lowest.retention}:null}};
}

export async function inspect(p,{width=320,signal,time}={}) {
  const {shots,frames,views,retention,warnings}=await sampleViews(p,width,signal,time,true);
  const {layout,image}=pack(shots,width,Math.round(width*9/16),3);
  const layers=timeline(p.layers);
  const warn=(code,message,extra={})=>warnings.push({code,message,...extra});
  const stat=key=>Math.max(...frames.map(f=>f[key]));
  const hot=frames.filter(whiteRisk);
  if(hot.length) {
    const indices=layers.flatMap((l,i)=>hot.some(frame=>isActive(l,frame.time))?[i]:[]);
    warn('white',tr('quality.white'),{time:hot[0].time,layers:indices});
  }
  const cropped=frames.filter(cropRisk);
  if(cropped.length) warn('crop',tr('quality.crop'),{time:cropped[0].time});
  // Playback wraps at duration. Sampling that half-open endpoint would
  // mistake a deliberately retired one-shot for a broken loop.
  const lastFrame=p.duration-1/60;
  const checks=[0,lastFrame];
  layers.forEach((l,i)=>{
    if(!l.enabled) return;
    const delay=l.delay??0,life=l.life+(l.motion==='volume'?l.linger??0:0);
    if(delay>=p.duration) warn('late',tr('quality.late',{layer:l.name}),{layer:i});
    else if(!continuous(l)&&delay+life>p.duration+.04) warn('cut',tr('quality.cut',{layer:l.name}),{layer:i});
    if(delay>0&&delay<p.duration&&checks.length<8&&!checks.some(t=>Math.abs(t-delay)<.085)) checks.push(delay);
    if(['rock','shader','volume'].includes(l.motion)&&delay+life<p.duration&&checks.length<8) checks.push(delay+life);
  });
  const probes=await capture(p,checks.slice(0,6).flatMap(t=>[view(Math.max(0,t-1/60)),view(Math.min(lastFrame,t+1/60))]),160,signal);
  let jump=0,jumpAt=0;
  for(let j=0;j<probes.length;j+=2) {
    const delta=change(probes[j].rgb,probes[j+1].rgb);
    if(delta>jump) {jump=delta;jumpAt=checks[j/2];}
  }
  const seam=change(probes[0].rgb,probes[3].rgb);
  if(jump>.055) warn('jump',tr('quality.jump'),{time:round(jumpAt)});
  if(p.loop&&seam>.025) warn('loop',tr('quality.loop'));
  const quads=layers.reduce((v,l)=>v+quadCount(l),0);
  if(quads>22000) warn('cost',tr('quality.cost'));
  const performance=drawReport(p,shots);
  const report={layout,frames,warnings,views,performance,coverage:samplePlan(p).coverage,
    summary:{particles:total(p),quads,screens:performance.screens,cacheBytes:performance.gas?.rawBytes??0,retention,coverage:stat('coverage'),white:stat('white'),edge:stat('edge'),jump,loopDelta:p.loop?seam:null}};
  return {image,meta:report};
}

// A conservative, editable alternative. Preserve layers, seed and trajectories.
export const adjustments=['frame','highlights','tail','loop'];
export function tune(p,report,budget=total(p),profile,options) {
  if(options!==undefined&&(profile!==undefined||!Array.isArray(options)||options.length>adjustments.length||
    options.some(key=>!adjustments.includes(key))||new Set(options).size!==options.length))
    throw Error(tr('quality.capture'));
  if(profile!==undefined) return validate(optimizeDraw(p,report,profile,budget));
  const next=structuredClone(p);
  const enabled=key=>(options??adjustments.slice(0,3)).includes(key);
  const risk=code=>report.warnings.some(w=>w.code===code);
  if(enabled('frame')&&risk('crop')) next.span=Math.min(2000,Math.ceil(next.span*1.18));
  const bright=report.warnings.find(w=>w.code==='white');
  if(enabled('highlights')&&bright) next.layers.forEach((l,index)=>{
    if(!l.locked&&l.enabled&&l.motion!=='rock'&&(!bright.layers||bright.layers.includes(index)))
      l.glow=Math.max(.01,round(l.glow*.77));
  });
  if(enabled('tail')&&(risk('late')||risk('cut'))) {
    const end=timeline(next.layers).reduce((t,l)=>l.enabled&&!continuous(l)?Math.max(t,(l.delay??0)+l.life+(l.motion==='volume'?l.linger??0:0)):t,p.duration);
    next.duration=Math.min(30,Math.ceil(end*100)/100);
  }
  // An explicit opt-in for independent emitters only. Do not retime linked
  // events or attempt to turn a one-shot into a repeating motion.
  if(enabled('loop')&&p.loop&&risk('loop')) next.layers.forEach((l,i)=>{
    if(l.locked||!l.enabled||!continuous(l)||l.delay>0||l.trigger>=0||
      next.layers.some(other=>other.trigger===i)) return;
    const cycles=Math.max(1,Math.round(next.duration/l.life));
    const life=next.duration/cycles;
    if(life>=.1&&life<=20&&Math.abs(life/l.life-1)<=.2) l.life=life;
  });
  const floor=next.layers.reduce((n,l)=>n+(l.locked?l.count:1),0);
  if(budget<floor) throw Error(tr('quality.budget'));
  if(total(next)>budget) {
    const ratio=(budget-floor)/(total(next)-floor);
    for(const l of next.layers) {
      if(l.locked) continue;
      const count=l.count;
      l.count=1+Math.floor((count-1)*ratio);
      if(l.count<count&&!['volume','ice','fireball','horizon','wave','ground','shader'].includes(l.motion))
        l.size=Math.min(100,round(l.size*Math.min(1.6,Math.sqrt(count/l.count))));
    }
  }
  return validate(next);
}
