import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {readFileSync} from 'node:fs';
import {server} from '../server.mjs';
import {cueSheet,createAudition} from '../web/sound.mjs';
import {makeLayer,presets} from '../web/presets.mjs';
import {parts,composeParts} from '../web/parts.mjs';
import {parseProject,serializeProject} from '../web/project.mjs';

const layer=(motion,opts={})=>makeLayer(motion,motion,'#4080ff','#1c70a7',{life:1,...opts});
const project=(...layers)=>({layers,duration:12});

test('Every preset, example, part and combination has a bounded, non-destructive sound preview',()=>{
  const examples=['AstralBloom','AzureHelix','Stone','MoonGarden'].map(name=>parseProject(
    readFileSync(new URL('../examples/'+name+'.tsubunova.json',import.meta.url),'utf8')));
  const library=parts.map(({id})=>composeParts([{id}],{name:id}));
  const kinds=new Map();
  for(const p of [...presets,...examples,...library]) {
    const original=serializeProject(p);
    const cues=cueSheet(p);
    assert.ok(cues.length>0,p.name);
    assert.ok(new Set(cues.map(c=>c.kind)).size<=3);
    for(const {kind,start,end,offset,gain} of cues) {
      assert.ok(start>=0&&start<end&&end<=p.duration,p.name);
      assert.ok(gain>0&&gain<=1);
      assert.ok(offset>=.5&&offset+6<=105);
      kinds.set(kind,offset);
    }
    assert.equal(serializeProject(p),original);
  }
  assert.equal(new Set(kinds.values()).size,15);
});

test('Triggers use the effective end, suppress duplicate impacts and preserve gaps',()=>{
  const a=layer('bolt',{delay:.5});
  const b=layer('bolt',{trigger:0,event:'end',delay:.25});
  const extra=layer('rain',{enabled:false});
  const p=project(a,b,extra,layer('bolt',{delay:.52}),layer('bolt',{delay:12}));
  assert.deepEqual(cueSheet(p).map(c=>[c.kind,c.start,c.end]),[['thunder',.5,1.52],['thunder',1.75,2.75]]);
  assert.deepEqual(cueSheet(project(extra)),[]);
  const rain=cueSheet(project(layer('rain',{delay:2}),layer('rain',{delay:4})));
  assert.equal(rain.length,1);
  assert.deepEqual([rain[0].start,rain[0].end,rain[0].loop],[2,12,true]);
});

function device() {
  const sources=[];
  const node={connect(){},disconnect(){}};
  const ctx={
    currentTime:2,state:'running',async resume(){},
    createBufferSource(){
      const source={...node,playbackRate:{},start(...args){this.started=args;},stop(t){this.stopped=t;}};
      sources.push(source);return source;
    },
    createGain(){return {...node,gain:{setValueAtTime(){},linearRampToValueAtTime(){},cancelScheduledValues(){}}};}
  };
  return {ctx,sources,open:()=>ctx,read:async()=>({})};
}

test('Stays muted until a gesture and never starts after a cancelled or failed load',async()=>{
  const d=device();
  let loads=0,opens=0,errors=0;
  const pending=Promise.withResolvers();
  const a=createAudition({
    open:()=>{opens++;return d.ctx;},
    read:()=>{loads++;return pending.promise;},failed:()=>errors++
  });
  const play=()=>a.sync(presets[0],0,0,1,true);
  play();
  assert.deepEqual([opens,loads,a.enabled,a.pending],[0,0,false,false]);
  const preparing=a.toggle();
  play();
  assert.deepEqual([opens,loads,a.pending],[1,1,true]);
  assert.equal(await a.toggle(),false);
  pending.resolve({});
  assert.equal(await preparing,false);
  play();
  assert.equal(d.sources.length,0);
  assert.equal(await a.toggle(),true);
  assert.deepEqual([loads,opens,a.enabled,a.pending,errors],[1,1,true,false,0]);

  const b=createAudition({...d,read:async()=>{if(!errors) throw Error('decode');return {};},failed:()=>errors++});
  assert.equal(await b.toggle(),false);
  assert.deepEqual([b.enabled,b.pending,errors],[false,false,1]);
  assert.equal(await b.toggle(),true);
  const unsupported=createAudition({open(){throw Error('unavailable');},failed:()=>errors++});
  assert.equal(await unsupported.toggle(),false);
  assert.equal(errors,2);
});

test('Rapidly re-enabling shares one decode and discards the stale start',async()=>{
  const d=device(),wait=Promise.withResolvers();
  let reads=0;
  const a=createAudition({...d,read:()=>{reads++;return wait.promise;}});
  const opening=a.toggle();
  a.mute();
  const restart=a.toggle();
  wait.resolve({});
  assert.deepEqual(await Promise.all([opening,restart]),[false,true]);
  assert.equal(reads,1);
  assert.ok(a.enabled&&!a.pending);
});

test('Timeline schedules once and follows speed, pause, seek, edits, clock drift and loops',async()=>{
  const d=device(),a=createAudition(d);
  const p=project(layer('rain',{delay:1}));
  const offset=cueSheet(p)[0].offset;
  await a.toggle();
  a.sync(p,0,0,2,true);
  const first=d.sources[0];
  assert.deepEqual(first.started,[2.5,offset]);
  assert.equal(first.stopped,8);
  assert.equal(first.playbackRate.value,2);
  assert.ok(first.loop);
  assert.equal(first.loopStart,offset);
  assert.equal(first.loopEnd,offset+6);
  d.ctx.currentTime=2.5;
  a.sync(p,0,1,2,true);
  assert.equal(d.sources.length,1);
  a.sync(p,0,1,2,false);
  assert.ok(first.stopped<2.52);
  first.onended();
  a.sync(p,0,8,.5,true);
  assert.deepEqual(d.sources.at(-1).started,[2.5,offset+1]);
  a.sync(p,1,8,.5,true);
  a.sync(p,1,8,1,true);
  a.sync(p,1,0,1,true);
  d.ctx.currentTime=2.75;
  a.sync(p,1,.11,1,true);
  assert.equal(d.sources.length,6);
  d.ctx.state='suspended';
  a.sync(p,1,.2,1,true);
  assert.ok(d.sources.at(-1).stopped<2.77);
  d.ctx.state='running';
  a.sync(project(layer('ice',{life:10})),0,7,1,true);
  assert.equal(d.sources.length,6,'never play into a neighboring cell');
  a.sync(p,1,.2,1,true);
  a.mute();
  assert.equal(a.enabled,false);
  assert.ok(d.sources.at(-1).stopped<2.77);
});

test('Local playback serves just the expected files and rejects invalid audio',async t=>{
  const app=server().listen(0,'127.0.0.1');
  await once(app,'listening');
  t.after(()=>app.close());
  const origin='http://127.0.0.1:'+app.address().port;
  const res=await fetch(origin+'/preview-se.mp3');
  assert.equal(res.status,200);
  assert.equal(res.headers.get('content-type'),'audio/mpeg');
  const audio=Buffer.from(await res.arrayBuffer());
  assert.deepEqual(audio,readFileSync(new URL('../web/preview-se.mp3',import.meta.url)));
  assert.equal((await fetch(origin+'/sound.mjs')).status,200);
  assert.equal((await fetch(origin+'/other.mp3')).status,404);
  assert.equal((await fetch(origin+'/SOUND-CREDITS.md')).status,404);
  const d=device();
  let decoded=0;
  d.ctx.decodeAudioData=async bytes=>{
    assert.equal(bytes.byteLength,audio.length);
    return {duration:++decoded===1?2:105,numberOfChannels:2};
  };
  const get=globalThis.fetch;
  t.mock.method(globalThis,'fetch',url=>get(origin+url));
  const a=createAudition({open:d.open});
  assert.equal(await a.toggle(),false);
  assert.equal(await a.toggle(),true);
  assert.equal(decoded,2);
});
