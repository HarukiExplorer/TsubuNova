import {continuous,timeline} from '../web/timing.mjs';
const clamp=(n,a,b)=>Math.max(a,Math.min(n,b));
const round=x=>+x.toFixed(4);

// Preserve the original six timings when they already cover the scene.
function anchors(layers,duration) {
  const events=layers.filter(l=>l.enabled&&(l.delay??0)>0&&l.delay<duration);
  const peak=events.sort((a,b)=>{
    const score=l=>events.filter(e=>Math.abs(e.delay-l.delay)<.13).length+(l.motion==='volume'?1:0);
    return score(b)-score(a)||a.delay-b.delay;
  })[0]?.delay;
  const d=duration;
  const times=peak!=null?[
    peak*.5,peak-Math.min(.12,peak*.15),peak+.045,peak+(d-peak)*.19,peak+(d-peak)*.46,peak+(d-peak)*.82
  ]:[.075,.22,.4,.55,.72,.9].map(f=>d*f);
  // A short burst can end before the first regular sample.
  const first=layers.filter(l=>l.enabled&&!continuous(l)&&(l.delay??0)<d)
    .map(l=>(l.delay??0)+l.life*.38).sort((a,b)=>a-b)[0];
  if(first!=null&&first<times[0]) times[0]=first;
  // Avoid rounding out of a very short clip or past its last valid instant.
  return times.map(t=>Math.min(d,round(clamp(t,0,d*.999)))).sort((a,b)=>a-b);
}

function windows(layers,duration) {
  return layers.flatMap((l,index)=>{
    const start=l.delay??0;
    if(!l.enabled||start>=duration) return [];
    const end=Math.min(duration,continuous(l)?duration:start+l.life+(l.motion==='volume'?l.linger??0:0));
    // Stay clear of the first/last fade frames. In particular, a burst can
    // have zero size at the exact cue. Only visible clip time is eligible.
    const at=f=>round(start+(end-start)*f);
    return [{index,name:l.name,start,end,lo:at(.12),hi:at(.82),time:at(.5)}];
  });
}
const within=(w,t)=>w.start<t&&t<w.end&&w.lo<=t&&t<=w.hi;
const covered=(w,times)=>times.some(t=>within(w,t));

// Intervals are contiguous. A new point covers an interval for the first
// time iff its predecessor is outside it. This permits a small, exact
// dynamic program instead of trying combinations of 6 out of ~80 points.
function fillGaps(seed,events,duration) {
  if(new Set(seed).size===6&&seed.at(-1)<duration&&events.every(w=>covered(w,seed))) return seed;
  const candidates=[...new Set([...seed,...events.flatMap(w=>[w.lo,w.time,w.hi]),
    ...[.075,.22,.4,.55,.72,.9].map(f=>round(duration*f))])]
    .filter(t=>t>0&&t<duration).sort((a,b)=>a-b);
  const active=candidates.map(t=>events.filter(w=>within(w,t)));
  const skipped=events.filter(w=>!covered(w,seed));
  // New shots should land near the middle of an uncovered event. At its
  // leading edge even a strong pulse may still be hidden inside a mesh.
  const weights=skipped.map(w=>seed.some(t=>t>w.start&&t<w.end)?1:3);
  const offsets=candidates.map(t=>skipped.reduce((sum,w,i)=>
    sum+(within(w,t)?weights[i]*Math.abs(t-w.time)/(w.end-w.start):0),0)/
    Math.max(1,weights.reduce((a,b)=>a+b,0)));
  const gains=active.map(rows=>candidates.map(prev=>rows.filter(w=>!within(w,prev)).length));
  let prior=[];
  for(let k=0;k<seed.length;k++) {
    const next=[];
    for(let j=k;j<candidates.length;j++) {
      const time=candidates[j];
      // Count sampled layers first, then preserve as many existing snapshots
      // as possible, with the smallest displacement from the original shot.
      const cost=(time===seed[k]?0:1)+(Math.abs(time-seed[k])/duration+offsets[j]) / 12;
      if(!k) next[j]={points:[time],score:active[j].length*10-cost};
      else for(let i=k-1;i<j;i++) {
        const score=prior[i].score+gains[j][i]*10-cost;
        if(!next[j]||score>next[j].score) next[j]={points:[...prior[i].points,time],score};
      }
    }
    prior=next;
  }
  return prior.reduce((best,p)=>p.score>best.score?p:best).points;
}

export function samplePlan(p) {
  const layers=timeline(p.layers),events=windows(layers,p.duration);
  const times=fillGaps(anchors(layers,p.duration),events,p.duration);
  const missed=events.filter(w=>!covered(w,times)).map(({index,name,time})=>({index,name,time}));
  return {times,coverage:{eligible:events.length,sampled:events.length-missed.length,missed}};
}

export const sampleTimes=p=>samplePlan(p).times;
