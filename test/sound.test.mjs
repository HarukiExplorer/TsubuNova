import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {readFileSync} from 'node:fs';
import {server} from '../server.mjs';
import {createAudition} from '../web/sound.mjs';
import {cueSheet,score,gestures} from '../web/score.mjs';
import {unpackBank,recordings} from '../web/foley.mjs';
import {makeLayer,presets} from '../web/presets.mjs';
import {parts,composeParts} from '../web/parts.mjs';
import {parseProject,serializeProject} from '../web/project.mjs';

const layer=(motion,opts={})=>makeLayer(motion,motion,'#4080ff','#1c70a7',{life:1,...opts});
const project=(...layers)=>({layers,duration:12});

test('Every preset, example, part and combination has a bounded, non-destructive sound preview',()=>{
  const examples=['AstralBloom','AzureHelix','Stone','MoonGarden'].map(name=>parseProject(
    readFileSync(new URL('../examples/'+name+'.tsubunova.json',import.meta.url),'utf8')));
  const library=parts.map(({id})=>composeParts([{id}],{name:id}));
  const kinds=new Set();
  for(const p of [...presets,...examples,...library]) {
    const original=serializeProject(p);
    const cues=cueSheet(p);
    assert.ok(cues.length>0,p.name);
    assert.ok(cues.length<=p.layers.length);
    const events=score(p);
    assert.ok(events.length>0&&events.length<=3*cues.length);
    for(const e of events) {
      assert.ok(Object.hasOwn(recordings,e.name));
      assert.ok(e.start<e.end&&e.end<=p.duration&&e.rate>0&&e.gain>0);
    }
    for(const {kind,start,end,gain} of cues) {
      assert.ok(start>=0&&start<end&&end<=p.duration,p.name);
      assert.ok(gain>0&&gain<=1);
      assert.ok(Object.hasOwn(gestures,kind));
      kinds.add(kind);
    }
    assert.equal(serializeProject(p),original);
  }
  assert.ok(kinds.size>=15);
  const attacks=['fireball','burst','nova'].map(motion=>score(project(layer(motion)))[0].name);
  assert.equal(new Set(attacks).size,3);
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
  const sources=[],levels=[];
  const node={connect(){},disconnect(){}};
  const ctx={
    currentTime:2,state:'running',async resume(){},
    createBufferSource(){
      const source={...node,playbackRate:{},start(...args){this.started=args;},stop(t){this.stopped=t;}};
      sources.push(source);return source;
    },
    createGain(){return {...node,gain:{setValueAtTime(){},linearRampToValueAtTime(){},cancelScheduledValues(){},
      setTargetAtTime(value){levels.push(value);}}};}
  };
  return {ctx,sources,levels,open:()=>ctx,read:async()=>async p=>({duration:p.duration})};
}

test('charge gain changes never rewind the clip, extend its range or amplify above unity',async()=>{
  const d=device(),audio=createAudition(d);
  await audio.toggle();
  const frame=gain=>audio.sync(presets[0],0,.2,1,true,0,.5,gain);
  await frame(.3);
  const end=d.sources[0].stopped;
  frame(.65);frame(.65);frame(1.5);frame(NaN);
  assert.deepEqual(d.levels,[.65,1,0]);
  assert.equal(d.sources.length,1);
  assert.equal(d.sources[0].stopped,end);
  audio.stop();
});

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
  await a.toggle();
  await a.sync(p,0,0,2,true);
  const first=d.sources[0];
  assert.deepEqual(first.started,[2,0]);
  assert.equal(first.stopped,8);
  assert.equal(first.playbackRate.value,2);
  assert.ok(!first.loop);
  d.ctx.currentTime=2.5;
  await a.sync(p,0,1,2,true);
  assert.equal(d.sources.length,1);
  await a.sync(p,0,1,2,false);
  assert.ok(first.stopped<2.52);
  first.onended();
  await a.sync(p,0,8,.5,true);
  assert.deepEqual(d.sources.at(-1).started,[2.5,8]);
  await a.sync(p,1,8,.5,true);
  await a.sync(p,1,8,1,true);
  await a.sync(p,1,0,1,true);
  d.ctx.currentTime=2.75;
  await a.sync(p,1,.11,1,true);
  assert.equal(d.sources.length,6);
  d.ctx.state='suspended';
  await a.sync(p,1,.2,1,true);
  assert.ok(d.sources.at(-1).stopped<2.77);
  d.ctx.state='running';
  await a.sync(project(layer('ice',{life:10})),0,12,1,true);
  assert.equal(d.sources.length,6,'never play beyond the last frame');
  await a.sync(p,1,.2,1,true);
  a.mute();
  assert.equal(a.enabled,false);
  assert.ok(d.sources.at(-1).stopped<2.77);
});

test('Review playback stops at OUT, reacts to edits, wraps and returns to the full sound',async()=>{
  const d=device(),a=createAudition(d);
  const p=project(layer('rain',{delay:1}));
  await a.toggle();
  await a.sync(p,0,1,2,true,0,2);
  assert.deepEqual(d.sources[0].started,[2,1]);
  assert.equal(d.sources[0].stopped,2.5);
  await a.sync(p,0,1,2,true,0,1.5);
  assert.equal(d.sources[1].stopped,2.25);
  d.ctx.currentTime=2.25;
  await a.sync(p,0,1,2,true,0,1.5);
  assert.equal(d.sources[2].stopped,2.5);
  await a.sync(p,0,1,2,true);
  assert.equal(d.sources[3].stopped,7.75);
  await a.sync(p,0,1,2,true,0,1);
  assert.equal(d.sources.length,4);
});

test('Local playback serves just the expected files and rejects invalid audio',async t=>{
  const app=server().listen(0,'127.0.0.1');
  await once(app,'listening');
  t.after(()=>app.close());
  const origin='http://127.0.0.1:'+app.address().port;
  const res=await fetch(origin+'/foley.wav');
  assert.equal(res.status,200);
  assert.equal(res.headers.get('content-type'),'audio/wav');
  const audio=Buffer.from(await res.arrayBuffer());
  assert.deepEqual(audio,readFileSync(new URL('../web/foley.wav',import.meta.url)));
  assert.equal((await fetch(origin+'/sound.mjs')).status,200);
  assert.equal((await fetch(origin+'/other.wav')).status,404);
  assert.equal((await fetch(origin+'/SOUND-CREDITS.md')).status,404);
  assert.equal((await fetch(origin+'/audio-worker.mjs')).status,200);
  assert.equal(Object.keys(unpackBank(audio)).length,42);
  assert.throws(()=>unpackBank(audio.subarray(0,audio.length-1)));
  audio[0]=0;
  assert.throws(()=>unpackBank(audio));
});

test('Render latency follows the latest playhead and never unmutes on completion',async()=>{
  const d=device(),wait=Promise.withResolvers(),renders=[];
  const a=createAudition({...d,read:async()=>async(p,yaw)=>{renders.push(yaw);await wait.promise;return {duration:p.duration};}});
  const p=project(layer('bolt'));
  await a.toggle();
  const pending=a.sync(p,1,.25,1,true,.72);
  a.sync(p,1,.73,2,true,.92);
  wait.resolve();
  await pending;
  assert.deepEqual(d.sources[0].started,[2,.73]);
  assert.equal(d.sources[0].playbackRate.value,2);
  assert.deepEqual(renders,[.72]);
  const stale=a.sync(p,1,0,1,true,.92);
  a.stop();
  await stale;
  assert.equal(d.sources.length,1);
  const away=a.sync(p,2,0,1,true);
  a.mute();
  await away;
  assert.equal(d.sources.length,1);
});
