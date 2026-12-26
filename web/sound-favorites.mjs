import {tr} from './i18n.mjs';
import {recordingInfo,sourceBudget,recordingLimit} from './recording.mjs';
import {stableModels} from './takes.mjs';

// Separate from project data. Only an explicit save stores a prompt and a
// WAV. The id is assigned by IndexedDB and never reused after deletion.
const issue=()=>Error(tr('sfx.storage'));
const invalid=()=>{throw Error(tr('sfx.audioError'));};
export const soundDatabase='tsubunova.sounds';

export function soundFavorite(item) {
  const {provider,prompt,seconds,model,seed,influence,bytes}=item??{};
  if(typeof prompt!=='string'||!prompt.trim()||prompt.length>450||!prompt.isWellFormed()||
    !Number.isFinite(seconds)||seconds<.5||seconds>30) invalid();
  const value={provider,prompt,seconds,bytes};
  if(provider==='stable') {
    if(typeof model!=='string'||!Object.hasOwn(stableModels,model)||
       !Number.isInteger(seed)||seed<0||seed>2147483647) invalid();
    Object.assign(value,{model,seed});
  } else if(provider==='elevenlabs'&&Number.isFinite(influence)&&influence>=0&&influence<=1) {
    value.influence=influence;
  } else invalid();
  recordingInfo(bytes);
  return value;
}

function open() {
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open(soundDatabase,1);
    let stopped=false;
    req.onblocked=req.onerror=()=>{stopped=true;reject(issue());};
    req.onupgradeneeded=()=>{
      req.result.createObjectStore('info',{autoIncrement:true});
      req.result.createObjectStore('audio');
    };
    req.onsuccess=()=>{
      const db=req.result;
      db.onversionchange=()=>db.close();
      if(stopped) db.close();else resolve(db);
    };
  });
}

async function transaction(write,run) {
  const db=await open();
  try {
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction(['info','audio'],write?'readwrite':'readonly');
      const info=tx.objectStore('info'),audio=tx.objectStore('audio');
      let result,problem;
      tx.onabort=()=>reject(problem??issue());
      tx.oncomplete=()=>{try {resolve(result());} catch(e) {reject(e);}};
      try {
        result=run(info,audio,error=>{problem=error;tx.abort();});
      } catch(e) {problem=e;tx.abort();}
    });
  } finally {db.close();}
}

export function listFavorites() {
  return transaction(false,info=>{
    const keys=info.getAllKeys(undefined,recordingLimit+1),values=info.getAll(undefined,recordingLimit+1);
    return ()=>{
      if(keys.result.length>recordingLimit) throw issue();
      return values.result.map((item,i)=>({...item,id:keys.result[i]})).reverse();
    };
  });
}

export function readFavorite(id) {
  return transaction(false,(info,audio)=>{
    const card=info.get(id),wave=audio.get(id);
    return ()=>soundFavorite({...card.result,bytes:wave.result});
  });
}

export function saveFavorite(value) {
  const {bytes,...meta}=soundFavorite(value);
  return transaction(true,(info,audio,abort)=>{
    const req=info.getAll(undefined,recordingLimit+1);
    let key;
    req.onsuccess=()=>{
      const items=req.result,cost=items.reduce((n,item)=>n+item.size,bytes.length);
      if(items.length>=recordingLimit||!Number.isSafeInteger(cost)||cost>sourceBudget)
        return abort(Error(tr('sfx.shelfFull')));
      key=info.add({...meta,size:bytes.length});
      key.onsuccess=()=>audio.add(bytes,key.result);
    };
    return ()=>key.result;
  });
}

export function deleteFavorite(id) {
  return transaction(true,(info,audio)=>{
    info.delete(id);audio.delete(id);
    return ()=>true;
  });
}
