import {Worker} from 'node:worker_threads';
import {language,tr} from '../web/i18n.mjs';
import {memoLifetime} from './export-memo.mjs';

// A single warm engine worker per local editor. Concurrent exports use a
// separate one-shot worker so tasks never share an active Wasm heap or locale.
// Cards and flipbooks keep their short-lived renderers.
export function exportSession({idle=memoLifetime}={}) {
  const workers=new Set();
  let primary,serial=0;
  function close(slot,reason) {
    if(!workers.delete(slot)) return;
    if(primary===slot) primary=undefined;
    clearTimeout(slot.timer);
    const job=slot.job;
    slot.job=null;
    if(job) {job.disconnect();job.reject(reason??job.failed);}
    slot.worker.terminate();
  }
  function create(keep) {
    const worker=new Worker(new URL('./export-worker.mjs',import.meta.url),{workerData:{keep},execArgv:[]});
    const slot={worker};
    workers.add(slot);
    if(keep) primary=slot;
    worker.on('error',e=>close(slot,e));
    worker.on('exit',()=>close(slot));
    worker.on('message',result=>{
      const job=slot.job;
      // Watch mode can post unrelated dependency notifications.
      if(!job||result?.type!=='tsubunova:export'||result.id!==job.id) return;
      job.disconnect();slot.job=null;
      if(result.bytes instanceof Uint8Array) {
        const {bytes,reused,stats}=result;
        slot.stats=stats;
        job.resolve({body:Buffer.from(bytes.buffer,bytes.byteOffset,bytes.byteLength),reused});
      } else job.reject(result.error?Error(result.error):job.failed);
      if(!keep||result.error) return close(slot);
      worker.unref();
      slot.timer=setTimeout(()=>close(slot),idle);
      slot.timer.unref();
    });
    return slot;
  }
  function run(input,signal) {
    const {engine,project,options,update,gameAudio,recordingMix}=Object.hasOwn(input,'project')?input:{project:input};
    // A linked mix runs in a one-shot worker with no reusable buffers.
    const game=recordingMix===undefined&&(engine===undefined||['unreal','unity','godot'].includes(engine));
    return new Promise((resolve,reject)=>{
      signal.throwIfAborted();
      const slot=game&&primary&&!primary.job?primary:create(game&&!primary);
      clearTimeout(slot.timer);slot.worker.ref();
      const id=++serial;
      const abort=()=>close(slot,signal.reason);
      const disconnect=()=>signal.removeEventListener('abort',abort);
      slot.job={id,disconnect,resolve,reject,failed:Error(tr('server.export'))};
      signal.addEventListener('abort',abort,{once:true});
      try {
        slot.worker.postMessage({type:'tsubunova:run',id,engine,project,options,update,gameAudio,recordingMix,language:language()});
      } catch(e) {close(slot,e);}
    });
  }
  return {run,
    stats:()=>primary?.stats,
    clear() {
      if(primary?.job) throw Error(tr('server.busy'));
      if(primary) close(primary);
    },
    close() {for(const slot of workers) close(slot);}
  };
}
