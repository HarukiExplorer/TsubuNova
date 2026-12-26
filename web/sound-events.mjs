import {tr} from './i18n.mjs';
import {contacts} from './skill.mjs';
import {timeline} from './timing.mjs';
import {cueSheet} from './score.mjs';
import {gameCues} from './timeline-range.mjs';

// Assign an editable, distinct layer to each stage. Never overwrite locked
// layers, disabled layers or audio the user already linked. Prefer a voice
// already sounding in that region, then the latest layer for the tail.
const round=n=>Math.round(n*10000)/10000;
export function planSounds(project,branch='hit') {
  if(!project.skill||!contacts.includes(branch)) return [];
  const cues=gameCues(project);
  const layers=timeline(project.layers);
  const used=new Set(),events=[];
  const voices=cueSheet(project);
  const seen=new Set();
  for(const signal of ['charge','release',branch,'tail']) {
    const id=project.skill.routes[signal==='tail'?branch:signal];
    const range=cues.find(c=>c.id===id);
    if(!range||signal!=='tail'&&seen.has(id)) continue;
    seen.add(id);
    const tail=signal==='tail',span=range.end-range.start;
    const start=tail?range.start+span*.56:range.start;
    if(tail&&span<.35) continue;
    const options=[];
    for(const [index,l] of layers.entries()) {
      const base=l.delay??0;
      if(!l.enabled||l.locked||l.sfx?.sample||used.has(index)||
          base<range.start-1e-6||base>=range.end-1e-6) continue;
      const delay=round(start-base);
      if(delay<-.5||delay>3) continue;
      const voice=voices.find(c=>c.index===index);
      const cost=Math.abs(start-base)+(voice?0:span);
      options.push({index,delay,cost,kind:voice?.kind??'impact'});
    }
    options.sort((a,b)=>a.cost-b.cost||a.index-b.index);
    if(!options.length) continue;
    const {index,delay,kind}=options[0];
    used.add(index);
    const seconds=Math.max(.5,Math.min(6,Math.ceil((range.end-start)*100-1e-6)/100));
    events.push({signal,index,delay,seconds,kind});
  }
  return events;
}

export function eventText(signal,kind,examples) {
  const role={
    charge:'Tension rising into a charge. A continuous texture that can loop.',
    release:'Immediate launch, sharp transient with a quick accelerating pass-by.',
    hit:'A single hard contact on the first frame. Focus on weight and attack.',
    guard:'Abrupt shield deflection with a short bright glancing ring.',
    ground:'Immediate ground impact and a scattering of fragments.',
    tail:'A soft fading aftermath. Fine material settling. No initial hit.'
  };
  const texture=examples[kind]??examples.impact;
  return [role[signal],texture,'Isolated sound effect. No music or speech.'].join(' ').slice(0,450);
}

export function withTake(layer,id,event) {
  if(layer.locked||!layer.enabled) throw Error(tr('sfx.invalid'));
  layer.sfx={...layer.sfx,voice:'sample',sample:id};
  delete layer.sfx.trim;
  if(event) {
    layer.sfx.delay=event.delay;
    layer.sfx.repeat=event.signal==='charge';
  }
}
