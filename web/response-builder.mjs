import {tr} from './i18n.mjs';
import {contacts} from './skill.mjs';
import {gameCues} from './timeline-range.mjs';
import {castLayout} from './cast.mjs';
import {timeline} from './timing.mjs';
import {validate} from './project.mjs';
import {runtime} from './runtime-schema.mjs';
import {responseLayers} from './response-layers.mjs';
import {skillSample} from './skill-samples.mjs';

// Replacement is allowed only on a factory copy made here. The user's
// project always takes the append path, even if it shares a sample ID.
export function buildResponse(source,branch,options) {
  return build(structuredClone(source),branch,options,false).project;
}

export function samplePreview(id,branch,options,skill) {
  const p=skillSample(id);
  if(skill) {
    p.skill=structuredClone(skill);
    validate(p);
  }
  return build(p,branch,options,true);
}

function build(p,branch,options,factory) {
  if(!p.skill||!contacts.includes(branch)) throw Error(tr('impact.invalid'));
  const id=p.skill.routes[branch];
  const cue=gameCues(p).find(c=>c.id===id);
  if(!cue||cue.loop||cue.end-cue.start<.35) throw Error(tr('impact.short'));
  const layers=timeline(p.layers);
  const inside=l=>(l.delay??0)>=cue.start-1e-6&&(l.delay??0)<cue.end-1e-6;
  const rig=castLayout(p);
  const core=rig&&layers[rig.core];
  const extra=responseLayers(p,options,cue.end-cue.start);
  let trimmed=0;
  if(factory) {
    // A custom binding may refer to flight or cancellation. Never replace
    // the launch, core, its trails or some unrelated, shared marker.
    if(!contacts.includes(id)||layers.some(l=>inside(l)&&l.castRole)) throw Error(tr('impact.invalid'));
    const ids=new Map();
    let kept=p.layers.filter((_,i)=>!inside(layers[i]));
    const shortage=kept.length+extra.length-runtime.MaxLayers;
    if(shortage>0) {
      // A few dense guard/ground variants fit only after omitting a
      // decorative afterglow or duplicate wave. Report this before apply.
      const hit=gameCues(p).find(c=>c.id==='hit');
      const ornaments=p.layers.filter((l,i)=>hit&&id!=='hit'&&!l.castRole&&!l.locked&&
        l.sfx?.voice==='silent'&&['burst','wave'].includes(l.motion)&&
        layers[i].delay>=hit.start-1e-6&&layers[i].delay<hit.end-1e-6&&
        !p.layers.some(child=>child.trigger===i)).reverse().slice(0,shortage);
      trimmed=ornaments.length;
      kept=kept.filter(l=>!ornaments.includes(l));
    }
    kept.forEach((l,i)=>ids.set(p.layers.indexOf(l),i));
    for(const l of kept) if(l.trigger>=0) {
      if(!ids.has(l.trigger)) throw Error(tr('impact.invalid'));
      l.trigger=ids.get(l.trigger);
    }
    p.layers=kept;
    if(rig) rig.core=ids.get(rig.core);
  }
  if(p.layers.length+extra.length>runtime.MaxLayers)
    throw Error(tr('impact.space',{needed:extra.length,free:runtime.MaxLayers-p.layers.length}));
  const end=core?(core.delay??0)+core.life:Infinity;
  const linked=end<=cue.start+1e-6;
  for(const layer of extra) {
    if(linked) {layer.trigger=rig.core;layer.event='end';}
    layer.delay=Math.max(0,+(layer.delay+cue.start-(linked?end:0)).toFixed(5));
    p.layers.push(layer);
  }
  return {project:validate(p),trimmed};
}
