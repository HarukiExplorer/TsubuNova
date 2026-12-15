import {continuous,timeline} from './timing.mjs';

// One local stereo recording, split into six-second sounds. Each cell has
// half a second of padding on both sides. All offsets are in seconds.
const cells=['thunder','ice','leaves','water','stone','rain','impact','flame','embers','rush','orbit','sparkle','wind','swirl','bloom'];
const single=new Set(['thunder','ice','stone','impact','rush']);
const priority=['thunder','ice','leaves','water','stone','rain','impact','bloom','swirl','flame','embers','orbit','rush','sparkle','wind'];
const levels={thunder:.73,ice:.94,leaves:.62,water:.53,stone:.79,rain:1,impact:.72,flame:.94,embers:1,rush:.71,orbit:.74,sparkle:.76,wind:.64,swirl:.84,bloom:.72};

function warm(l) {
  return [l.color,l.endColor].some(color=>{
    const [r,g,b]=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16));
    return r>b*1.65&&g>b*1.12&&r>g;
  });
}

function voice(layer,theme) {
  const {motion,shape}=layer;
  if(shape==='petal') return 'leaves';
  switch(motion) {
    case 'bolt':return 'thunder';
    case 'ice':return 'ice';
    case 'fireball':case 'burst':case 'nova':return 'impact';
    case 'debris':case 'rock':return 'stone';
    case 'surge':case 'arc':case 'wave':return 'rush';
    case 'vortex':return theme.leaves?'wind':'swirl';
    case 'volume':return shape==='dust'?'stone':warm(layer)?'flame':'wind';
    case 'fountain':return warm(layer)?'embers':'water';
    case 'rain':return warm(layer)?'embers':'rain';
    case 'orbit':case 'shader':
      if(theme.fire&&warm(layer)) return 'flame';
      if(layer.surface==='petals') return 'bloom';
      if(shape==='star'&&motion==='orbit') return 'sparkle';
      return theme.leaves?'wind':'orbit';
    case 'drift':return shape==='star'?'sparkle':theme.fire&&warm(layer)?'embers':'wind';
    case 'ground':return 'embers';
    default:return 'orbit';
  }
}

// Work from enabled layers and resolved trigger times, independently of
// file names or UI language. Limit the mix to three distinct textures.
export function cueSheet(project) {
  const layers=timeline(project.layers).filter(l=>l.enabled&&(l.delay??0)<project.duration);
  const leaves=layers.some(l=>l.shape==='petal');
  const fire=!leaves&&layers.some(l=>['rain','volume','vortex','fireball'].includes(l.motion)&&warm(l));
  const sounds=layers.map(l=>voice(l,{leaves,fire}));
  const order=priority.filter(k=>sounds.includes(k));
  const excluded=order.includes('ice')?['impact','orbit']:order.includes('thunder')?['impact','stone']:[];
  const mix=order.filter(k=>!excluded.includes(k)).slice(0,3);
  const cues=[];
  for(const [index,kind] of mix.entries()) {
    const gain=levels[kind]*(mix.length===1?1:[.9,.49,.27][index]);
    const loop=!single.has(kind);
    const events=layers.filter((_,i)=>sounds[i]===kind).sort((a,b)=>(a.delay??0)-(b.delay??0));
    let last;
    for(const layer of events) {
      const start=layer.delay??0;
      const end=continuous(layer)?project.duration:Math.min(project.duration,start+layer.life+(layer.linger??0));
      // Consolidate simultaneous bursts without bridging silent gaps.
      if(last&&start<=last.end&&(loop||start-last.start<.12)) {
        last.end=Math.max(end,last.end);
        continue;
      }
      if(last&&!loop) last.end=Math.min(start,last.end);
      last={kind,gain,start,end,loop,offset:cells.indexOf(kind)*7+.5};
      cues.push(last);
    }
  }
  return cues.sort((a,b)=>a.start-b.start);
}

async function loadBank(ctx) {
  const response=await fetch('/preview-se.mp3');
  if(!response.ok) throw Error('Audio unavailable');
  const bank=await ctx.decodeAudioData(await response.arrayBuffer());
  if(Math.abs(bank.duration-7*cells.length)>.12||bank.numberOfChannels!==2) throw Error('Unexpected audio format');
  return bank;
}

// The visual timeline is authoritative. Only re-schedule on a cut, speed
// change, loop or observable drift, never once per animation frame.
export function createAudition({open=()=>new AudioContext(),read=loadBank,changed=()=>{},failed=()=>{}}={}) {
  let context,bank,loading,pending=false,enabled=false,active,revision=0;
  const voices=new Set();
  function stop() {
    active=undefined;
    if(!voices.size) return;
    const now=context.currentTime;
    for(const {source,volume} of voices) {
      const level=volume.gain.value;
      volume.gain.cancelScheduledValues(now);
      volume.gain.setValueAtTime(level,now);
      volume.gain.linearRampToValueAtTime(0,now+.014);
      source.stop(now+.018);
    }
    voices.clear();
  }
  function mute() {
    enabled=pending=false;
    revision++;
    stop();changed();
  }
  function error() {
    mute();failed();
  }
  async function toggle() {
    if(enabled) {mute();return false;}
    const request=++revision;
    enabled=pending=true;
    try {
      // This is the only context creation and resume path. It is called
      // directly by a user gesture, including in the parts dialog.
      context??=open();
      const ready=context.resume();
      if(!bank) loading??=read(context).finally(()=>{loading=undefined;});
      changed();
      const [,decoded]=await Promise.all([ready,bank??loading]);
      bank=decoded;
      if(request!==revision) return false;
      pending=false;
      changed();
      return true;
    } catch {
      if(request===revision) error();
      return false;
    }
  }
  function play(cue,time,rate,now) {
    const from=Math.max(cue.start,time);
    const until=cue.loop?cue.end:Math.min(cue.end,cue.start+6);
    if(from>=until) return;
    const begin=now+(from-time)/rate,finish=now+(until-time)/rate;
    const source=context.createBufferSource(),volume=context.createGain();
    source.buffer=bank;
    source.playbackRate.value=rate;
    source.loop=cue.loop;
    source.loopStart=cue.offset;
    source.loopEnd=cue.offset+6;
    const fade=Math.min(.012,(finish-begin)/3);
    volume.gain.value=0;
    volume.gain.setValueAtTime(0,begin);
    volume.gain.linearRampToValueAtTime(cue.gain,begin+fade);
    volume.gain.setValueAtTime(cue.gain,finish-fade);
    volume.gain.linearRampToValueAtTime(0,finish);
    source.connect(volume);volume.connect(context.destination);
    const handle={source,volume};
    voices.add(handle);
    source.onended=()=>{
      source.disconnect();volume.disconnect();voices.delete(handle);
    };
    source.start(begin,cue.offset+(from-cue.start)%6);
    source.stop(finish);
  }
  function sync(project,stamp,time,rate,playing) {
    if(!enabled||pending||!playing||!project||context.state!=='running') {stop();return;}
    const now=context.currentTime;
    if(active?.project===project&&active.stamp===stamp&&rate===active.rate&&time>=active.last&&
        Math.abs(active.time+(now-active.at)*rate-time)<.075*rate) {
      active.last=time;
      return;
    }
    stop();
    try {
      const cues=cueSheet(project);
      active={project,stamp,at:now,time,last:time,rate};
      for(const cue of cues) play(cue,time,rate,now);
    } catch {error();}
  }
  return {toggle,stop,mute,sync,get enabled(){return enabled;},get pending(){return pending;}};
}
