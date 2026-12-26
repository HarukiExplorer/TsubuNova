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

// Suggestions use only the mixer gesture. Never copy a project or layer
// name into a request. Artists can edit any example before generating.
export const soundExamples={
  thunder:'A lightning strike up close, a sharp electrical snap at the start followed by deep rolling thunder bouncing between distant cliffs.',
  ice:'A thick sheet of lake ice splitting under tension. Deep resonant crack, fine splinters skittering across the frozen surface.',
  glass:'A thin glass sphere breaking on polished stone. Bright brittle shatter, tiny shards bouncing outwards and settling.',
  stone:'A heavy boulder crushing dry rock. Hard impact first, loose gravel tumbling down in diminishing bursts.',
  steel:'Two forged steel blades meeting edge to edge, a hard metallic attack, two distinct overtones ringing into silence.',
  wood:'An old tree trunk snapping under sudden strain, a hollow knock and rough strands of bark tearing away.',
  impact:'A single close heavy impact, tight leather slap over a deep body thump with a short dry decay.',
  fireball:'A volatile ball of flame igniting with a hollow punch, then surging past in a blast of turbulent air and crackling embers.',
  nova:'A star bursting in a brilliant pulse, deep pressure wave opening into a wide shimmering trail of glassy particles.',
  explosion:'A single outdoor blast. Sudden hard report, deep chest impact, dusty rumble, small fragments pattering onto stone.',
  leaves:'A gust lifting a handful of dry autumn leaves, papery rustle drifting past the microphone and falling still.',
  water:'A heavy drop hitting a still pool, hollow underwater plunk, crown of spray and delicate droplets falling back.',
  rain:'Dense warm rain striking a canopy of broad leaves, individual close drops against a soft rain bed.',
  flame:'A torch flaring into life, rushing gas, uneven licking flames and a few sharp pops of burning wood.',
  embers:'Hot coals breaking apart, intimate sizzling, small irregular glowing sparks popping into the air.',
  rush:'A blade slicing fast through air next to the listener, a narrow rising whistle and a short cloth flutter.',
  flight:'A fast projectile flying overhead, approaching air pressure, a crisp Doppler pass and a receding hiss.',
  charge:'Power gathering in a sci-fi capacitor, low pulsing hum rising in pitch and intensity then cutting off sharply.',
  orbit:'A smooth, rotating ring of magnetic energy, gently undulating low hum with fine electric filaments circling around it.',
  sparkle:'A handful of tiny crystalline sparks bursting at different distances, airy delicate high ticks fading in a soft cascade.',
  wind:'A cold mountain gust whistling through a narrow stone archway, turbulent low air with a fine breathy edge.',
  swirl:'A vortex sucking air and dust into its center, tightening spiral of rushing air, sudden hollow release.',
  bloom:'An enchanted flower opening, soft breath swelling into a luminous spray of tiny glass-like chimes.',
  electric:'A high-voltage arc jumping between metal contacts. Jagged onset, sizzling irregular pulses, one final sharp snap.'
};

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
