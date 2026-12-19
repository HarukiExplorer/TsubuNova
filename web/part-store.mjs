import {tr} from './i18n.mjs';
import {shelfKey,readParts,checkParts,localLimit} from './part-reuse.mjs';
import {favoriteKey,labelKey,usageKey,noteLimit} from './part-library.mjs';

export const shelfDatabase='tsubunova.library';
const keys=[favoriteKey,labelKey,usageKey];
const issue=()=>Error(tr('reuse.storage'));

// Read the previous shelf once. Leave it untouched for older installations.
// A broken or blocked database must never cause a second writable shelf.
function initial() {
  const items=readParts(localStorage.getItem(shelfKey));
  const notes=Object.fromEntries(keys.map(key=>[key,localStorage.getItem(key)]));
  return {items,info:{revision:0,ids:items.map(e=>e.id),notes}};
}

function connect() {
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open(shelfDatabase,1);
    let blocked=false;
    request.onupgradeneeded=()=>{
      const db=request.result;
      db.createObjectStore('items',{keyPath:'id'});
      db.createObjectStore('meta');
    };
    request.onerror=request.onblocked=()=>{blocked=true;reject(issue());};
    request.onsuccess=()=>{
      const db=request.result;
      db.onversionchange=()=>db.close();
      if(blocked) db.close();else resolve(db);
    };
  });
}

// All reads and writes for an edit use a single transaction. Do not await
// outside work in an IDB callback. An abort leaves the last snapshot usable.
async function transaction(action) {
  const db=await connect();
  try {
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction(['items','meta'],'readwrite');
      const items=tx.objectStore('items'),meta=tx.objectStore('meta');
      const get=meta.get('shelf');
      let result;
      tx.oncomplete=()=>{try {resolve(result());} catch {reject(issue());}};
      tx.onabort=()=>reject(issue());
      get.onsuccess=()=>{
        try {result=action(get.result,items,info=>meta.put(info,'shelf'));}
        catch {tx.abort();}
      };
    });
  } finally {db.close();}
}

function order(info,records) {
  const byId=new Map(records.map(e=>[e.id,e]));
  if(!Number.isSafeInteger(info.revision)||info.revision<0||!Array.isArray(info.ids)||
     info.ids.length!==records.length||!info.notes||keys.some(k=>info.notes[k]!=null&&typeof info.notes[k]!=='string'))
    throw issue();
  return checkParts(info.ids.map(id=>byId.get(id)),localLimit);
}

export async function openLibrary() {
  let items,info,readOnly=false;
  try {
    const result=await transaction((saved,store,save)=>{
      if(!saved) {
        const start=initial();
        for(const item of start.items) store.add(item);
        save(start.info);
        return ()=>start;
      }
      if(!Array.isArray(saved.ids)||saved.ids.length>localLimit) throw issue();
      const request=store.getAll(undefined,localLimit+1);
      return ()=>({items:order(saved,request.result),info:saved});
    });
    ({items,info}=result);
  } catch {
    readOnly=true;
    try {({items,info}=initial());}
    catch {items=[];info={notes:{}};}
  }

  let busy=false;
  async function commit(next,notes=info.notes) {
    if(readOnly||busy) throw issue();
    const expected=info.revision;
    const nextInfo={...info,revision:expected+1,ids:next.map(e=>e.id),notes};
    const keep=new Set(nextInfo.ids),previous=new Map(items.map(item=>[item.id,item]));
    busy=true;
    try {
      await transaction((current,store,save)=>{
        if(current?.revision!==expected) throw issue();
        for(const id of previous.keys()) if(!keep.has(id)) store.delete(id);
        for(const entry of next) if(previous.get(entry.id)!==entry) store.put(entry);
        save(nextInfo);
        return ()=>true;
      });
      items=next;info=nextInfo;
    } catch {throw issue();}
    finally {busy=false;}
  }

  return {
    get entries(){return items;},
    readOnly,
    getItem:key=>keys.includes(key)?info.notes[key]??null:null,
    setItem(key,value) {
      if(!keys.includes(key)||typeof value!=='string'||value.length>noteLimit) throw issue();
      return commit(items,{...info.notes,[key]:value});
    },
    restore(next,notes) {
      if(keys.some(k=>typeof notes[k]!=='string'||notes[k].length>noteLimit)) throw issue();
      return commit(checkParts(next,localLimit),Object.fromEntries(keys.map(k=>[k,notes[k]])));
    },
    save(next) {
      const checked=checkParts(next,localLimit);
      const old=new Set(items);
      return commit(checked.map((entry,i)=>old.has(next[i])?next[i]:entry));
    }
  };
}
