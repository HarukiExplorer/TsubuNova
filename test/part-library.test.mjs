import test from 'node:test';
import {checkParts,localLimit,readParts,shelfLimit} from '../web/part-reuse.mjs';
import assert from 'node:assert/strict';
import {newProjects,readPartFiles,partLabels,partLibrary,favoriteKey,labelKey} from '../web/part-library.mjs';
import {partSearch,partById} from '../web/parts.mjs';
import {presets} from '../web/presets.mjs';
import {serializeProject} from '../web/project.mjs';

function mock() {
  const contents=new Map();
  return {getItem:k=>contents.get(k)??null,setItem:(k,v)=>contents.set(k,v)};
}
const known=id=>['silk-bloom','mine-custom'].includes(id);

test('Old stars and local labels coexist, ignore missing parts and survive reloads',()=>{
  const storage=mock();
  storage.setItem(favoriteKey,JSON.stringify(['silk-bloom','unknown','__proto__']));
  const a=partLibrary(storage,known);
  assert.equal(a.starred('silk-bloom'),true);
  assert.equal(a.starred('unknown'),false);
  a.toggle('mine-custom');
  a.organize('mine-custom','   火炎   広域  ',['Ｆｉｒｅ','fire',' 火花 ','','熱']);
  const b=partLibrary(storage,known);
  assert.deepEqual(b.info('mine-custom'),{folder:'火炎 広域',tags:['Fire','火花','熱']});
  assert.equal(b.starred('mine-custom'),true);
  b.organize('mine-custom','',[]);
  assert.deepEqual(b.values(),[]);
  assert.throws(()=>a.organize('mine-custom','late',[]));
  assert.deepEqual(partLibrary(storage,known).values(),[]);
  b.toggle('silk-bloom');
  assert.throws(()=>a.toggle('mine-custom'));
  assert.equal(a.starred('mine-custom'),true);
  assert.throws(()=>b.toggle('unknown'));
});

test('Labels are bounded, searchable across languages and independent of raw project text',()=>{
  assert.ok(partSearch('silk  火花')(partById('silk-bloom'),'炎 火花'));
  assert.ok(partSearch('氷  Frost')('霜と氷','FROST'));
  assert.ok(!partSearch('氷  Frost')('霜と氷','Fire'));
  for(const value of ['a'.repeat(25),'a,b','\u202e','\0',5,{}])
    assert.throws(()=>partLabels(value,[]));
  assert.throws(()=>partLabels('Audio',Array.from({length:9},(_,i)=>'T'+i)));
  const storage=mock();
  storage.setItem(labelKey,'bad labels');
  const shelf=partLibrary(storage,known);
  assert.ok(shelf.failed);
  assert.throws(()=>shelf.organize('mine-custom','tags',[]));
  assert.equal(storage.getItem(labelKey),'bad labels');
  storage.setItem=()=>{throw Error('quota');};
  assert.throws(()=>shelf.toggle('mine-custom'));
  assert.equal(shelf.starred('mine-custom'),false);
});

test('Batch JSON import validates every file before merging exact duplicates or checking capacity',async()=>{
  const p=presets[0],q={...p,seed:p.seed+1};
  const files=[p,p,q].map(project=>new Blob([serializeProject(project)]));
  const projects=await readPartFiles(files);
  assert.deepEqual(newProjects(projects,[]),[p,q]);
  assert.deepEqual(newProjects(projects,[{project:p}]),[q]);
  assert.deepEqual(newProjects(projects,[...Array(23).fill({project:p}),{project:q}]),[]);
  assert.throws(()=>newProjects(projects,Array(24).fill({project:p})));
  for(const wrong of [[],Array(25).fill(files[0]),[...files,new Blob(['{'])],[...files,new Blob(['x'.repeat(65537)])]])
    await assert.rejects(readPartFiles(wrong));
});

test('A local collection grows past one public pack without changing the import limits',()=>{
  const rows=Array.from({length:shelfLimit},(_,i)=>({
    id:'mine-'+String(i).padStart(36,'0'),project:{...presets[0],seed:i+1234}
  }));
  assert.equal(readParts(JSON.stringify(rows)).length,shelfLimit);
  const extra={...rows[0],id:'mine-'+'c'.repeat(36),credit:{author:'A',title:'Sun',license:'MIT'}};
  assert.throws(()=>readParts(JSON.stringify([...rows,extra])));
  assert.equal(checkParts([...rows,extra]).at(-1).credit.author,'A');
  assert.throws(()=>checkParts([...rows,rows[0]]));
  assert.throws(()=>checkParts(Array(localLimit+1).fill(extra)));
  assert.throws(()=>newProjects([presets[1]],rows));
  assert.equal(newProjects([presets[1]],rows,localLimit).length,1);
  assert.throws(()=>newProjects(Array(shelfLimit+1).fill(presets[0]),[],localLimit));
});

test('Favorites and tags become visible only after their storage transaction succeeds',async()=>{
  const storage=mock(),update=storage.setItem;
  storage.setItem=async()=>{throw Error('aborted');};
  const library=partLibrary(storage,known);
  await assert.rejects(library.toggle('silk-bloom'));
  await assert.rejects(library.organize('silk-bloom','Sun',['Fire']));
  assert.equal(library.starred('silk-bloom'),false);
  assert.deepEqual(library.values(),[]);
  storage.setItem=async(k,v)=>update(k,v);
  await library.toggle('silk-bloom');
  assert.equal(library.starred('silk-bloom'),true);
});
