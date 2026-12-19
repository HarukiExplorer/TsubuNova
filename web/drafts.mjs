import {parseProject} from './project.mjs';

// The canonical autosave key stays readable by older releases. A tab only
// writes that key while it still matches the version the tab opened or saved.
// Independent recovery keys and the tab copy cover simultaneous writers too.
const prefix='tsubunova.recovery.1.';
const owned=k=>typeof k==='string'&&k.startsWith(prefix)&&/^\d{1,16}-[a-f0-9-]{36}$/.test(k.slice(prefix.length));
const stamp=k=>Number(k.slice(prefix.length).split('-')[0]);
export const recoveryLimit=8;
function entries(storage) {
  const keys=[];
  for(let i=0;i<storage.length;i++) {
    const key=storage.key(i);
    if(owned(key)&&Number.isFinite(new Date(stamp(key)).getTime())) keys.push(key);
  }
  return keys.sort((a,b)=>stamp(b)-stamp(a));
}
export function recoveries(storage) {
  return entries(storage).slice(0,recoveryLimit).flatMap(key=>{
    try {
      const project=parseProject(storage.getItem(key));
      return [{key,at:stamp(key),title:project.name,project}];
    } catch {return [];}
  });
}
function remember(storage,text) {
  const keys=entries(storage);
  if(keys.length&&storage.getItem(keys[0])===text) return;
  const at=Math.max(Date.now(),keys.length?stamp(keys[0])+1:0);
  const key=prefix+at+'-'+crypto.randomUUID();
  storage.setItem(key,text);
  for(const old of keys.slice(recoveryLimit-1)) storage.removeItem(old);
}

export function createDrafts(key,{shared=()=>localStorage,tab=()=>sessionStorage}={}) {
  const copy=key+'.tab';
  let expected,conflict=false,status='new';
  function load(reload=false) {
    let saved;
    try {
      expected=shared().getItem(key);
      saved=expected??shared().getItem(key.replace('tsubunova.','flux.'));
      if(saved) status='saved';
    } catch {status='failed';}
    let local;
    try {
      if(reload) local=tab().getItem(copy);
      else tab().removeItem(copy);
    } catch {}
    if(local&&local!==saved) {
      conflict=true;status='tab';
      return parseProject(local);
    }
    if(saved) {
      try {return parseProject(saved);}
      catch(e) {status='failed';throw e;}
    }
  }
  function check() {
    try {
      if(expected!==undefined&&shared().getItem(key)!==expected) conflict=true;
    } catch {status='failed';}
  }
  function save(text) {
    let inTab=false;
    try {tab().setItem(copy,text);inTab=true;} catch {}
    status='failed';
    const storage=shared();
    const observed=storage.getItem(key);
    if(expected===undefined&&observed!==null||expected!==undefined&&observed!==expected) conflict=true;
    if(!conflict) {
      storage.setItem(key,text);
      expected=text;
      status='saved';
    }
    try {remember(storage,text);}
    catch(e) {if(conflict&&!inTab) throw e;}
    if(conflict) status=inTab?'tab':'failed';
  }
  function latest() {
    const value=shared().getItem(key);
    const project=value===null?undefined:parseProject(value);
    expected=value;conflict=false;status=value===null?'new':'saved';
    try {tab().removeItem(copy);} catch {}
    return project;
  }
  return {load,save,check,latest,
    get conflict(){return conflict;},
    get status(){return conflict&&status!=='failed'?'conflict':status;}
  };
}
