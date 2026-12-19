import {keyString,validLiveSize,inactiveFrame,liveFrame,liveIdentity,liveKey,liveName,receiptBytes,receiptIdentity,receiptName,receiptSize} from './live.mjs';

const equal=(a,b)=>a.length===b.length&&a.every((value,i)=>value===b[i]);
const fault=code=>Object.assign(Error('Live Link: '+code),{code});

async function read(handle) {
  if(handle?.kind!=='file'||handle.name!==liveName) throw fault('invalid');
  const file=await handle.getFile();
  if(!validLiveSize(file.size)) throw fault('invalid');
  const bytes=new Uint8Array(await file.arrayBuffer());
  if(!liveIdentity(bytes)) throw fault('invalid');
  return bytes;
}

async function receipt(handle,key) {
  if(handle?.kind!=='file'||handle.name!==receiptName) throw fault('receipt');
  const f=await handle.getFile();
  if(f.size!==receiptSize) throw fault('receipt');
  const bytes=new Uint8Array(await f.arrayBuffer());
  if(receiptIdentity(bytes)!==keyString(key)) throw fault('receipt');
  return bytes;
}

// Inspect the exported file before prompting for write access. The handle
// and the last committed bytes belong only to this tab and this connection.
export async function inspectLive(handle,project) {
  let previous=await read(handle);
  const key=await liveKey(project);
  if(liveIdentity(previous)!==keyString(key)) throw fault('different');
  let begun=false;
  return async function start() {
    if(begun) throw fault('closed');
    begun=true;
    if(await handle.requestPermission({mode:'readwrite'})!=='granted') throw fault('denied');
    let stopped=false,pending=Promise.resolve(),writes=0,monitor,expected;
    async function commit(next) {
      if(!equal(await read(handle),previous)) throw fault('changed');
      if(equal(next,previous)) return;
      const out=await handle.createWritable({mode:'exclusive'});
      try {
        // Recheck under the lock, including browsers that ignore mode.
        if(!equal(await read(handle),previous)) throw fault('changed');
        await out.write(next);
        await out.close();
        previous=next;
        writes++;
      } catch(error) {
        try {await out.abort();} catch {}
        throw error;
      }
    }
    function enqueue(work) {
      if(stopped) return Promise.reject(fault('closed'));
      pending=pending.then(work);
      return pending;
    }
    return {
      get writes() {return writes;},
      get monitoring() {return !!monitor;},
      async monitor(handle) {
        await receipt(handle,key);
        if(stopped) throw fault('closed');
        monitor=handle;expected=null;
      },
      async received() {
        if(stopped||!monitor||!expected) return false;
        const request=expected;
        const bytes=await receipt(monitor,key);
        return !stopped&&expected===request&&equal(bytes,request);
      },
      send(project,time) {
        const snapshot=structuredClone(project);
        return enqueue(async()=>{
          if(stopped) return;
          const matches=equal(key,await liveKey(snapshot));
          if(stopped) return;
          const request=monitor&&matches?crypto.getRandomValues(new Uint8Array(8)):undefined;
          const bytes=matches?liveFrame(snapshot,key,{time,request}):inactiveFrame(previous);
          expected=null;
          await commit(bytes);
          if(request) expected=receiptBytes(key,bytes);
          return matches?'sent':'different';
        });
      },
      stop() {
        if(!stopped) {
          enqueue(()=>commit(inactiveFrame(previous)));
          stopped=true;
        }
        return pending;
      }
    };
  };
}
