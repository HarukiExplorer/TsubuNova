import test from 'node:test';
import assert from 'node:assert/strict';
import {createDrafts,recoveries,recoveryLimit} from '../web/drafts.mjs';
import {presets} from '../web/presets.mjs';
import {serializeProject} from '../web/project.mjs';

const key='tsubunova.studio.1.relay';
const text=name=>serializeProject({...presets[0],name});
function memory() {
  const values=new Map();
  return {
    getItem:k=>values.get(k)??null,
    setItem:(k,v)=>values.set(k,v),
    removeItem:k=>values.delete(k),
    key:i=>[...values.keys()][i],
    get length(){return values.size;}
  };
}
function editor(storage,session=memory()) {
  return createDrafts(key,{shared:()=>storage,tab:()=>session});
}
test('A stale tab keeps its own edits through reload without overwriting the first tab',()=>{
  const storage=memory(),session=memory(),a=editor(storage),b=editor(storage,session);
  a.load();b.load();
  a.save(text('First'));
  b.check();assert.equal(b.status,'conflict');
  b.save(text('Second'));
  assert.equal(storage.getItem(key),text('First'));
  const reopened=editor(storage,session);
  assert.equal(reopened.load(true).name,'Second');
  assert.equal(reopened.conflict,true);
  assert.equal(editor(storage).load().name,'First');
  assert.equal(reopened.latest().name,'First');
  reopened.save(text('Merged'));
  assert.equal(reopened.status,'saved');
  a.save(text('Race without storage event'));
  assert.equal(a.conflict,true);
  assert.equal(storage.getItem(key),text('Merged'));
  assert.deepEqual(recoveries(storage).map(x=>x.title),['Race without storage event','Merged','Second','First']);
});
test('A committed tab copy survives a concurrent write, independent of the undo stack',()=>{
  const storage=memory(),session=memory(),a=editor(storage,session);
  a.load();a.save(text('One'));
  storage.setItem(key,text('Other'));
  const b=editor(storage,session);
  assert.equal(b.load(true).name,'One');
  b.save(text('Recovered'));
  assert.equal(storage.getItem(key),text('Other'));
  assert.equal(editor(storage,session).load().name,'Other');
});
test('Recovery history is bounded, validated and does not evict named snapshots',()=>{
  const storage=memory(),a=editor(storage);
  storage.setItem('tsubunova.snapshot.1.keep','named');
  storage.setItem('flux.studio.1.relay',text('Legacy'));
  assert.equal(a.load().name,'Legacy');
  for(let i=0;i<12;i++) a.save(text('V'+i));
  a.save(text('V11'));
  assert.equal(storage.length,recoveryLimit+3);
  const items=recoveries(storage);
  assert.equal(items[0].title,'V11');
  storage.setItem(items[1].key,'invalid');
  assert.equal(recoveries(storage).length,recoveryLimit-1);
  assert.equal(storage.getItem('tsubunova.snapshot.1.keep'),'named');
  assert.equal(storage.getItem('flux.studio.1.relay'),text('Legacy'));
});
test('Unavailable or full storage cannot be mistaken for a successful save',()=>{
  const storage=memory(),a=editor(storage);
  storage.setItem(key,'invalid');
  assert.throws(()=>a.load());
  assert.equal(a.status,'failed');
  storage.setItem=()=>{throw Error('full');};
  assert.throws(()=>a.save(text('Unsaved')),/full/);
  assert.equal(a.status,'failed');
  const blocked=createDrafts(key,{shared:()=>{throw Error('denied');},tab:()=>memory()});
  blocked.load();
  assert.equal(blocked.status,'failed');
});
