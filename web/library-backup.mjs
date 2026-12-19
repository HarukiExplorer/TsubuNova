import {tr} from './i18n.mjs';
import {formats,hasFormat} from './formats.mjs';
import {parts,partById} from './parts.mjs';
import {partLibrary,partLabels,usageInfo,favoriteKey,labelKey,usageKey,noteLimit} from './part-library.mjs';
import {localLimit,partCredit} from './part-reuse.mjs';
import {validate,serializeProject} from './project.mjs';

export const backupLimit=40*1024*1024;
const invalid=()=>{throw Error(tr('library.badBackup'));};
const keyOf=({project,credit})=>serializeProject(project)+JSON.stringify(credit??null);
function fields(value,keys) {
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!keys.includes(k))) invalid();
}
function metadata(row) {
  if(row.star!==undefined&&row.star!==true) invalid();
  if(row.labels!==undefined) fields(row.labels,['folder','tags']);
  if(row.usage!==undefined) fields(row.usage,['count','last']);
  return {
    ...(row.star?{star:true}:{}),
    ...(row.labels?{labels:partLabels(row.labels.folder,row.labels.tags)}:{}),
    ...(row.usage?{usage:usageInfo(row.usage)}:{})
  };
}

function snapshot(storage) {
  if(storage.readOnly) throw Error(tr('reuse.unavailable'));
  const known=new Set([...parts,...storage.entries].map(row=>row.id));
  const library=partLibrary(storage,id=>known.has(id));
  if(library.failed) throw Error(tr('library.storage'));
  const read=id=>{
    const labels=library.info(id),usage=library.usage(id);
    return {...(library.starred(id)?{star:true}:{}),
      ...(labels.folder||labels.tags.length?{labels}:{}),...(usage?{usage}:{})};
  };
  const builtin=[];
  for(const {id} of parts) {
    const attrs=read(id);
    if(Object.keys(attrs).length) builtin.push({id,...attrs});
  }
  const personal=storage.entries.map(({id,project,credit})=>({
    project,...(credit?{credit}:{}),...read(id)
  }));
  return {...formats.library,builtin,personal};
}

// A private transfer contains no browser-local IDs, audio bytes or provider
// settings. Only projects, provenance and explicit library metadata travel.
export function backupLibrary(storage) {
  const data=new Blob([JSON.stringify(snapshot(storage))],{type:'application/json'});
  if(data.size>backupLimit) invalid();
  return data;
}

export async function readLibraryBackup(file) {
  if(!file||file.size>backupLimit) invalid();
  try {
    const data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer()));
    fields(data,['format','version','builtin','personal']);
    if(!hasFormat(data,formats.library)||!Array.isArray(data.builtin)||data.builtin.length>parts.length||
      !Array.isArray(data.personal)||data.personal.length>localLimit) invalid();
    const seen=new Set();
    const builtin=data.builtin.map(row=>{
      fields(row,['id','star','usage','labels']);
      if(seen.has(row.id)||!partById(row.id)) invalid();
      seen.add(row.id);
      return {id:row.id,...metadata(row)};
    });
    const personal=data.personal.map(row=>{
      fields(row,['project','credit','star','usage','labels']);
      if(row.credit!==undefined) fields(row.credit,['title','author','license','credits']);
      return {project:validate(row.project),...(row.credit?{credit:partCredit(row.credit)}:{}),...metadata(row)};
    });
    return {builtin,personal};
  } catch {invalid();}
}

// Match each existing item only once. Two separately labeled copies of
// one project must survive a round trip, as must different authors' credits.
export function planRestore(storage,incoming) {
  const previous=snapshot(storage);
  const entries=[...storage.entries],byKey=new Map(),attrs=new Map();
  for(const row of previous.builtin) attrs.set(row.id,row);
  for(const [i,row] of previous.personal.entries()) {
    const id=entries[i].id,key=keyOf(row);
    if(!byKey.has(key)) byKey.set(key,[]);
    byKey.get(key).push(id);
    attrs.set(id,row);
  }
  function merge(id,row) {
    const old=attrs.get(id);
    const count=Math.max(old?.usage?.count??0,row.usage?.count??0);
    const last=Math.max(old?.usage?.last??0,row.usage?.last??0);
    attrs.set(id,{star:old?.star||row.star,labels:old?.labels??row.labels,usage:count?{count,last}:undefined});
  }
  for(const row of incoming.builtin) merge(row.id,row);
  for(const row of incoming.personal) {
    const {project,credit}=row;
    let id=byKey.get(keyOf(row))?.shift();
    if(!id) {
      id='mine-'+crypto.randomUUID();
      entries.push({id,project,...(credit?{credit}:{})});
    }
    merge(id,row);
  }
  if(entries.length>localLimit) throw Error(tr('library.space',{n:localLimit-previous.personal.length}));
  const stars=[],labels=[],usage=[];
  for(const [id,a] of attrs) {
    if(a.star) stars.push(id);
    if(a.labels) labels.push([id,a.labels]);
    if(a.usage) usage.push([id,a.usage]);
  }
  const notes={[favoriteKey]:JSON.stringify(stars),[labelKey]:JSON.stringify(labels),[usageKey]:JSON.stringify(usage)};
  if(Object.values(notes).some(text=>text.length>noteLimit)) throw Error(tr('library.storage'));
  const added=entries.length-previous.personal.length;
  return {added,matched:incoming.personal.length-added,builtin:incoming.builtin.length,
    save:()=>storage.restore(entries,notes)};
}
