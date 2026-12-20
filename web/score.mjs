import {continuous,timeline} from './timing.mjs';
import {recordings,sampleRate} from './foley.mjs';
import {gameCues} from './timeline-range.mjs';

// Each gesture has its own transient, body and optional detail. The second
// and third rows can arrive later and pan independently of the first strike.
// [choice, gain, onset in seconds, pitch in semitones, pan, travel]
export const gestures={
  thunder:[['clap crack',1],['thunder',.89,.039,-1,.1],['current',.27,.02,2,-.37,1]],
  ice:[['fracture splinter',.95],['hail shatter',.79,.055,-2,.17],['chip',.62,.147,3,-.47,1]],
  glass:[['shatter hail',.9],['chip',.57,.06,-4,.24],['spark',.22,.26,3,-.32]],
  stone:[['rock hammer',1],['rubble',.88,.017,-2,.14],['wood',.59,.113,-3,-.29]],
  steel:[['blade hammer',.88],['anvil',.75,.021,0,.19],['chip',.24,.057,1,-.3]],
  wood:[['wood',1],['thud',.72,.016,3],['rustle',.58,.095,-1,.23]],
  impact:[['punch thud',1],['hammer wood',.53,.018,1,.06],['chip',.34,.083,-1,-.38]],
  fireball:[['ignite',.92],['blast boom',1,.016,-1],['fire',.83,.061,0,.09,.24]],
  nova:[['flare',.93],['rumble',1,.009,2],['chimes',.6,.06,1,.21,.7]],
  explosion:[['blast boom',1],['rumble',.91,.019,-1],['rubble',.75,.091,1,.38,.32]],
  leaves:[['leaves rustle',.8],['forest',.55,0,0,-.09,.32],['flow',.19,.1,4,.25,-.72]],
  water:[['splash plunge',.8],['river',.62,.063],['drops',.6,.18,-1,.43]],
  rain:[['rain',.73],['river',.28,0,2,.18],['drops',.4,.25,4,-.31]],
  flame:[['ignite',.71],['fire',.9,.051,-1],['embers',.59,.08,0,.26,-.29]],
  embers:[['embers',.88],['fire',.38,0,3,-.12],['rustle',.38,.14,2,.24]],
  rush:[['whip pass gust',1,0,1,-.36,.95],['flow',.38,.011,2],['blade',.31,.082,1,.22]],
  flight:[['whip',.76],['pass gust',1,0,-2],['current',.29,.018,4,.15]],
  charge:[['charge',.88],['halo',.52,0,-2],['vacuum',.58,0,1,-.34,.65]],
  orbit:[['halo',.66,0,0,-.22,.55],['flow',.4,0,-2],['glint',.26,.17,0,.47,-.84]],
  sparkle:[['glint spark',.78],['chimes',.46,.1,2,-.22],['drops',.28,.33,5,.43]],
  wind:[['flow',.74],['forest',.64,0,1,-.2,.27],['gust',.42,.057,-1,.22,-.57]],
  swirl:[['vacuum',.8],['flow',.44,.004,-1,.24,-.6],['pass',.48,.087,2,-.38,.91]],
  bloom:[['spark glint',.7],['halo',.5,.018,2],['chimes',.48,.11,0,.27,.56]],
  electric:[['crack',.61],['current',.8,.015],['spark',.49,.06,4,.31,-.45]]
};
// The palette of a moving emitter is already present in old and new projects.
// Read the saturated end of a gradient so the launch and the tail can share
// an identity, even on a miss or when the user supplies a different impact.
const flights={
  fire:{
    charge:[['embers',.65,0,-2],['vacuum',.56,0,-3],['fire',.48,.064,2,.17]],
    flight:[['ignite',.98,0,2],['gust',.87],['fire',.6,.034,-2,-.09]]
  },
  frost:{
    charge:[['glint',.42,0,-3],['halo',.67,0,2],['chip',.42,.17,5,.16]],
    flight:[['blade',.68,0,5],['pass',.81],['chimes',.4,.035,3]]
  },
  storm:{
    charge:[['spark',.62,0,-4],['current',.79,0,2],['charge',.62,.025,1,.1]],
    flight:[['crack',.7,0,6],['whip',.88,0,-3],['current',.57,.04,-2]]
  }
};
function projectile(l) {
  if(warm(l)) return flights.fire;
  for(const color of [l.color,l.endColor]) {
    const [r,g,b]=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16));
    if(b>1.15*r&&g>1.2*r&&b>g) return flights.frost;
    if(b>1.17*g&&r>1.1*g) return flights.storm;
  }
}
export const styles=['natural','cinematic','game'];
export const mixDefaults={match:true,style:'cinematic',take:0,attack:1,body:1,detail:1,space:1};
export const cueDefaults={voice:'auto',gain:0,pitch:0,delay:0,pan:0};
export const soundLimits={gain:[-36,6,.5],pitch:[-12,12,.5],delay:[-.5,3,.005],pan:[-1,1,.01]};
export const layouts=['stereo','5.1','7.1.4'];

const warm=l=>[l.color,l.endColor].some(color=>{
  const [r,g,b]=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16));
  return r>b*1.65&&g>b*1.12&&r>g;
});
export function suggestVoice(l,{leaves=false,fire=false}={}) {
  if(l.shape==='petal') return 'leaves';
  const hot=warm(l);
  switch(l.motion) {
    case 'blade':return ({spark:'steel',star:'charge',mist:'rush',shard:'electric'})[l.shape];
    case 'beam':return ({spark:'electric',star:'charge',mist:'rush',shard:'steel'})[l.shape];
    case 'bolt':return 'thunder';
    case 'ice':return 'ice';
    case 'fireball':return 'fireball';
    case 'burst':return 'impact';
    case 'nova':return 'nova';
    case 'debris':case 'rock':return 'stone';
    case 'arc':return l.travel?'flight':'rush';
    case 'surge':case 'wave':return 'rush';
    case 'vortex':return leaves?'wind':'swirl';
    case 'volume':return l.shape==='dust'?'stone':l.shape==='star'?'explosion':hot?'flame':'wind';
    case 'fountain':return hot?'embers':'water';
    case 'rain':return hot?'embers':'rain';
    case 'shader':
      if(l.travel) return l.travel.x!==l.travel.toX||l.travel.y!==l.travel.toY?'flight':'charge';
      if(l.surface==='petals') return 'bloom';
      if(l.texture) return 'sparkle';
      return hot?'flame':'orbit';
    case 'orbit':
      if(fire&&hot) return 'flame';
      if(l.shape==='star') return 'sparkle';
      return leaves?'wind':'orbit';
    case 'drift':return l.shape==='star'?'sparkle':fire&&hot?'embers':'wind';
    case 'ground':return 'embers';
    case 'gather':return 'charge';
    case 'horizon':case 'infall':return 'swirl';
    default:return 'orbit';
  }
}

const weight=['thunder','ice','fireball','explosion','flight','charge','leaves','stone','nova','water','rain','sparkle','impact','bloom','rush','swirl','flame','wind','orbit','embers'];
const sustain=new Set(['rain','leaves','water','flame','embers','orbit','wind','swirl','bloom','charge','flight','electric']);
// Independent skill regions can be played in any order. Only split gaps
// or touching intervals. Overlapping named cues share the same audio.
export function skillCuts(project) {
  if(!project.skill) return [];
  const ranges=gameCues(project);
  const cuts=new Set(ranges.flatMap(c=>[c.start,c.end]));
  return [...cuts].filter(t=>t>0&&t<project.duration&&!ranges.some(c=>c.start<t&&t<c.end)).sort((a,b)=>a-b);
}
function edge(cuts,start) {
  const sample=Math.round(start*sampleRate);
  return cuts.find(t=>Math.round(t*sampleRate)>sample)??Infinity;
}

export function cueSheet(project,solo) {
  const cuts=skillCuts(project);
  const layers=timeline(project.layers);
  const enabled=layers.filter(l=>l.enabled);
  const leaves=enabled.some(l=>l.shape==='petal');
  const fire=!leaves&&enabled.some(l=>['rain','volume','vortex','fireball'].includes(l.motion)&&warm(l));
  const events=[];
  layers.forEach((l,index)=>{
    const s=l.sfx;
    if(!l.enabled||s?.voice==='silent'||(solo!==undefined&&index!==solo)) return;
    const kind=s?.voice&&s.voice!=='auto'?s.voice:suggestVoice(l,{leaves,fire});
    const at=(l.delay??0)+(s?.delay??0);
    const start=Math.max(0,at);
    const skip=kind==='sample'?Math.max(0,-at):0;
    if(start>=project.duration) return;
    const loop=kind==='sample'?!!s?.repeat:sustain.has(kind);
    const until=continuous(l)&&loop?project.duration:start+l.life+(l.linger??0);
    const end=Math.min(project.duration,until,edge(cuts,start));
    events.push({index,start,end,kind,loop,...(skip?{skip}:{}),gain:10**((s?.gain??0)/20),explicit:!!s,rank:weight.indexOf(kind)});
  });
  const cues=[];
  for(const c of events.sort((a,b)=>a.start-b.start)) {
    const twin=!c.explicit&&cues.find(x=>!x.explicit&&x.kind===c.kind&&x.end>=c.start&&edge(cuts,x.start)===edge(cuts,c.start)&&(x.loop||c.start-x.start<.085));
    if(twin) twin.end=Math.max(twin.end,c.end);
    else cues.push(c);
  }
  // Keep separately timed beats. At a simultaneous event let the defining
  // material cut through a large stack of generic flash and debris layers.
  for(const c of cues) {
    if(c.explicit) continue;
    const earlier=cues.filter(x=>!x.explicit&&x.rank<c.rank&&edge(cuts,x.start)===edge(cuts,c.start)&&Math.abs(x.start-c.start)<.115);
    if(earlier.length) c.gain*=.41/earlier.length;
    if(c.kind==='impact'&&earlier.some(x=>['ice','thunder','fireball','explosion','nova'].includes(x.kind))) c.gain=0;
    if(c.kind==='swirl'&&earlier.some(x=>x.kind==='charge')) c.gain=0;
  }
  return cues.filter(c=>c.gain>0);
}

function random(seed) {
  seed=(seed^seed>>>16)>>>0;
  seed=Math.imul(seed,0x7feb352d);
  seed=Math.imul(seed^seed>>>15,0x846ca68b);
  return ((seed^seed>>>16)>>>0)/4294967296;
}
const limit=(x,a,b)=>Math.max(a,Math.min(x,b));
const layers=['attack','body','detail'];
const profile={
  natural:[1,.82,.63,0,.34],
  cinematic:[1,1.14,.85,-1.85,.84],
  game:[1.13,.61,.96,1.3,.18]
};

export function score(project,mix={},solo) {
  const options={...mixDefaults,...project.audio,...mix};
  const [a,b,d,tune,space]=profile[options.style];
  const cuts=skillCuts(project);
  const result=[];
  for(const c of cueSheet(project,solo)) {
    const l=project.layers[c.index],s={...cueDefaults,...l.sfx};
    const seed=(project.seed??0)+c.index*89;
    const accent=s.voice==='auto'&&(c.kind==='charge'||c.kind==='flight')?projectile(l):null;
    const gesture=c.kind==='sample'?[[s.sample,1]]:accent?.[c.kind]??gestures[c.kind];
    const step=options.take+Math.floor(c.start*100);
    const intensity=limit(Math.sqrt(l.glow),.55,1.3);
    const flight=c.kind==='flight'||c.kind==='charge';
    for(const [i,[names,gain,delay=0,pitch=0,pan=0,sweep=0]] of gesture.entries()) {
      const custom=c.kind==='sample';
      const clip=names.split(' ');
      const variant=Math.floor(random(seed+i*75+1)*clip.length)+step;
      const name=clip[variant%clip.length];
      const rand=random(seed+i*133+1027*step)-.5;
      const start=c.start+delay+(i===2?.028*(rand+.5):0);
      if(start>=c.end) continue;
      const loop=custom?c.loop:!!recordings[name]?.[2];
      const rate=2**((pitch+s.pitch+(custom?0:tune+rand*(i===0?.72:1.54)))/12);
      const stretch=flight&&!loop&&(name==='charge'||name==='pass'||name==='gust'||name==='vacuum')?
        limit((recordings[name][1]/48000)/(c.end-c.start),.62,1.82)*2**(s.pitch/12):rate;
      const vol=custom?c.gain:c.gain*intensity*gain*[a,b,d][i]*options[layers[i]];
      if(!vol) continue;
      // A visual flash can last only a few frames. Let a recorded strike
      // decay after it while always respecting the end of the project.
      const tail=custom?(loop?c.end:project.duration):c.loop||loop?c.end:
        Math.max(c.end,start+(options.style==='game'?.67:recordings[name][1]/(48000*stretch)));
      result.push({name,custom,...(c.skip?{skip:c.skip}:{}),index:c.index,start,end:Math.min(tail,project.duration,edge(cuts,c.start)),loop,
        rate:stretch,gain:custom?vol:vol*limit(1+rand*(i===2?.29:.09),.8,1.2),
        pan:pan+s.pan+(custom?0:rand*(i===2?.48:.13)),sweep,role:layers[i],
        room:space*options.space*(i===0?.71:1)*(s.tone?.send??1),seed});
    }
  }
  return result;
}
