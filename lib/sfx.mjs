import {createSoundSettings} from './settings.mjs';
import {elevenLabs} from './elevenlabs.mjs';
import {spawn} from 'node:child_process';
import {basename,dirname,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import {batchType,defaultStableModel,stableModels,takeWaves,validBatch} from '../web/takes.mjs';
import {tr} from '../web/i18n.mjs';

// The browser can select a built-in model ID, never an interpreter,
// checkpoint path, command line, project or remote endpoint.
const script=fileURLToPath(new URL('./stable_audio.py',import.meta.url));
const bad=()=>Error(tr('sfx.invalid'));
function fields(data,keys) {
  if(!data||typeof data!=='object'||Array.isArray(data)||Object.keys(data).some(k=>!keys.includes(k))) throw bad();
}
function localModel(data) {
  // Editors opened before the upgrade omit this field.
  const id=Object.hasOwn(data,'model')?data.model:defaultStableModel;
  if(typeof id!=='string'||!Object.hasOwn(stableModels,id)) throw bad();
  return id;
}
function description({prompt,seconds}) {
  if(typeof prompt!=='string'||!prompt.trim()||prompt.length>450||!prompt.isWellFormed()||
      /[\u0000-\u0008\u000b-\u001f\u007f]/.test(prompt)||!Number.isFinite(seconds)||seconds<.5||seconds>30) throw bad();
  return {prompt:prompt.trim(),seconds};
}

function interpreter(env) {
  const path=env.TSUBUNOVA_SFX_PYTHON;
  return typeof path==='string'&&isAbsolute(path)&&!path.includes('\0')&&
    (process.platform!=='win32'||/^[a-z]:[\\/]/i.test(path))&&
    /^python(?:3(?:\.\d{1,2})?)?(?:\.exe)?$/i.test(basename(path))?path:null;
}

function localEnv(env) {
  const result={};
  // Keep the user's model cache and compute selection. In particular, don't
  // copy API tokens, Python startup hooks or the editor's .env to the worker.
  for(const key of ['SystemRoot','WINDIR','SystemDrive','TEMP','TMP','TMPDIR','HOME','USERPROFILE',
    'LOCALAPPDATA','APPDATA','PATH','LANG','XDG_CACHE_HOME','HF_HOME','HF_HUB_CACHE','HUGGINGFACE_HUB_CACHE',
    'TRANSFORMERS_CACHE','CUDA_VISIBLE_DEVICES','CUDA_PATH','TORCH_HOME','OMP_NUM_THREADS'])
    if(env[key]) result[key]=env[key];
  return {...result,HF_HUB_OFFLINE:'1',TRANSFORMERS_OFFLINE:'1',HF_HUB_DISABLE_TELEMETRY:'1',
    HF_HUB_DISABLE_IMPLICIT_TOKEN:'1',DO_NOT_TRACK:'1'};
}

// The bridge emits only a canonical 24-bit little-endian RIFF. Validate its
// dimensions before handing any sample data to the browser.
export function checkLocalWave(bytes,seconds) {
  const invalid=()=>Error(tr('sfx.audioError'));
  if(bytes.length<44||bytes.toString('latin1',0,4)!=='RIFF'||bytes.readUInt32LE(4)!==bytes.length-8||
     bytes.toString('latin1',8,16)!=='WAVEfmt '||bytes.readUInt32LE(16)!==16||
     bytes.readUInt16LE(20)!==1||bytes.readUInt16LE(34)!==24||
     bytes.toString('latin1',36,40)!=='data'||bytes.readUInt32LE(40)!==bytes.length-44) throw invalid();
  const channels=bytes.readUInt16LE(22),rate=bytes.readUInt32LE(24),frame=channels*3;
  if(![1,2].includes(channels)||rate<8000||rate>96000||bytes.readUInt16LE(32)!==frame||
     bytes.readUInt32LE(28)!==frame*rate||bytes.length!==44+Math.floor(seconds*rate)*frame) throw invalid();
  return bytes;
}

function stable(input,signal,{env,launch,timeout}) {
  const path=interpreter(env);
  if(!path) throw Error(tr('sfx.setup'));
  signal.throwIfAborted();
  const checking=input.check===true;
  const count=input.count??1;
  const limit=checking?8:count*(44+Math.ceil(96000*input.seconds)*6);
  const workerError=()=>Error(tr('sfx.localError'));
  return new Promise((resolve,reject)=>{
    let child;
    try {
      child=launch(path,['-I','-B',script],{cwd:dirname(script),windowsHide:true,
        shell:false,stdio:['pipe','pipe','ignore'],env:localEnv(env)});
    } catch {return reject(workerError());}
    const data=[];
    let size=0,failure;
    function stop(error) {
      if(failure) return;
      failure=error;
      child.stdin.destroy();
      child.kill('SIGKILL');
    }
    const abort=()=>stop(signal.reason);
    const timer=setTimeout(()=>stop(Error(tr('sfx.timeout'))),timeout);
    signal.addEventListener('abort',abort,{once:true});
    child.once('error',()=>{failure??=workerError();});
    child.stdin.on('error',()=>{}); // A failing interpreter can close its input early.
    child.stdout.on('error',()=>stop(workerError()));
    child.stdout.on('data',chunk=>{
      if(failure) return;
      size+=chunk.length;
      if(size>limit) return stop(Error(tr('sfx.audioError')));
      data.push(chunk);
    });
    child.once('close',code=>{
      clearTimeout(timer);signal.removeEventListener('abort',abort);
      if(failure) return reject(failure);
      if(code!==0) {
        const key=new Map([[20,'sfx.package'],[21,'sfx.cache'],[22,'sfx.inference'],[23,'sfx.audioError'],[24,'sfx.invalid']]).get(code);
        return reject(key?Error(tr(key,{model:stableModels[input.model]})):workerError());
      }
      const bytes=Buffer.concat(data,size);
      if(checking) return bytes.equals(Buffer.from('ready'))?resolve({ready:true}):reject(workerError());
      try {
        const waves=takeWaves(bytes,count);
        if(!waves) throw Error(tr('sfx.audioError'));
        for(const wave of waves) checkLocalWave(wave,input.seconds);
        resolve(bytes);
      } catch(e) {reject(e);}
    });
    // Leave this pipe open. If the parent goes away the Python bridge also
    // exits, including when a Windows virtual environment uses a launcher.
    child.stdin.write(JSON.stringify(input)+'\n');
  });
}

export function createSoundService({env=process.env,launch=spawn,timeout=300000,send=fetch,settings}={}) {
  let busy=false;
  // Only the cloud panel needs to read the saved audio credential.
  const secrets=()=>(settings??=createSoundSettings({env}));
  return async(action,data,signal)=>{
    const cloud=data?.provider==='elevenlabs';
    if(action==='status') {
      fields(data,cloud?['provider']:[]);
      return {body:cloud?secrets().status():{local:!!interpreter(env)}};
    }
    if(cloud&&action==='settings') {
      fields(data,['provider','key','remember']);
      if(typeof data.remember!=='boolean') throw bad();
      return {body:secrets().apply(data)};
    }
    if(cloud&&action==='clear') {
      fields(data,['provider']);
      return {body:secrets().clear()};
    }
    if(!cloud&&data?.provider!=='stable') throw bad();
    let input;
    if(!cloud&&action==='check') {
      fields(data,['provider','model']);
      input={check:true,model:localModel(data)};
    } else if(cloud&&action==='generate') {
      fields(data,['provider','prompt','seconds','influence']);
      if(!Number.isFinite(data.influence)||data.influence<0||data.influence>1) throw bad();
      input={...description(data),influence:data.influence};
    } else if(action==='generate') {
      fields(data,['provider','model','prompt','seconds','seed','count']);
      if(!Number.isInteger(data.seed)||data.seed<0||data.seed>2147483647) throw bad();
      input={model:localModel(data),...description(data),seed:data.seed};
      if(Object.hasOwn(data,'count')) {
        if(!validBatch(data.count,data.seconds)) throw bad();
        if(data.count>1) input.count=data.count;
      }
    } else throw bad();
    if(busy) throw Error(tr('sfx.busy'));
    busy=true;
    try {
      const body=cloud?await elevenLabs(input,secrets().key(),signal,{send,timeout}):
        await stable(input,signal,{env,launch,timeout});
      return {body,type:input.count?batchType:Buffer.isBuffer(body)?'audio/wav':undefined};
    } finally {busy=false;}
  };
}
