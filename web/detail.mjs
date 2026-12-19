import {protectLocked} from './editing.mjs';
import {canTessellate,surfaceGrids,quadCount,serializeProject,total,validate} from './project.mjs';
import {tr} from './i18n.mjs';

const round=n=>Math.round(n*1000)/1000;

export const needsVolume=p=>p.look&&p.look.quality!=='legacy'&&p.layers.some(l=>l.motion==='volume'&&l.enabled);
export const cacheSettings=p=>({n:p.look?.quality==='high'?64:32,fps:p.look?.quality==='low'?12:18});

// Dimensions and sample counts match the FLX2 writer. The raw size describes
// the full sequence before compression, not the resident memory or ZIP size.
export function gasCost(p) {
  if(!needsVolume(p)) return null;
  const {n,fps}=cacheSettings(p);
  const frames=Math.ceil(p.duration*fps)+1;
  return {grid:n,frames,rawBytes:4*n**3*frames};
}

// Hardware-independent starting points. Locked layers, hidden alternatives and
// fixed meshes take precedence over soft targets. An explicit cap remains hard.
export const profiles={
  mobile:{grid:'low',particles:1200,quads:6000,screens:2,gas:'low'},
  balanced:{grid:'medium',particles:3000,quads:14000,screens:4,gas:'medium'},
  desktop:{particles:6000,quads:28000,screens:8,gas:'high'}
};
export function optimizeDraw(p,report,profile,budget) {
  if(typeof profile!=='string'||!Object.hasOwn(profiles,profile)) throw Error(tr('perf.invalid'));
  return fitDraw(p,report,profiles[profile],budget);
}
function fitDraw(p,report,goal,budget,density=1) {
  const next=structuredClone(p);
  const fixed=l=>l.locked||!l.enabled||l.count===1;
  const floor=next.layers.reduce((n,l)=>n+(fixed(l)?l.count:1),0);
  if(!Number.isInteger(budget)||budget<floor||budget>8192) throw Error(tr('perf.locked',{n:floor}));
  const hidden=p.layers.reduce((n,l)=>n+(l.enabled?0:l.count),0);
  const cap=Math.min(budget,Math.max(floor,goal.particles+hidden));
  if(goal.grid) {
    const size=surfaceGrids[goal.grid].quads;
    for(const l of next.layers) if(!l.locked&&l.enabled&&canTessellate(l)&&quadCount(l)>size)
      l.tessellation=goal.grid;
    // Near the JSON limit retain original grids rather than losing the clip.
    if(new TextEncoder().encode(serializeProject(next)).length>65536)
      next.layers=structuredClone(p.layers);
  }
  const stats=report.performance;
  const pressure=stats?Math.max(1,stats.screens/goal.screens):1;
  // Allocate fewer samples to thick layers when they dominate screen coverage.
  // Bisection fits the particle and quad budgets without dropping whole layers.
  const weights=p.layers.map((l,i)=>{
    if(fixed(l)) return 0;
    const fill=stats?(stats.layers[i]?.screens??0)/goal.screens:0;
    const crowd=1+Math.min(2,(pressure-1)*Math.min(1,fill));
    return Math.round((l.count-1)*density)/crowd;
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
  // On crowded mobile tiers reduce the smallest projected shells first.
  // Leave the large silhouette, textures, authored meshes and locks intact.
  if(goal.grid==='low') {
    const extent=l=>l.radius*Math.max(1,l.depth??1);
    const small=next.layers.filter(l=>l.enabled&&!l.locked&&l.tessellation==='low'&&canTessellate(l))
      .sort((a,b)=>extent(a)-extent(b));
    const initial=next.layers.map(l=>l.count);
    let estimated=allocate(1);
    for(const l of small) {
      if(estimated<=goal.quads) break;
      l.tessellation='compact';
      estimated-=surfaceGrids.low.quads-surfaceGrids.compact.quads;
    }
    // Large petals carry fine detail across the radial folds. Preserve
    // all 12 rings where a redistribution can pay for them without taking
    // particles from the spray or exceeding the original surface detail.
    const largest=small.at(-1);
    const upgrade=surfaceGrids.medium.quads-surfaceGrids.low.quads;
    const saving=surfaceGrids.low.quads-surfaceGrids.compact.quads;
    for(const l of [...small].reverse()) {
      if(l.surface!=='petals'||l.tessellation!=='low'||extent(l)<extent(largest)*.7||
          quadCount(p.layers[next.layers.indexOf(l)])<surfaceGrids.medium.quads) continue;
      const cheaper=small.filter(s=>s.tessellation==='low'&&extent(s)<extent(l)*.7);
      if(estimated+upgrade-cheaper.length*saving>goal.quads) continue;
      estimated+=upgrade;l.tessellation='medium';
      for(const patch of cheaper) {
        if(estimated<=goal.quads) break;
        patch.tessellation='compact';estimated-=saving;
      }
    }
    next.layers.forEach((l,i)=>{l.count=initial[i];});
    if(new TextEncoder().encode(serializeProject(next)).length>65536) next.layers=structuredClone(p.layers);
  }
  const startingQuads=next.layers.reduce((n,l)=>n+quadCount(l),0);
  const minQuads=allocate(0);
  const flexible=startingQuads-minQuads;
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

// Timing, seed, imported geometry and audio stay intact. Medium and Low can
// also use fewer patches on unlocked, procedurally generated curves.
export const levels={
  cinematic:null,
  ultra:{density:.88,particles:6500,quads:32000,gas:'high'},
  high:{density:.70,particles:4500,quads:22000,gas:'medium'},
  medium:{grid:'medium',density:.45,particles:2600,quads:12000,gas:'medium'},
  low:{grid:'low',density:.22,particles:1100,quads:5200,gas:'low'}
};

export function detailStats(p) {
  const visible=p.layers.filter(l=>l.enabled);
  const gas=gasCost(p);
  return {particles:total({layers:visible}),quads:visible.reduce((n,l)=>n+quadCount(l),0),
    cacheBytes:gas?.rawBytes??0,grid:gas?.grid??0};
}

export function detailLevels(p) {
  validate(p);
  const source=serializeProject(p),budget=total(p);
  let previous=p;
  return Object.entries(levels).map(([id,goal],slot)=>{
    const project=goal?fitDraw(p,{},goal,budget,goal.density):structuredClone(p);
    if(goal) {
      // Keep each layer at or below the previous count, even when an
      // expensive fixed mesh forces a different quad allocation.
      project.layers.forEach((l,i)=>{l.count=Math.min(previous.layers[i].count,l.count);});
      // Glow compensation can add a few bytes to an almost full project.
      if(new TextEncoder().encode(serializeProject(project)).length>65536)
        project.layers.forEach((l,i)=>{l.glow=p.layers[i].glow;});
      protectLocked(p,validate(project));
    }
    const stats=detailStats(project);
    const over=goal?['particles','quads'].filter(k=>stats[k]>goal[k]):[];
    if(goal&&stats.grid&&['low','medium','high'].indexOf(project.look.quality)>
      ['low','medium','high'].indexOf(goal.gas)) over.push('gas');
    previous=project;
    return {id,slot,project,changed:serializeProject(project)!==source,stats,over};
  });
}
