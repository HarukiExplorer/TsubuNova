import {tr} from './i18n.mjs';
import {importPart,shelfLimit} from './part-reuse.mjs';
import {serializeProject} from './project.mjs';

export const favoriteKey='tsubunova.favoriteParts';
// Enough room for 1024 fully tagged rows including escaped Unicode.
export const noteLimit=2*1024*1024;
export const usageKey='tsubunova.partUsage.v1';
export const labelKey='tsubunova.partLabels.v1';

const bad=()=>{throw Error(tr('library.invalid'));};
function label(value) {
  if(typeof value!=='string') bad();
  const text=value.normalize('NFKC').trim().replace(/\s+/gu,' ');
  if(Array.from(text).length>24||/[\p{Cc}\p{Cf},、]/u.test(text)) bad();
  return text;
}
export function partLabels(folder,tags) {
  if(!Array.isArray(tags)||tags.length>32) bad();
  const unique=new Map();
  for(const raw of tags) {
    const name=label(raw);
    if(name&&!unique.has(name.toLowerCase())) unique.set(name.toLowerCase(),name);
  }
  if(unique.size>8) bad();
  return {folder:label(folder),tags:[...unique.values()]};
}

export function usageInfo(info) {
  if(!info||!Number.isSafeInteger(info.count)||info.count<1||info.count>1e9||
    !Number.isSafeInteger(info.last)||info.last<0||info.last>8640000000000000) bad();
  return {count:info.count,last:info.last};
}

// Keep the user's existing stars. Labels stay outside projects, exports and
// MCP revisions. Reject stale writes when another tab has organized parts.
export function partLibrary(storage,known) {
  function collection(key,parse) {
    let previous,failed=false,value=parse([]);
    try {
      previous=storage.getItem(key);
      if(previous!==null) {
        if(previous.length>noteLimit) throw Error();
        const rows=JSON.parse(previous);
        if(!Array.isArray(rows)||rows.length>1024) throw Error();
        value=parse(rows);
      }
    } catch {failed=true;}
    return {
      get value(){return value;},
      get failed(){return failed;},
      save(next) {
        try {
          if(failed||storage.getItem(key)!==previous) throw Error();
          const rows=[...next].filter(item=>known(typeof item==='string'?item:item[0]));
          const validated=parse(rows),text=JSON.stringify(rows);
          if(text.length>noteLimit) throw Error();
          const result=storage.setItem(key,text);
          const done=()=>{previous=text;value=validated;};
          if(result?.then) return result.then(done,()=>{throw Error(tr('library.storage'));});
          done();
        } catch {throw Error(tr('library.storage'));}
      }
    };
  }
  const stars=collection(favoriteKey,rows=>new Set(rows.filter(id=>typeof id==='string'&&known(id))));
  const labels=collection(labelKey,rows=>{
    const notes=new Map();
    for(const row of rows) {
      if(!Array.isArray(row)||row.length!==2||typeof row[0]!=='string'||!row[1]) bad();
      const [id,{folder,tags}]=row;
      if(known(id)) notes.set(id,partLabels(folder,tags));
    }
    return notes;
  });
  const usage=collection(usageKey,rows=>{
    const visits=new Map();
    for(const row of rows) {
      if(!Array.isArray(row)||row.length!==2||typeof row[0]!=='string') bad();
      if(known(row[0])) visits.set(row[0],usageInfo(row[1]));
    }
    return visits;
  });
  return {
    failed:stars.failed||labels.failed||usage.failed,
    usage:id=>usage.value.get(id),
    used(ids,now=Date.now()) {
      const next=new Map(usage.value);
      let changed=false;
      for(const id of new Set(ids)) if(known(id)) {
        const count=Math.min(1e9,(next.get(id)?.count??0)+1);
        next.set(id,usageInfo({count,last:now}));changed=true;
      }
      if(changed) return usage.save(next);
    },
    starred:id=>stars.value.has(id),
    info:id=>labels.value.get(id)??{folder:'',tags:[]},
    values:()=>[...labels.value].filter(([id])=>known(id)).map(([,info])=>info),
    toggle(id) {
      if(!known(id)) bad();
      const next=new Set(stars.value);
      if(next.has(id)) next.delete(id);
      else next.add(id);
      return stars.save(next);
    },
    organize(id,folder,tags) {
      if(!known(id)) bad();
      const info=partLabels(folder,tags);
      const next=new Map(labels.value);
      if(!info.folder&&!info.tags.length) next.delete(id);
      else next.set(id,info);
      return labels.save(next);
    }
  };
}

// Parse the whole batch before changing the shelf. Two different projects
// may have the same name. Only exact canonical duplicates can be skipped.
export function newProjects(projects,entries,capacity=shelfLimit) {
  if(!projects.length||projects.length>shelfLimit) throw Error(tr('library.limit'));
  const seen=new Set(entries.map(({project})=>serializeProject(project)));
  const added=projects.filter(project=>{
    const text=serializeProject(project);
    if(seen.has(text)) return false;
    seen.add(text);return true;
  });
  if(entries.length+added.length>capacity) throw Error(tr('library.space',{n:capacity-entries.length}));
  return added;
}
export async function readPartFiles(files) {
  if(!files.length||files.length>shelfLimit) throw Error(tr('library.limit'));
  if(files.some(file=>file.size>65536)) throw Error(tr('main.fileSize'));
  return Promise.all(files.map(importPart));
}
