import {tr} from './i18n.mjs';
import {importPart,shelfLimit} from './part-reuse.mjs';
import {serializeProject} from './project.mjs';

export const favoriteKey='tsubunova.favoriteParts';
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

// Keep the user's existing stars. Labels stay outside projects, exports and
// MCP revisions. Reject stale writes when another tab has organized parts.
export function partLibrary(storage,known) {
  function collection(key,parse) {
    let previous,failed=false,value=parse([]);
    try {
      previous=storage.getItem(key);
      if(previous!==null) {
        if(previous.length>256*1024) throw Error();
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
          if(text.length>256*1024) throw Error();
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
  return {
    failed:stars.failed||labels.failed,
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
