import {captureView,cameraMove,viewAt} from './views.mjs';

export const movieRatios=['wide','vertical','square'];
export const movieModes=['still','orbit','move'];
export const movieRates=[24,30,60];
export const movieSizes=[360,720,1080];
const within=(v,a,b)=>Number.isFinite(v)&&v>=a&&v<=b;
const fail=()=>{throw Error('movie.options');};
export function moviePlan(duration,view,slots=[],options={}) {
  const {format='mp4',mode='still',ratio='wide',size=720,fps=30,loops=1,orbit=360,
    sound=false,quality='standard',start=0,end=duration}=options;
  if(!within(duration,.5,30)||!['webm','mp4'].includes(format)||!movieRates.includes(fps)||
     !movieModes.includes(mode)||!movieRatios.includes(ratio)||!movieSizes.includes(size)||
     !Number.isInteger(loops)||!within(loops,1,4)||!within(orbit,-360,360)||
     typeof sound!=='boolean'||!['standard','fine'].includes(quality)) fail();
  const wide=size*16/9;
  const width=ratio==='wide'?wide:size,height=ratio==='vertical'?wide:size;
  const saved=view&&captureView(view,0);
  if(!saved) fail();
  let keys;
  if(mode==='move') {
    if(!Array.isArray(slots)||slots.length>3) fail();
    const marks=slots.filter(Boolean).map(k=>captureView(k,k.time));
    if(marks.some(k=>!k)) fail();
    const move=cameraMove(marks,duration);
    if(!move.keys) throw Error(move.reason);
    keys=move.keys;
  }
  const a=keys?keys[0].time:start,b=keys?keys.at(-1).time:end;
  if(!within(a,0,duration)||!within(b,0,duration)||b-a<.05-1e-8||(b-a)*loops>30+1e-8) fail();
  // An integral number of frames and 48 kHz samples for each loop.
  const count=Math.round((b-a)*fps);
  const frames=count*loops;
  if(!count||frames>30*fps) fail();
  return {format,mode,ratio,width,height,fps,frames,count,loops,sound,quality,
    start:a,end:b,keys,view:saved,turn:mode==='orbit'?orbit*Math.PI/180:0};
}

export function movieView(plan,time) {
  if(plan.keys) return viewAt(plan.keys,time);
  const u=Math.max(0,Math.min(1,(time-plan.start)*plan.fps/plan.count));
  return {...plan.view,time,yaw:plan.view.yaw+plan.turn*u};
}
export function movieAt(plan,i,offset=0) {
  const time=plan.start+((i%plan.count)+offset)/plan.fps;
  return movieView(plan,Math.min(plan.end,Math.max(plan.start,time)));
}

export function movieSound(plan,channels) {
  if(!plan.sound||channels?.length!==2||channels.some(x=>!(x instanceof Float32Array)||x.length>30*48000))
    throw Error('movie.encode');
  const n=plan.count*48000/plan.fps,frames=n*plan.loops;
  if(!Number.isInteger(frames)||frames<1||frames>30*48000) fail();
  const data=new Float32Array(frames*2);
  const start=Math.round(48000*plan.start),end=Math.round(48000*plan.end);
  for(const [c,clip] of channels.entries()) {
    const length=Math.min(clip.length,end,start+n)-start;
    if(length<4) throw Error('movie.encode');
    const fade=Math.min(Math.floor(length/4),144);
    for(let i=0;i<length;i++) {
      const gain=Math.min(1,i/fade,(length-i-1)/fade);
      data[c*frames+i]=clip[start+i]*gain;
    }
    for(let loop=1;loop<plan.loops;loop++) data.copyWithin(c*frames+loop*n,c*frames,c*frames+n);
  }
  return {data,frames};
}

// Ask the local codec implementation for this size, frame rate and audio
// format. A silent movie must never require an audio encoder.
export async function codecOptions(plan) {
  if(!globalThis.VideoEncoder||!globalThis.VideoFrame||!globalThis.OffscreenCanvas) return null;
  const {width,height,fps,format,sound}=plan;
  const mp4=format==='mp4';
  const bitrate=Math.round(Math.max(1800000,width*height*(mp4?10:8)*Math.sqrt(fps/30)));
  let video;
  for(const codec of mp4?['avc1.42002a','avc1.42e02a']:['vp09.00.41.08','vp8']) {
    const opt={codec,width,height,framerate:fps,bitrate,latencyMode:'quality',...(mp4?{avc:{format:'avc'}}:{})};
    try {if((await VideoEncoder.isConfigSupported(opt)).supported) {video=opt;break;}} catch {}
  }
  if(!video) return null;
  if(!sound) return {video};
  const audio={codec:mp4?'mp4a.40.2':'opus',numberOfChannels:2,sampleRate:48000,bitrate:192000};
  try {
    if(globalThis.AudioEncoder&&globalThis.AudioData&&(await AudioEncoder.isConfigSupported(audio)).supported)
      return {video,audio};
  } catch {}
  return null;
}
