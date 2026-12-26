import {spawn} from 'node:child_process';
import {lstatSync,mkdtempSync,readFileSync,rmdirSync,statSync,unlinkSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {isAbsolute,join} from 'node:path';
import {pipeline} from 'node:stream/promises';
import {maxMovieBytes} from '../web/movie-mux.mjs';
import {moviePcm,moviePixels} from './movie-frames.mjs';

// Only a trusted launcher can choose the executable. Never search PATH,
// inherit credentials, read a project path or pass labels to the encoder.
export function movieEncoder(env=process.env) {
  const exe=env.TSUBUNOVA_MCP_FFMPEG;
  if(typeof exe!=='string'||!isAbsolute(exe)||(process.platform==='win32'&&!/^[a-z]:[\\/].*\.exe$/i.test(exe))) return null;
  try {return statSync(exe).isFile()?exe:null;} catch {return null;}
}

const output='clip.mp4',soundFile='audio.pcm';
const failure='Movie encoding failed. Check the configured FFmpeg build for libx264 and AAC support.';
function argsFor({width,height,fps,sound}) {
  return ['-hide_banner','-loglevel','error','-nostdin','-n',
    '-protocol_whitelist','pipe','-f','rawvideo','-pix_fmt','rgba',
    '-s',width+'x'+height,'-r',String(fps),'-i','pipe:0',
    ...(sound?['-protocol_whitelist','file','-f','f32le','-ar','48000','-ac','2','-i',soundFile,
      '-map','0:v:0','-map','1:a:0','-c:a','aac','-b:a','192k']:['-an']),
    '-map_metadata','-1','-c:v','libx264','-threads','4','-preset','fast','-crf','16',
    '-pix_fmt','yuv420p','-movflags','+faststart','-fs',String(maxMovieBytes+1024*1024),'-f','mp4',output];
}

async function encode(exe,cwd,movie,signal) {
  const env=process.platform==='win32'?{SystemRoot:process.env.SystemRoot}:{};
  const child=spawn(exe,argsFor(movie.plan),{
    cwd,env,windowsHide:true,stdio:['pipe','ignore','ignore'],signal,killSignal:'SIGKILL'
  });
  let failed=false;
  const done=new Promise(resolve=>{
    child.on('error',()=>{failed=true;});
    child.once('close',code=>resolve(!failed&&code===0));
  });
  try {
    await pipeline(moviePixels(movie,signal),child.stdin,{signal});
    if(!await done) throw Error(failure);
  } catch {
    child.kill('SIGKILL');
    await done;
    throw Error(failure);
  }
}

export async function encodeMovie(exe,movie,signal) {
  signal.throwIfAborted();
  const dir=mkdtempSync(join(tmpdir(),'tsubunova-film-'));
  const audio=join(dir,soundFile),file=join(dir,output);
  try {
    const pcm=moviePcm(movie);
    if(pcm) writeFileSync(audio,pcm,{flag:'wx',mode:0o600});
    await encode(exe,dir,movie,signal);
    const stat=lstatSync(file);
    if(!stat.isFile()) throw Error(failure);
    if(stat.size>maxMovieBytes) throw Error('Movie exceeds 128 MiB. Reduce the size or duration.');
    const data=readFileSync(file);
    if(data.toString('ascii',4,8)!=='ftyp'||!data.includes('moov')||!data.includes('mdat')) throw Error(failure);
    return data;
  } finally {
    for(const name of [audio,file]) {
      try {unlinkSync(name);} catch(error) {if(error.code!=='ENOENT') throw error;}
    }
    rmdirSync(dir);
  }
}
