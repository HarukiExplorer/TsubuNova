import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {server} from '../server.mjs';
import {presets} from '../web/presets.mjs';
import {archive,exportPackage} from '../lib/export.mjs';
import {gameBytes} from '../web/game-sound.mjs';
import {bindGameAudio} from '../web/game-audio-panel.mjs';
import {tr} from '../web/i18n.mjs';

const gameAudio={mode:'stereo'},engine='godot';
function source() {
  const p={...structuredClone(presets[0]),duration:.5};
  p.layers[0].sfx={voice:'sample',sample:'a'.repeat(64)};
  return p;
}
function confirmed(p) {
  return {consent:true,pcm:Buffer.alloc(gameBytes(p.duration,2)-44,37).toString('base64')};
}

test('turning off game audio clears recording consent before the next export',async()=>{
  const fields={
    sound:{querySelectorAll:()=>[]},mix:{value:''},rights:{checked:false},
    wav:{},retire:{},distance:{},consent:{},near:{valueAsNumber:1},far:{valueAsNumber:30}
  };
  const panel=bindGameAudio(source(),{getElementById:id=>fields[id.slice('game-'.length)]});
  const choose=value=>{fields.mix.value=value;fields.mix.onchange();};
  panel.previous(true);
  assert.equal(fields.retire.hidden,false);
  choose('spatial');
  assert.equal(fields.distance.hidden,false);
  assert.equal(fields.consent.hidden,false);
  fields.rights.checked=true;
  choose('');
  assert.equal(fields.rights.checked,false);
  assert.equal(fields.consent.hidden,true);
  const silent={};
  await panel.attach(silent);
  assert.deepEqual(silent,{});
  choose('stereo');
  assert.equal(fields.distance.hidden,true);
  assert.throws(()=>panel.preflight(),{message:tr('compat.missing')});
  await assert.rejects(panel.attach({}),{message:tr('gameAudio.permission')});
  fields.rights.checked=true;
  const data={};
  await assert.rejects(panel.attach(data),{message:tr('compat.missing')});
  assert.deepEqual(data,{});
});

test('Require an opted-in mix of the exact length, format and channel count',()=>{
  const p=source(),ok=confirmed(p);
  const pack=(recordingMix,opts=gameAudio,items=[p])=>
    exportPackage(items,engine,undefined,undefined,{gameAudio:opts,recordingMix});
  const file=pack(ok);
  assert.equal(file.files.get('Audio/Clip0.wav').subarray(44).toString('base64'),ok.pcm);
  assert.match(file.files.get('README.txt').toString(),/external audio/);
  assert.doesNotMatch(file.files.get('TsubuNova.audio.json').toString(),/a{64}/);
  for(const invalid of [null,{}, {...ok,consent:1},{...ok,consent:false},{...ok,tag:'metadata'},
    {...ok,pcm:ok.pcm.slice(4)},{...ok,pcm:ok.pcm.slice(1)+'!'}, {...ok,pcm:ok.pcm+'===='}])
    assert.throws(()=>pack(invalid));
  assert.throws(()=>pack(ok,{mode:'spatial'}));
  assert.throws(()=>pack(ok,gameAudio,[p,{...p,name:'Second'}]));
  assert.throws(()=>pack(ok,gameAudio,[presets[0]]));
  assert.throws(()=>exportPackage([p],engine,undefined,undefined,{recordingMix:ok}));
});

test('Only the editor game route accepts a confirmed recording mix and isolates it from the warm cache',async t=>{
  const app=server({},{}).listen(0,'127.0.0.1');
  await once(app,'listening');t.after(()=>app.close());
  const origin='http://127.0.0.1:'+app.address().port;
  const route='export-with-audio';
  const post=(input,path=route,from=origin,type='application/json')=>fetch(origin+'/api/'+path,
    {method:'POST',headers:{origin:from,'content-type':type},body:JSON.stringify(input)});
  const project=source(),recordingMix=confirmed(project);
  const payload={engine,project,gameAudio,recordingMix};
  const response=await post(payload);
  assert.equal(response.status,200);
  assert.deepEqual(Buffer.from(await response.arrayBuffer()),archive([project],engine,undefined,undefined,{gameAudio,recordingMix}));
  const {entries}=await (await post({action:'stats'},'export-cache')).json();
  assert.equal(entries,0);
  const plain={engine,project:presets[0],gameAudio};
  const {manifest}=exportPackage([plain.project],engine,undefined,undefined,{gameAudio});
  const full=await post({...plain,update:{previous:manifest,changesOnly:true}});
  assert.equal(full.status,200);
  assert.equal(Buffer.from(await full.arrayBuffer()).includes('RIFF'),false);
  assert.equal((await post(payload,route,'https://other.invalid')).status,403);
  assert.equal((await post(payload,route,origin,'text/plain')).status,403);
  assert.equal((await post(payload,'export')).status,413);
  assert.equal((await post(plain,'export')).status,400);
  assert.equal((await post(payload,'update-export')).status,400);
  for(const bad of [{...plain,debug:true},{...plain,engine:'card'},{...plain,engine:'flipbook'},
    {...payload,recordingMix:{...recordingMix,consent:false}},{...payload,recordingMix:{...recordingMix,pcm:'abcd'}},
    {...payload,recordingMix:undefined},{...plain,recordingMix},{...plain,gameAudio:undefined},
    {...plain,options:{padding:'x'.repeat(208*1024)}}])
    assert.equal((await post(bad)).status,400);
});
