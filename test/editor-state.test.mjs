import {test} from 'node:test';
import assert from 'node:assert/strict';
import {advanceClock} from '../web/playback.mjs';
import {bindFiles} from '../web/project-io.mjs';
import {presets} from '../web/presets.mjs';

test('the preview clock wraps overshoot, freezes a paused view and stops at the final camera key',()=>{
  const p={duration:2,loop:true},clock={time:1.75,playing:true};
  advanceClock(clock,p,.5);
  assert.equal(clock.time,.25);
  advanceClock(clock,p,1.5,1.25);
  assert.deepEqual(clock,{time:1.25,playing:false});
  advanceClock(clock,p,1);
  assert.equal(clock.time,1.25);
  p.loop=false;
  clock.playing=true;clock.repeatPreview=true;
  advanceClock(clock,p,3);
  assert.equal(clock.time,.25);
  clock.repeatPreview=false;
  advanceClock(clock,p,3);
  assert.equal(clock.time,2);assert.equal(clock.playing,false);
});

test('a slow project read cannot replace a newer edit or supersede another file',async t=>{
  const before=globalThis.document;
  t.after(()=>{if(before) globalThis.document=before;else delete globalThis.document;});
  globalThis.document={};
  let state='a',applied=[],messages=[];
  const read=bindFiles({$:()=>({}),dialog:{open:false},snapshot:()=>state,
    notice:m=>messages.push(m),replace:p=>applied.push(p.name)});
  const file=n=>({name:'Test.json',size:2000,text:async()=>JSON.stringify(presets[n])});
  const pending=read(file(0));state='new edit';await pending;
  assert.deepEqual(applied,[]);assert.equal(messages.length,1);
  await Promise.all([read(file(0)),read(file(1))]);
  assert.deepEqual(applied,[presets[1].name]);
  assert.equal(messages.length,2);
});
