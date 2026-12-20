import {tr} from './i18n.mjs';

// Keep recording decode, playback and file export off the UI thread. No
// worker, samples or audio context are requested until an explicit gesture.
let worker,serial=0,context,library=0;
export function soundContext() {
  if(!context||context.state==='closed') context=new AudioContext();
  return context;
}
const requests=new Map(),linked=new Set();
export const recordingChanges=new EventTarget();
export function recordingStatus(p) {
  const ids=p.layers.flatMap(l=>l.sfx?.sample?[l.sfx.sample]:[]);
  return ids.some(id=>!linked.has(id))?'missing':ids.length?'linked':null;
}
function changed() {
  library++;
  recordingChanges.dispatchEvent(new Event('change'));
}
function broken() {
  worker?.terminate();worker=undefined;linked.clear();changed();
  for(const {reject} of requests.values()) reject(Error(tr('sound.error')));
  requests.clear();
}
export function soundJob(type,project,options) {
  return new Promise((resolve,reject)=>{
    if(!worker) {
      worker=new Worker(import.meta.webDemo?'/audio.js':'/audio-worker.mjs',{type:'module'});
      worker.onerror=broken;
      worker.onmessageerror=broken;
      worker.onmessage=({data:{key,error,data}})=>{
        const pending=requests.get(key);
        if(!pending) return;
        requests.delete(key);
        if(error) pending.reject(Error(tr(error)));
        else {
          if(pending.type==='forget') linked.delete(pending.id);
          if(pending.type==='link') linked.add(data.id);
          if(pending.type==='import-clips') for(const clip of data) linked.add(clip.id);
          if(['link','import-clips','forget'].includes(pending.type)) changed();
          pending.resolve(data);
        }
      };
    }
    const key=++serial;
    worker.postMessage({key,type,project,options},type==='link'||type==='preview'?[options.bytes.buffer]:[]);
    requests.set(key,{type,id:options?.id,resolve,reject});
  });
}
export function playbackBuffer(ctx,{channels,rate}) {
  const buffer=ctx.createBuffer(channels.length,channels[0].length,rate);
  channels.forEach((c,i)=>buffer.copyToChannel(c,i));
  return buffer;
}
async function prepare(ctx) {
  await soundJob('ready');
  return async(project,yaw)=>playbackBuffer(ctx,await soundJob('mix',project,{yaw}));
}

// The visual timeline owns the clock. The most recent playhead wins while
// rendering, and scrubs and speed changes can reuse the exact same buffer.
export function createAudition({open=soundContext,read=prepare,changed=()=>{},failed=()=>{}}={}) {
  let context,render,loading,pending=false,enabled=false,revision=0;
  let active,requested,cache,busy;
  function silence() {
    if(!active) return;
    const {source,volume}=active;
    active=undefined;
    const now=context.currentTime;
    volume.gain.cancelScheduledValues(now);
    volume.gain.setValueAtTime(volume.gain.value,now);
    volume.gain.linearRampToValueAtTime(0,now+.012);
    source.stop(now+.016);
  }
  function stop() {requested=undefined;silence();}
  function mute() {
    enabled=pending=false;revision++;
    stop();changed();
  }
  function error(e) {mute();failed(e);}
  async function toggle() {
    if(enabled) {mute();return false;}
    const request=++revision;
    enabled=pending=true;
    try {
      context??=open();
      const ready=context.resume();
      if(!render) loading??=read(context).finally(()=>{loading=undefined;});
      changed();
      const [,decoded]=await Promise.all([ready,render??loading]);
      render=decoded;
      if(request!==revision) return false;
      pending=false;changed();return true;
    } catch(e) {
      if(request===revision) error(e);
      return false;
    }
  }
  function same(a,b) {
    return !!a&&!!b&&a.project===b.project&&a.stamp===b.stamp&&a.yaw===b.yaw&&a.library===b.library;
  }
  function play(state) {
    const {time,rate}=state,now=context.currentTime;
    const left=(Math.min(state.end??Infinity,cache.buffer.duration)-time)/rate;
    if(left<=.0005) return;
    const source=context.createBufferSource(),volume=context.createGain();
    source.buffer=cache.buffer;
    source.playbackRate.value=rate;
    const level=context.createGain();
    level.gain.setValueAtTime(state.gain,now);
    source.connect(volume);volume.connect(level);level.connect(context.destination);
    const fade=Math.min(.003,left*.3);
    volume.gain.setValueAtTime(0,now);
    volume.gain.linearRampToValueAtTime(1,now+fade);
    volume.gain.setValueAtTime(1,now+left-fade);
    volume.gain.linearRampToValueAtTime(0,now+left);
    source.onended=()=>{source.disconnect();volume.disconnect();level.disconnect();};
    source.start(now,time);source.stop(now+left);
    active={...state,at:now,source,volume,level,last:time};
  }
  function sync(project,stamp,time,rate,playing,yaw=0,end,gain=1) {
    if(!enabled||pending||!playing||!project||context.state!=='running') {stop();return;}
    // Hold the listening direction for a take. A new loop or manual seek
    // uses the new camera without restarting during an orbit.
    const sameClip=requested?.project===project&&requested.stamp===stamp&&time>=requested.time;
    gain=Number.isFinite(gain)?Math.max(0,Math.min(1,gain)):0;
    const state={project,stamp,time,rate,end,library,gain,yaw:sameClip?requested.yaw:yaw};
    requested=state;
    const now=context.currentTime;
    if(same(active,state)&&active.end===end&&rate===active.rate&&time>=active.last&&Math.abs(active.time+(now-active.at)*rate-time)<.075*rate) {
      // Ramp charge gain without restarting playback or cancelling the
      // existing fade at the end of this game event.
      if(active.gain!==gain) {
        active.level.gain.setTargetAtTime(gain,now,.012);
        active.gain=gain;
      }
      active.last=time;return;
    }
    silence();
    if(same(cache,state)) {
      try {play(state);} catch(e) {error(e);}
      return;
    }
    if(busy) return busy;
    busy=render(project,state.yaw).then(buffer=>{
      if(!same(requested,state)||!enabled||context.state!=='running') return;
      cache={...state,buffer};
      play(requested);
    }).catch(e=>{if(same(requested,state)) error(e);}).finally(()=>{busy=undefined;});
    return busy;
  }
  return {toggle,stop,mute,sync,get enabled(){return enabled;},get pending(){return pending;}};
}
