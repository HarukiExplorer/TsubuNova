import {checksum} from './card.mjs';
import {keyString,liveBytes,liveFrame,liveIdentity,liveKey,liveName} from './live.mjs';

const equal=(a,b)=>a.length===b.length&&a.every((value,i)=>value===b[i]);
const fault=code=>Object.assign(Error('Live Link: '+code),{code});

async function read(handle) {
  if(handle?.kind!=='file'||handle.name!==liveName) throw fault('invalid');
  const file=await handle.getFile();
  if(file.size<liveBytes(1)||file.size>liveBytes(24)) throw fault('invalid');
  const bytes=new Uint8Array(await file.arrayBuffer());
  if(!liveIdentity(bytes)) throw fault('invalid');
  return bytes;
}

function inactive(previous) {
  const bytes=previous.slice();
  const view=new DataView(bytes.buffer);
  view.setUint32(20,0,true);
  view.setUint32(bytes.length-4,checksum(bytes,0,bytes.length-4),true);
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
    let stopped=false,pending=Promise.resolve(),writes=0;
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
      send(project,time) {
        const snapshot=structuredClone(project);
        return enqueue(async()=>{
          if(stopped) return;
          const matches=equal(key,await liveKey(snapshot));
          if(stopped) return;
          const bytes=matches?liveFrame(snapshot,key,{time}):inactive(previous);
          await commit(bytes);
          return matches?'sent':'different';
        });
      },
      stop() {
        if(!stopped) {
          enqueue(()=>commit(inactive(previous)));
          stopped=true;
        }
        return pending;
      }
    };
  };
}
