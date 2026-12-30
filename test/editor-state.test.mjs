import {test} from 'node:test';
import assert from 'node:assert/strict';
import {advanceClock} from '../web/playback.mjs';
import {bindFiles} from '../web/project-io.mjs';
import {presets} from '../web/presets.mjs';
import {factoryProject,studyReplay} from '../web/impact-studies.mjs';
import {maxReplayBytes} from '../web/shot-record.mjs';
import {tr} from '../web/i18n.mjs';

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

test('Open recognizes replay contents, respects separate byte limits and waits for confirmation',async t=>{
  const before=globalThis.document;
  t.after(()=>{if(before) globalThis.document=before;else delete globalThis.document;});
  globalThis.document={};
  const frost=factoryProject('frost-mirror'),shot=studyReplay('frost-mirror',frost);
  const controls={},messages=[],opened=[],projects=[];
  const $=id=>controls[id]??={};
  const dialog={open:false,close(){this.open=false;}};
  let project=frost,revision=0;
  const read=bindFiles({$,dialog,modal(){dialog.open=true;},current:()=>project,snapshot:()=>revision,
    notice:text=>messages.push(text),replace:p=>projects.push(p),openPlaytest:(_,record)=>opened.push(record)});
  const file=(data,name='renamed.json',min=0)=>{
    const text=JSON.stringify(data).padEnd(min);
    return {name,size:Buffer.byteLength(text),text:async()=>text};
  };
  await read(file(shot,'renamed.json',maxReplayBytes));
  assert.equal(dialog.open,true);
  assert.deepEqual(opened,[]);
  $('cancel-shot').onclick();
  assert.equal(dialog.open,false);
  assert.deepEqual(opened,[]);
  await read(file(shot));
  revision++;
  await $('open-shot').onclick();
  assert.deepEqual(opened,[]);
  assert.equal(messages.at(-1),tr('main.fileChanged'));
  assert.equal(dialog.open,false);
  const slow=read(file(shot));
  await read(file(frost,'misleading.replay.json'));
  await slow;
  assert.deepEqual(projects,[frost]);
  assert.equal(dialog.open,false);
  for(const bad of [{...shot,version:2},{...shot,keys:[]},{...shot,extra:1}]) {
    const count=messages.length;
    await read(file(bad));
    assert.equal(messages.length,count+1);
    assert.equal(dialog.open,false);
  }
  await read(file(frost,'project.json',65537));
  assert.equal(messages.at(-1),tr('main.fileSize'));
  await read({name:'large.json',size:maxReplayBytes+1,text:()=>assert.fail('oversized replay read')});
  assert.equal(messages.at(-1),tr('replay.fileSizes'));
  project=presets[0];
  await read(file(shot));
  assert.equal(messages.at(-1),tr('replay.needSkill'));
  assert.equal(dialog.open,false);
  assert.deepEqual(projects,[frost]);
  assert.deepEqual(opened,[]);
  project=frost;
  await read(file(shot,'renamed.json',maxReplayBytes));
  await $('open-shot').onclick();
  assert.deepEqual(opened,[shot]);
});
