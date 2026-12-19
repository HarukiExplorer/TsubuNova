import test from 'node:test';
import assert from 'node:assert/strict';
import {partLibrary,usageKey,usageInfo} from '../web/part-library.mjs';
import {backupLibrary,readLibraryBackup,planRestore,backupLimit} from '../web/library-backup.mjs';
import {parts} from '../web/parts.mjs';
import {presets} from '../web/presets.mjs';

const builtin='solar-trails';
const entry=(name,creator='A')=>({id:'mine-'+crypto.randomUUID(),project:{...presets[0],name},
  credit:{title:'Winter',author:creator,license:'MIT',credits:'Testing'}});
function shelf(items=[]) {
  const data=new Map();
  return {entries:items,getItem:key=>data.get(key)??null,setItem:(k,v)=>data.set(k,v),
    restore(entries,notes) {
      this.entries=entries;
      for(const [k,v] of Object.entries(notes)) data.set(k,v);
    }};
}
const edits=storage=>partLibrary(storage,id=>id===builtin||storage.entries.some(e=>e.id===id));

test('Count one use per applied part, ignore unrelated IDs and bound history',()=>{
  const a=shelf([entry('Glow')]),id=a.entries[0].id,library=edits(a);
  library.used([id,id,builtin,'other'],200);
  library.used([builtin],250);
  assert.deepEqual(edits(a).usage(id),{count:1,last:200});
  assert.deepEqual(edits(a).usage(builtin),{count:2,last:250});
  assert.ok(!a.getItem(usageKey).includes('other'));
  assert.throws(()=>usageInfo({count:2,last:-1}));
  assert.throws(()=>usageInfo({count:Infinity,last:0}));
});

test('Backup remaps private IDs and preserves copies, provenance, local labels, stars and usage',async()=>{
  const a=shelf([entry('Ice'),entry('Ice'),entry('Ice','B')]);
  const library=edits(a);
  library.toggle(a.entries[0].id);
  library.toggle(builtin);
  library.organize(a.entries[0].id,'Here',['One']);
  library.organize(a.entries[1].id,'There',['Two']);
  library.organize(builtin,'Tutorial',['Intro']);
  library.used([builtin,a.entries[0].id],10);
  a.setItem('unrelated','outside library');
  const data=backupLibrary(a);
  const text=await data.text();
  assert.ok(!text.includes('outside library')&&!text.includes(a.entries[0].id));
  const b=shelf([entry('Ice')]),id=b.entries[0].id;
  edits(b).organize(id,'Existing',['Prior']);
  const input=await readLibraryBackup(data);
  const plan=planRestore(b,input);
  assert.deepEqual([plan.added,plan.matched,plan.builtin],[2,1,1]);
  assert.equal(b.entries.length,1);
  await plan.save();
  const restored=edits(b);
  assert.deepEqual(restored.info(id),{folder:'Existing',tags:['Prior']});
  assert.deepEqual(restored.usage(id),{count:1,last:10});
  assert.equal(restored.info(b.entries[1].id).folder,'There');
  assert.equal(restored.info(builtin).folder,'Tutorial');
  assert.equal(restored.starred(builtin),true);
  assert.equal(restored.starred(id),true);
  assert.equal(b.entries[2].credit.author,'B');
  const retry=planRestore(b,input);
  assert.equal(retry.added,0);
  await retry.save();
  assert.deepEqual(edits(b).usage(builtin),{count:1,last:10});
  assert.equal(b.entries.length,3);
});

test('Reject unknown or corrupt backups and over-capacity restores before writing',async()=>{
  const data=backupLibrary(shelf([entry('Ice')]));
  const input=await readLibraryBackup(data);
  const full=shelf(Array.from({length:512},(_,i)=>entry('Saved '+i)));
  assert.throws(()=>planRestore(full,input));
  assert.equal(full.entries.length,512);
  for(const change of [b=>b.version++,b=>b.format='tsubunova.parts',b=>b.path='other',b=>b.personal[0].project.layers=[],
    b=>b.personal[0].labels={folder:3,tags:[]},b=>b.personal[0].credit.author='',b=>b.personal[0].notes='x',
    b=>b.personal[0].usage={count:1,last:-1},b=>b.personal[0].star='true',b=>b.personal=Array(513).fill(null),
    b=>b.builtin=[{id:'unknown'}],b=>b.builtin=[{id:builtin},{id:builtin}]]) {
    const b=JSON.parse(await data.text());change(b);
    await assert.rejects(readLibraryBackup(new Blob([JSON.stringify(b)])));
  }
  await assert.rejects(readLibraryBackup({size:backupLimit+1}));
  await assert.rejects(readLibraryBackup(new Blob([Uint8Array.of(255)])));
  assert.throws(()=>backupLibrary({...full,readOnly:true}));
});

test('Full libraries preserve eight long tags on every built-in and personal part',async()=>{
  const labels={folder:'🌌'.repeat(24),tags:Array.from({length:8},(_,i)=>'🌠'.repeat(23)+i)};
  const items=Array.from({length:512},(_,i)=>entry('Saved '+i));
  const a=shelf();
  const input={builtin:parts.map(({id})=>({id,labels})),personal:items.map(({project,credit})=>({project,credit,labels}))};
  await planRestore(a,input).save();
  const restored=await readLibraryBackup(backupLibrary(a));
  assert.deepEqual(restored,input);
});
