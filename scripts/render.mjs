// Render without launching a browser or either game engine. FFmpeg is optional
// for the rest of the app and only receives raw RGBA frames on stdin.
import {spawn} from 'node:child_process';
import {readFileSync,mkdirSync,statSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {camera,kernel,expose} from '../web/renderer.mjs';
import {cameraMove,parseViewFile,maxViewBytes,viewAt} from '../web/views.mjs';
import {tr} from '../web/i18n.mjs';
import {gpuRenderer} from '../lib/gpu.mjs';
import {parseProject,lookDefaults} from '../web/project.mjs';
import {portableField,volumetric} from '../web/volume.mjs';

const rad=Math.PI/180;
function loadMove(options,duration) {
  if(options.views===undefined) return null;
  for(const key of ['yaw','pitch','zoom','orbit','start','duration','freeze'])
    if(options[key]!==undefined) throw Error('Choose either --views or --'+key+'.');
  const info=statSync(options.views);
  if(!info.isFile()||info.size>maxViewBytes) throw Error(tr('views.invalid'));
  const slots=parseViewFile(readFileSync(options.views,'utf8'));
  const {keys,reason}=cameraMove(slots,duration);
  if(!keys) throw Error(tr(reason));
  return keys;
}

export async function render(argv,dawn) {
  const options={gpu:{type:'boolean'},overwrite:{type:'boolean'},...Object.fromEntries(
    ['fps','height','samples','yaw','pitch','zoom','orbit','freeze','duration','start','quality','shutter','views'].map(key=>[key,{type:'string'}]))};
  const {values:v,positionals}=parseArgs({args:argv,allowPositionals:true,options});
  if(positionals.length!==2||!/\.mp4$/i.test(positionals[1])) throw Error(
    'node scripts/render.mjs input.tsubunova.json output.mp4 [--gpu] [--quality high] [--height 1080] [--fps 60] [--samples 2] [--orbit 360 --freeze 2.2 | --views move.views.json]');
  const p=parseProject(readFileSync(positionals[0],'utf8'));
  function value(key,fallback,lo,hi,integer=false) {
    const x=v[key]===undefined?fallback:Number(v[key]);
    if(!Number.isFinite(x)||x<lo||x>hi||integer&&!Number.isInteger(x)) throw Error('Invalid --'+key);
    return x;
  }
  const fps=value('fps',30,1,120,true),h=value('height',720,144,2160,true),w=h*16/9;
  if(h%18) throw Error('Height must be a multiple of 18.');
  const samples=value('samples',1,1,8,true),shutter=value('shutter',.5,0,1);
  const yaw=value('yaw',26.36,-720,720),pitch=value('pitch',15.47,-90,90);
  const orbit=value('orbit',0,-1080,1080),zoom=value('zoom',1,.1,10);
  const move=loadMove(v,p.duration);
  const start=move?move[0].time:value('start',0,0,p.duration);
  const freeze=v.freeze===undefined?undefined:value('freeze',0,0,p.duration);
  const length=move?move.at(-1).time-start:value('duration',freeze===undefined?p.duration-start:4,.001,60);
  if(freeze===undefined&&start+length>p.duration+.000001) throw Error('The time range exceeds the project duration.');
  const count=Math.ceil(length*fps-1e-8);
  if(v.quality!==undefined) {
    if(!['low','medium','high'].includes(v.quality)) throw Error('Choose low, medium or high');
    p.look={...lookDefaults,...p.look,quality:v.quality};
  }
  const file=resolve(positionals[1]);
  mkdirSync(dirname(file),{recursive:true});
  const core=await kernel(readFileSync(new URL('../web/tsubunova.wasm',import.meta.url)));
  core.set(p);
  let gpu;
  if(v.gpu) {
    try {gpu=await gpuRenderer(dawn);}
    catch(e) {
      if(e.code==='ERR_MODULE_NOT_FOUND') throw Error('GPU rendering requires webgpu. Run npm install --no-save --ignore-scripts webgpu@0.6.2');
      throw e;
    }
  }
  let child,done,failed,fixed;
  try {
    const exe=process.env.FFMPEG_PATH||'ffmpeg';
    child=spawn(exe,['-hide_banner','-v','error',v.overwrite?'-y':'-n','-f','rawvideo','-pix_fmt','rgba','-s',w+'x'+h,'-r',String(fps),'-i','pipe:0','-an',
      '-c:v','libx264','-threads','4','-preset','fast','-crf','16','-pix_fmt','yuv420p','-movflags','+faststart',file],
      {stdio:['pipe','ignore','inherit'],windowsHide:true});
    done=new Promise(resolve=>{
      child.on('error',e=>{failed=e.code==='ENOENT'?Error('FFmpeg was not found. Set FFMPEG_PATH to its executable.'):e;});
      child.stdin.on('error',e=>{failed??=e;});
      child.on('close',code=>{if(code!==0) failed??=Error('FFmpeg failed ('+code+')');resolve();});
    });
    const begin=performance.now();
    for(let i=0;i<count;i++) {
      if(failed) throw failed;
      const pixels=await expose(core,w,h,samples,offset=>{
        const f=(i+.5+offset*shutter)/count;
        const time=freeze??(start+f*length);
        const cam=camera(move?viewAt(move,time):{yaw:(yaw+orbit*f)*rad,pitch:pitch*rad,zoom},p,w,h);
        const frame=core.frame(p.seed,time,cam);
        if(freeze!==undefined&&volumetric(cam)) {
          if(!gpu) fixed??=portableField(cam,core);
          cam.field=fixed;
        }
        return {frame,cam};
      },gpu);
      if(failed) throw failed;
      await new Promise((ok,fail)=>child.stdin.write(pixels,e=>e?fail(e):ok()));
      if((i+1)%fps===0||i===count-1) console.log((i+1)+' / '+count+' frames, '+((performance.now()-begin)/1000).toFixed(1)+' s');
    }
    child.stdin.end();
    await done;
    if(failed) throw failed;
    return {file,count,fps,width:w,height:h,seconds:count/fps};
  } finally {
    if(child&&!child.stdin.writableEnded) {child.stdin.destroy();child.kill();await done;}
    gpu?.dispose();
  }
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)) console.log(await render(process.argv.slice(2)));
