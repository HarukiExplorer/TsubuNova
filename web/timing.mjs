import {channelId,choices} from './runtime-schema.mjs';
import {tr} from './i18n.mjs';
// UI, rendering, diagnostics, MCP and exporters all use the same event graph.
// Layer indices never depend on visibility. Resolve once per edit, not per vertex.
export const travelKeys=['x','y','z','toX','toY','toZ','lift'];
// Relative control points keep an existing lift arc exactly intact when both
// offsets are zero. The Bernstein basis also makes a straight line the default.
export const handleKeys=['outX','outY','outZ','inX','inY','inZ'];
export const hasHandles=t=>!!t&&handleKeys.some(k=>t[k]!==undefined);
export const travelValues=t=>[...travelKeys.map(k=>t[k]),...handleKeys.map(k=>t[k]??0)];
export const emptyTravel=()=>Object.fromEntries(travelKeys.map(k=>[k,0]));
export function pathPoint(t,u) {
  const d=1-u;
  const a=3*d*d*u,b=3*d*u*u;
  return [d*t.x+u*t.toX+a*(t.outX??0)+b*(t.inX??0),
    d*t.y+u*t.toY+a*(t.outY??0)+b*(t.inY??0),
    d*t.z+u*t.toZ+4*t.lift*d*u+a*(t.outZ??0)+b*(t.inZ??0)];
}
// The two inner handles are actual cubic Bézier control points, not samples.
export function pathControls(t) {
  const a=[t.x,t.y,t.z],b=[t.toX,t.toY,t.toZ];
  const offset=(p,q,r)=>p.map((v,i)=>(2*v+q[i]+(i===2?4*t.lift:0))/3+(t[handleKeys[i+r]]??0));
  return [a,offset(a,b,0),offset(b,a,3),b];
}
export const carriesTravel=l=>!['rock','volume','debris','horizon'].includes(l.motion);
// Mirror the mesh's default endpoints when switching to XYZ editing.
export const beamRoute=l=>l.travel??{x:-l.radius/2,y:0,z:-l.height/2,
  toX:l.radius/2,toY:0,toZ:l.height/2,lift:0};
export function positionAt(l,time) {
  const beam=l.motion==='beam';
  if(!beam&&!l.travel) return [0,0,0];
  let t=Math.max(0,Math.min(1,(time-(l.delay??0))/l.life));
  if(beam) {
    // Keep spatial audio on the moving front, including progress keys.
    t=l.trail>0?Math.max(0,Math.min(1,phase(l,time)*l.life/Math.min(l.trail,.75*l.life))):1;
    t=t*t*(3-2*t);
  }
  return pathPoint(beam?beamRoute(l):l.travel,t);
}
export const channels=choices('channel',channelId);
export const events={start:'event.start',end:'event.end',cue:'event.cue',follow:'event.follow'};
export const continuous=l=>['vortex','orbit','rain','drift','fountain'].includes(l.motion);
export const spatial=l=>['rock','volume'].includes(l.motion);
export const unitRange=c=>c==='progress'||c==='color';
// The fourth field of each key remains a signed 32-bit integer. Legacy
// linear/smooth are 0/1. Other values pack four 7-bit handle percentages.
const handles=k=>k.ease==='bezier'
  ?2+k.handles.reduce((bits,n,i)=>bits|(n<<(7*i)),0)
  :k.ease==='smooth'?1:0;
export const keyArgs=k=>[channelId[k.channel],k.at,k.value,handles(k)];

// Solve x(u) = f before sampling y(u). The handles stay in the unit square,
// so progress is monotonic and a segment can never overshoot its endpoints.
export function cubicEase(f,[x1,y1,x2,y2]) {
  if(f<=0||f>=1) return f;
  const axis=(u,a,b)=>3*u*(1-u)*((1-u)*a+u*b)*.01+u*u*u;
  let lo=0,hi=1,u;
  for(let j=0;j<22;j++) {
    u=(lo+hi)*.5;
    const x=axis(u,x1,x2);
    if(x===f) break;
    if(x<f) lo=u;else hi=u;
  }
  return axis(u,y1,y2);
}
export const follows=l=>l.trigger>=0&&l.event==='follow';

// The editor and library use the same normalized, editable envelope.
export const fadeShape=[[0,0],[.1,1],[.84,1],[1,0]];
export const smoothKeys=(channel,...points)=>points.map(([at,value])=>({channel,at,value,ease:'smooth'}));

// The first animation timestamp can precede synchronous initialization.
// Never rewind the playhead or jump across a long background-tab stall.
export function previewStep(now,previous=now) {
  return Math.max(0,Math.min(.1,(now-previous)/1000));
}

function checkTrack(l,i) {
  const last=new Map();
  for(const k of l.keys??[]) {
    const a=last.get(k.channel);
    const fail=why=>{throw Error(tr('timing.layer',{n:i+1,track:tr(channels[k.channel]),reason:why}));};
    if((k.ease==='bezier')!==(k.handles!==undefined)) fail(tr('curve.badHandles'));
    if(k.channel==='heat'&&l.motion!=='volume') fail(tr('timing.volume'));
    if(unitRange(k.channel)&&k.value>1) fail(tr('timing.range'));
    if(a && k.at-a.at<.00009) fail(tr('timing.order'));
    if(k.channel==='progress'&&(!a&&(k.at!==0||k.value!==0)||a&&k.value<a.value)) fail(tr('timing.progress'));
    if(follows(l)&&k.channel==='progress') fail(tr('timing.follow'));
    last.set(k.channel,k);
  }
  const end=last.get('progress');
  if(end&&(end.at!==1||end.value!==1)) throw Error(tr('timing.endpoint'));
}
const round=n=>+n.toFixed(8);
export function timeline(layers) {
  const done=[],stack=new Set();
  function resolve(i) {
    if(done[i]) return done[i];
    if(stack.has(i)) throw Error(tr('timing.cycle'));
    const l=layers[i];
    if(!l) throw Error(tr('timing.missing'));
    checkTrack(l,i);
    if(l.event==='cue'&&(!(l.trigger>=0)||!Number.isFinite(l.cueAt)||l.cueAt<0||l.cueAt>1)||
       l.event!=='cue'&&l.cueAt!=null) throw Error(tr('flow.invalid'));
    if(!(l.trigger>=0)) return done[i]=l;
    stack.add(i);
    const p=resolve(l.trigger);
    stack.delete(i);
    const portion=l.event==='end'?1:l.event==='cue'?l.cueAt:0;
    const out={...l,delay:round((p.delay??0)+p.life*portion+(l.delay??0))};
    if(follows(l)) {
      if(!spatial(l)||!spatial(p)) throw Error(tr('timing.pair'));
      for(const key of ['radius','height','offset','gravity','life']) out[key]=p[key];
      if(p.pose) out.pose=p.pose;
      else delete out.pose;
      if(l.motion==='volume'&&p.motion==='rock') out.obstacle=p.size;
      const progress=p.keys?.filter(k=>k.channel==='progress')??[];
      if(progress.length) out.keys=[...(l.keys??[]),...progress];
    }
    return done[i]=out;
  }
  return layers.map((_,i)=>resolve(i));
}
// Removing a parent freezes its child's last effective start and path. The
// remaining links keep pointing to their original parents after renumbering.
export function detach(l) {
  const {trigger,event,cueAt,obstacle,...rest}=l;
  return {...rest,delay:Math.min(30,l.delay??0)};
}
export function removeLayers(layers,indices) {
  if(!indices.length) return layers;
  const removed=new Set(indices), actual=timeline(layers);
  const shift=i=>i-indices.filter(j=>j<i).length;
  return layers.flatMap((l,i)=>{
    if(removed.has(i)) return [];
    if(!(l.trigger>=0)) return [l];
    return [removed.has(l.trigger)?detach(actual[i]):{...l,trigger:shift(l.trigger)}];
  });
}

export function curve(keys,channel,t,fallback=1) {
  let a;
  for(const k of keys??[]) {
    if(k.channel!==channel) continue;
    if(k.at>t) {
      if(!a) return k.value;
      let f=(t-a.at)/(k.at-a.at);
      if(a.ease==='smooth') f=f*f*(3-2*f);
      else if(a.ease==='bezier') f=cubicEase(f,a.handles);
      return a.value+(k.value-a.value)*f;
    }
    a=k;
  }
  return a?.value??fallback;
}
export function phase(l,time) {
  const t=(time-(l.delay??0))/l.life;
  if(t<0||!l.keys?.length) return t;
  const cycle=continuous(l)?Math.floor(t):0;
  return t-cycle>=1?t:cycle+curve(l.keys,'progress',t-cycle,t-cycle);
}
