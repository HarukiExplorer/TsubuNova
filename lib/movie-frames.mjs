import {readFileSync} from 'node:fs';
import {camera,expose,kernel} from '../web/renderer.mjs';
import {prepareShot,shotMoment,shotPicture,startView} from '../web/shot-record.mjs';
import {shotAudio} from '../web/shot-audio.mjs';
import {movieAt,moviePlan,movieSound} from '../web/movie.mjs';
import {mixSound} from '../web/mix.mjs';
import {soundBank} from './game-audio.mjs';

// Use the editor's clock and audio ranges. Only the rasterizer and codec
// backend differ. A movie must not share mutable WASM state with previews.
export function prepareMovie(project,record,options={},samples) {
  const {size=360,fps=24,ratio='wide',orbit=0,sound=false,start=0,rate=1,quality='standard'}=options;
  if(rate!==1&&!record) throw Error('Select a replayId for slow motion.');
  const shot=record?prepareShot(project,record,undefined,rate):null;
  const duration=shot?.duration??project.duration;
  const {end=duration}=options;
  if(duration>30||end>duration) throw Error('Select up to 30 seconds within the clip.');
  if(sound&&project.layers.some(l=>l.enabled&&l.sfx?.voice==='sample'&&!samples?.has(l.sfx.sample)))
    throw Error('Use generated=true for MCP sound kits. Relink other WAVs in the editor or choose sound=false.');
  const view=shot?{...startView(),yaw:0}:startView();
  let plan;
  try {
    plan=moviePlan(Math.max(.5,duration),view,[],{
      start,end,size,fps,ratio,sound,quality,mode:orbit?'orbit':'still',orbit
    });
  } catch {
    throw Error('Check movie options and select a range of at least 0.05 seconds.');
  }
  return {project,plan,shot,samples};
}

export function moviePcm({project,plan,shot,samples}) {
  if(!plan.sound) return null;
  const spatial=shot?{yaw:shotMoment(shot,0).view.yaw}:{move:plan};
  const {channels}=mixSound(project,soundBank(),{...spatial,samples});
  const {data,frames}=movieSound(plan,shot?shotAudio(shot,channels):channels);
  const pcm=Buffer.alloc(frames*8);
  for(let i=0;i<frames;i++) {
    pcm.writeFloatLE(data[i],i*8);
    pcm.writeFloatLE(data[frames+i],i*8+4);
  }
  return pcm;
}

export async function* moviePixels({project,plan,shot},signal) {
  const high=project.look?.quality==='high'&&project.layers.some(l=>l.enabled&&l.motion==='volume');
  const file=high?'../web/tsubunova-hd.wasm':'../web/tsubunova.wasm';
  const core=await kernel(readFileSync(new URL(file,import.meta.url)));
  core.set(project);
  const {width:w,height:h,frames,quality}=plan;
  const fine=quality==='fine';
  const scale=fine&&Math.max(w,h)<=1280?2:1;
  for(let i=0;i<frames;i++) {
    signal.throwIfAborted();
    yield await expose(core,w,h,fine?2:1,offset=>{
      const view=movieAt(plan,i,offset*.5);
      const {time,cam}=shot?shotPicture(project,shot,view.time,w*scale,h*scale,view.yaw):
        {time:view.time,cam:camera(view,project,w*scale,h*scale)};
      return {frame:core.frame(project.seed,time,cam),cam};
    },undefined,true,scale);
  }
}
