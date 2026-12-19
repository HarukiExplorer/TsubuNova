import test from 'node:test';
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
