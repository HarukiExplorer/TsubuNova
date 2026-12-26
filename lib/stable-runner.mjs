import {basename,dirname,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import {stableModels,takeWaves} from '../web/takes.mjs';
import {tr} from '../web/i18n.mjs';

// The browser can select a built-in model ID, never an interpreter,
// checkpoint path, command line, project or remote endpoint.
const script=fileURLToPath(new URL('./stable_audio.py',import.meta.url));
export function interpreter(env) {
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


const workerError=()=>Error(tr('sfx.localError'));
const audioError=()=>Error(tr('sfx.audioError'));
const errors=new Map([[20,'sfx.package'],[21,'sfx.cache'],[22,'sfx.inference'],[23,'sfx.audioError'],[24,'sfx.invalid']]);

// Never return an interpreter path, environment, raw warning or traceback.
function diagnostics(bytes) {
  let d;
  try {d=JSON.parse(bytes.toString('utf8'));} catch {throw workerError();}
  const version=v=>v===null||typeof v==='string'&&/^\d+(?:\.\d+){0,3}$/.test(v)&&v.length<=24;
  const size=v=>Number.isInteger(v)&&v>=0&&v<=16*1024*1024;
  if(!d||![d.python,d.torch,d.sdk,d.cuda].every(version)||!d.python||
      !['cuda','cpu','mps','unknown'].includes(d.device)||typeof d.cached!=='boolean'||
      !size(d.total)||!size(d.free)||d.total<d.free||typeof d.gpu!=='string'||
      !/^[A-Za-z0-9 ().+_-]{0,80}$/.test(d.gpu)) throw workerError();
  const {python,torch,sdk,cuda,device,cached,total,free,gpu}=d;
  return {python,torch,sdk,cuda,device,cached,total,free,gpu};
}

function decode(input,bytes) {
  if(input.diagnose) return diagnostics(bytes);
  if(input.check) {
    if(!bytes.equals(Buffer.from('ready'))) throw workerError();
    return {ready:true};
  }
  const waves=takeWaves(bytes,input.events?.length??input.count??1);
  if(!waves) throw audioError();
  for(const [i,wave] of waves.entries()) checkLocalWave(wave,input.events?.[i].seconds??input.seconds);
  return bytes;
}

// A resident worker serves exactly one model. Each successful reply has a
// four-byte little-endian length. One-shot calls retain the original EOF
// protocol. Both paths apply the same validation and byte and time limits.
function start({model},keep,{env,launch,timeout},closed) {
  const path=interpreter(env);
  if(!path) throw Error(tr('sfx.setup'));
  let child,job,stopping=false;
  try {
    child=launch(path,['-I','-B',script],{cwd:dirname(script),windowsHide:true,
      shell:false,stdio:['pipe','pipe','ignore'],env:localEnv(env)});
  } catch {throw workerError();}
  const api={model,run,stop};
  function stop(reason=workerError()) {
    if(stopping) return;
    stopping=true;
    closed(api);
    child.stdin.destroy();
    child.kill('SIGKILL');
    if(job) finish(reason);
  }
  function finish(error,result) {
    const j=job;
    job=null;
    clearTimeout(j.timer);
    j.signal.removeEventListener('abort',j.abort);
    if(error) j.reject(error);
    else j.resolve(result);
  }
  function accept() {
    try {finish(null,decode(job.request,Buffer.concat(job.data,job.size)));}
    catch(error) {if(keep) stop(error);else finish(error);}
  }
  child.once('error',()=>stop());
  child.stdin.on('error',()=>{}); // A failing interpreter may close its input early.
  child.stdout.on('error',()=>stop());
  child.stdout.on('data',chunk=>{
    if(stopping) return;
    if(!job) return stop();
    if(keep&&job.read<4) {
      const n=chunk.copy(job.header,job.read,0,Math.min(chunk.length,4-job.read));
      job.read+=n;chunk=chunk.subarray(n);
      if(job.read<4) return;
      const length=job.header.readUInt32LE();
      if(!length||length>job.limit) return stop(audioError());
      job.limit=length;
    }
    job.size+=chunk.length;
    if(job.size>job.limit) return stop(audioError());
    if(chunk.length) job.data.push(chunk);
    if(keep&&job.size===job.limit) accept();
  });
  child.once('close',code=>{
    stopping=true;
    closed(api);
    if(!job) return;
    if(code===0&&!keep) return accept();
    const key=errors.get(code);
    finish(key?Error(tr(key,{model:stableModels[model]})):workerError());
  });
  function run(request,signal) {
    if(stopping||job) throw workerError();
    signal.throwIfAborted();
    const size=seconds=>44+Math.ceil(96000*seconds)*6;
    const limit=request.diagnose?1024:request.check?8:request.events?
      request.events.reduce((n,e)=>n+size(e.seconds),0):(request.count??1)*size(request.seconds);
    return new Promise((resolve,reject)=>{
      const abort=()=>stop(signal.reason);
      const timer=setTimeout(()=>stop(Error(tr('sfx.timeout'))),timeout);
      job={request,signal,abort,timer,resolve,reject,limit,read:0,header:Buffer.alloc(4),data:[],size:0};
      signal.addEventListener('abort',abort,{once:true});
      // EOF tells even an intermediate Windows launcher that the editor exited.
      try {child.stdin.write(JSON.stringify(keep?{...request,keep:true}:request)+'\n');}
      catch {stop();}
    });
  }
  return api;
}

export function stableRunner(options) {
  let resident,idle,until;
  function clear(worker) {
    if(resident===worker) {
      clearTimeout(idle);resident=null;until=null;
    }
  }
  function unload() {resident?.stop();}
  function status() {
    return {local:!!interpreter(options.env),...(resident?{loaded:resident.model,until}:null)};
  }
  async function execute(input,signal,keep=false) {
    signal.throwIfAborted();
    if(!input.diagnose&&(!keep||resident?.model!==input.model)) unload();
    if(!keep) return start(input,false,options,clear).run(input,signal);
    const worker=resident??=start(input,true,options,clear);
    clearTimeout(idle);until=null;
    const result=await worker.run(input,signal);
    if(resident===worker) {
      until=Date.now()+options.idleMs;
      idle=setTimeout(unload,options.idleMs);
      idle.unref();
    }
    return result;
  }
  return {status,execute,unload};
}
