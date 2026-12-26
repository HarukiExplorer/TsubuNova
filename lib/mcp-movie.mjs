import {movieSizes,movieRates,movieRatios} from '../web/movie.mjs';
import {rate,replayId} from './mcp-shots.mjs';
import {generatedMix} from './mcp-sound-files.mjs';
import {prepareMovie} from './movie-frames.mjs';
import {encodeMovie,movieEncoder} from './movie-encoder.mjs';

let busy=false;
export async function renderMovie(store,{id,replayId:key,generated=false,...options},signal) {
  const exe=movieEncoder();
  if(!exe) throw Error('Movie export is off. Set TSUBUNOVA_MCP_FFMPEG to a trusted absolute FFmpeg executable and restart MCP.');
  if(busy) throw Error('A movie is already rendering. Wait or cancel it before starting another.');
  const project=store.read(id);
  const record=key?store.readReplay(project,key):null;
  if(generated&&!options.sound) throw Error('Choose sound=true when requesting generated effects.');
  const samples=generated?generatedMix(store,project):undefined;
  const movie=prepareMovie(project,record,options,samples);
  const {width,height,frames,fps,sound}=movie.plan;
  const deadline=AbortSignal.timeout(600000);
  const stop=signal?AbortSignal.any([signal,deadline]):deadline;
  busy=true;
  try {
    let data;
    try {data=await encodeMovie(exe,movie,stop);}
    catch {
      if(deadline.aborted) throw Error('Movie timed out after 10 minutes. Reduce the size or duration.');
      if(stop.aborted) throw Error('Movie cancelled.');
      throw Error('Movie export failed. Keep the output within 128 MiB and check FFmpeg for libx264 and AAC support.');
    }
    if(stop.aborted) throw Error('Movie cancelled.');
    return {...await store.saveMovie(data),id,...(key?{replayId:key,rate:movie.shot.rate}:{}),
      width,height,frames,fps,duration:frames/fps,sound,format:'mp4'};
  } finally {busy=false;}
}

export function registerMovie({tool,object,number,id,store}) {
  tool('export_movie','Render an MP4',
    'Check capabilities.local.movie before rendering. Export a project timeline or an input-only replay, '+
    'with optional stereo effects. Defaults to a silent 360p wide clip at 24 fps. '+
    'Local CPU render, one at a time, up to 30 s, 128 MiB and 10 minutes of processing.',
    object({id,replayId,rate,ratio:{type:'string',enum:movieRatios},size:{type:'integer',enum:movieSizes},
      fps:{type:'integer',enum:movieRates},sound:{type:'boolean'},
      generated:{type:'boolean',description:'With sound=true, include the MCP-generated WAVs linked by sound_kit.'},
      quality:{type:'string',enum:['standard','fine']},
      orbit:number(-360,360,'Additional orbit in degrees. Zero follows the saved camera.'),
      start:number(0,30,'Start in playback seconds.'),end:number(0,30,'End in playback seconds.')},['id']),
    false,(args,context)=>renderMovie(store,args,context.mcpReq.signal));
}
