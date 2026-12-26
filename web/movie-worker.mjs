import {validate} from './project.mjs';
import {camera,createRenderer,kernel} from './renderer.mjs';
import {codecOptions,movieAt,moviePlan,movieSound} from './movie.mjs';
import {prepareShot,shotPicture} from './shot-record.mjs';
import {shotAudio} from './shot-audio.mjs';
import {muxMovie,maxMovieBytes} from './movie-mux.mjs';

// Only the current frame and encoder queue are live as uncompressed
// pictures. Closing the dialog terminates this dedicated worker.
async function movie({project,view,slots,options,channels,replay}) {
  validate(project);
  const shot=replay?prepareShot(project,replay.record,replay.offset,replay.rate):null;
  if(shot&&(shot.duration>30||options.end>shot.duration||options.mode==='move')) throw Error('movie.options');
  const plan=moviePlan(shot?Math.max(.5,shot.duration):project.duration,view,slots,options);
  const config=await codecOptions(plan);
  if(!config) throw Error('movie.unsupported');
  const hd=project.look?.quality==='high'&&project.layers.some(l=>l.enabled&&l.motion==='volume');
  const response=await fetch(hd?'/tsubunova-hd.wasm':'/tsubunova.wasm');
  if(!response.ok) throw Error('movie.encode');
  const core=await kernel(await response.arrayBuffer());
  const {width:w,height:h,frames,fps}=plan;
  const canvas=new OffscreenCanvas(w,h),ctx=canvas.getContext('2d',{alpha:false});
  const fine=plan.quality==='fine',scale=fine&&Math.max(w,h)<=1280?2:1;
  const surface=new OffscreenCanvas(w*scale,h*scale),draw=createRenderer(surface,core,{full:true});
  draw.prepare(project);core.set(project);
  ctx.imageSmoothingQuality='high';
  const video=[],audio=[],meta={vp8:config.video.codec==='vp8'};
  let total=0,issue,encoder,sound,backend='';
  function output(track,list) {
    return (chunk,info)=>{
      if(issue) return;
      total+=chunk.byteLength;
      if(total>maxMovieBytes) {issue=Error('movie.size');return;}
      const config=info?.decoderConfig?.description;
      if(config) {
        const data=new Uint8Array(config).slice();
        if(meta[track]&&(meta[track].length!==data.length||meta[track].some((x,i)=>x!==data[i]))) {
          issue=Error('movie.encode');return;
        }
        meta[track]=data;
      }
      const bytes=new Uint8Array(chunk.byteLength);chunk.copyTo(bytes);
      list.push({time:chunk.timestamp,key:chunk.type==='key',bytes});
    };
  }
  function error() {issue??=Error('movie.encode');}
  function check() {if(issue) throw issue;}
  async function picture(index,offset,opacity) {
    const eye=movieAt(plan,index,offset);
    const {cam,time}=shot?shotPicture(project,shot,eye.time,w*scale,h*scale,eye.yaw):
      {cam:camera(eye,project,w*scale,h*scale),time:eye.time};
    const data=draw.sample(project.seed,time,cam);
    if(cam.gas.length) backend=await draw.field(cam,1);
    draw(data,cam,w*scale,h*scale,false);
    ctx.globalAlpha=opacity;
    ctx.drawImage(surface,0,0,w,h);
  }
  try {
    encoder=new VideoEncoder({output:output('video',video),error});
    encoder.configure(config.video);
    if(plan.sound) {
      const pcm=movieSound(plan,shot?shotAudio(shot,channels):channels);
      sound=new AudioEncoder({output:output('audio',audio),error});
      sound.configure(config.audio);
      const track=new AudioData({format:'f32-planar',sampleRate:48000,numberOfChannels:2,
        timestamp:0,numberOfFrames:pcm.frames,data:pcm.data});
      try {sound.encode(track);} finally {track.close();}
      await sound.flush();check();
    }
    const stamp=i=>Math.round(i*1e6/fps);
    for(let i=0;i<frames;i++) {
      if(fine) {await picture(i,-.125,1);await picture(i,.125,.5);}
      else await picture(i,0,1);
      const frame=new VideoFrame(canvas,{timestamp:stamp(i),duration:stamp(i+1)-stamp(i)});
      try {encoder.encode(frame,{keyFrame:i%fps===0});} finally {frame.close();}
      if((i+1)%fps===0||i===frames-1) await encoder.flush();
      else if(encoder.encodeQueueSize>6) {
        // Recheck at task boundaries so an encoder failure cannot strand a waiter.
        const end=performance.now()+30000;
        while(!issue&&encoder.encodeQueueSize>4) {
          if(performance.now()>end) throw Error('movie.encode');
          await new Promise(r=>setTimeout(r,4));
        }
      }
      check();
      if(i===0||(i+1)%3===0||i===frames-1) self.postMessage({done:i+1,total:frames});
    }
    return {file:muxMovie(plan,video,audio,meta),backend};
  } finally {
    if(encoder?.state==='configured') encoder.close();
    if(sound?.state==='configured') sound.close();
  }
}
self.onmessage=async({data})=>{
  try {self.postMessage(await movie(data));}
  catch(e) {self.postMessage({error:['movie.size','movie.options','movie.unsupported'].includes(e.message)?e.message:'movie.encode'});}
};
