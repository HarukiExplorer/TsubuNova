import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {setTimeout as wait} from 'node:timers/promises';
import {createExportMemo,volumeKey,meshKey,memoLimit} from '../lib/export-memo.mjs';
import {exportSession} from '../lib/export-session.mjs';
import {archive,exportPackage} from '../lib/export.mjs';
import {spatialFixture,textureFixture} from './fixtures.mjs';
import {server} from '../server.mjs';

const effect=()=>{
  const p=spatialFixture();
  p.duration=.5;p.look.quality='low';
  return p;
};

test('Retain independent buffers within byte, count and idle limits',async()=>{
  const memo=createExportMemo({limit:5,slots:2,lifetime:0});
  const build=()=>Buffer.from('ab');
  memo.get('one',build)[0]=100;
  memo.get('two',build);
  assert.equal(memo.get('one',build).toString(),'ab');
  memo.get('three',build);
  assert.ok(!memo.has('two'));
  memo.get('four',()=>Buffer.alloc(5));
  assert.equal(memo.stats().entries,1);
  assert.equal(memo.stats().bytes,5);
  memo.get('five',()=>Buffer.alloc(6));
  assert.ok(!memo.has('five'));
  assert.throws(()=>memo.get('bad',()=>{throw Error('cancel');}));
  assert.equal(memo.stats().hits,1);
  memo.clear();assert.equal(memo.stats().bytes,0);
  const short=createExportMemo({lifetime:15});
  short.get('one',build);
  await wait(40);
  assert.equal(short.stats().entries,0);
});

test('Reuse only matching derived buffers and regenerate manifests, patches and project files',()=>{
  const p=effect(),memo=createExportMemo();
  const first=exportPackage([p],'unreal',undefined,undefined,{memo});
  assert.equal(memo.stats().entries,2);
  const q={...p,markers:[{name:'Mark',time:.2}]};
  assert.equal(volumeKey(p),volumeKey(q));
  assert.equal(meshKey(p,1),meshKey(q,1));
  const args=[[q],'unreal',undefined,{previous:first.manifest,changesOnly:true}];
  const patch=exportPackage(...args,{memo});
  assert.equal(memo.stats().hits,2);
  assert.deepEqual(patch,exportPackage(...args));
  assert.ok(patch.files.has('Projects/0.tsubunova.json'));
  assert.ok(!patch.files.has('Meshes/0-Rock-1.obj'));
  assert.deepEqual(archive([q],'godot',undefined,undefined,{memo}),archive([q],'godot'));
  assert.equal(memo.stats().hits,4);
  q.layers=structuredClone(q.layers);
  q.layers[0].size+=2;
  assert.notEqual(volumeKey(p),volumeKey(q));
  assert.equal(meshKey(p,1),meshKey(q,1));
  q.seed++;assert.notEqual(meshKey(p,1),meshKey(q,1));
  assert.deepEqual(archive([q],'unity',{pipeline:'urp'},undefined,{memo}),archive([q],'unity',{pipeline:'urp'}));
  assert.equal(memo.stats().hits,4);
  assert.throws(()=>archive([{...p,duration:0}],'godot',undefined,undefined,{memo}));
});

test('Compiled optics keys include the source, target language and color inputs',()=>{
  const p=textureFixture(),memo=createExportMemo();
  for(const target of ['unity','unreal','godot','godot']) {
    assert.deepEqual(archive([p],target,undefined,undefined,{memo}),archive([p],target));
  }
  assert.equal(memo.stats().hits,2);
  assert.equal(memo.stats().entries,2);
  delete p.layers[0].texture;
  p.layers[0].shader='return vec4(0.5,0.8,0.3,0);';
  archive([p],'unity',undefined,undefined,{memo});
  p.layers[0].color='#ff0000';
  assert.deepEqual(archive([p],'unreal',undefined,undefined,{memo}),archive([p],'unreal'));
  assert.equal(memo.stats().entries,4);
});

test('An aborted or concurrent render cannot consume an unrelated response',async t=>{
  const session=exportSession({idle:10000});
  t.after(()=>session.close());
  const signal=new AbortController(),live=new AbortController();
  const project=effect();
  const first=session.run({engine:'unreal',project},signal.signal);
  const second=session.run({engine:'godot',project},live.signal);
  assert.throws(()=>session.clear());
  signal.abort();
  await assert.rejects(first,{name:'AbortError'});
  assert.deepEqual((await second).body,archive([project],'godot'));
  assert.equal(session.stats(),undefined);
  await assert.rejects(session.run({engine:'unity',project:{}},live.signal));
  assert.equal((await session.run({engine:'unity',project},live.signal)).reused,0);
  assert.equal((await session.run({engine:'godot',project},live.signal)).reused,2);
  session.clear();
  assert.equal(session.stats(),undefined);
});

test('Editor reports counts only, respects the local origin and clears the warm worker',async t=>{
  const app=server({},{}).listen(0,'127.0.0.1');
  await once(app,'listening');t.after(()=>app.close());
  const origin='http://127.0.0.1:'+app.address().port;
  const post=(path,input,from=origin)=>fetch(origin+'/api/'+path,{method:'POST',
    headers:{origin:from,'content-type':'application/json'},body:JSON.stringify(input)});
  const stats=action=>post('export-cache',{action}).then(r=>r.json());
  const empty={bytes:0,entries:0,limit:memoLimit};
  assert.deepEqual(await stats('stats'),empty);
  const project=effect();
  for(const expected of [0,2]) {
    const r=await post('export',{engine:'godot',project});
    assert.equal(r.status,200);
    assert.equal(r.headers.get('x-tsubunova-reused'),String(expected));
    assert.deepEqual(Buffer.from(await r.arrayBuffer()),archive([project],'godot'));
  }
  assert.equal((await stats('stats')).entries,2);
  assert.equal((await post('export-cache',{action:'clear'},'https://example.invalid')).status,403);
  assert.equal((await post('export-cache',{action:'clear',key:'x'})).status,400);
  assert.equal((await stats('stats')).entries,2);
  assert.deepEqual(await stats('clear'),empty);
});
