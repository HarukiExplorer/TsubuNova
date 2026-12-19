import test from 'node:test';
import assert from 'node:assert/strict';
import {listParts,composeParts} from '../web/parts.mjs';
import {samplePlan} from '../lib/sample-plan.mjs';
import {capture,multiview,inspectSweep,tune} from '../lib/quality.mjs';
import {timeline} from '../web/timing.mjs';
import {presets} from '../web/presets.mjs';

test('six times cover every in-range event in the bundled recipes including the late Fault Line pulse',async()=>{
  let pulse;
  for(const {id,name} of listParts().filter(x=>x.recipe)) {
    const p=composeParts([{id}],{name});
    const {times,coverage}=samplePlan(p);
    assert.equal(new Set(times).size,6);
    assert.ok(times.every((t,i)=>t>0&&t<p.duration&&(!i||t>times[i-1])));
    assert.deepEqual(coverage.missed,[],name);
    if(name==='Fault Line') pulse=p;
  }
  const flash=timeline(pulse.layers).find(l=>l.name.includes('Relay Flash')&&l.name.includes('Pulse'));
  const {meta}=await inspectSweep(pulse,{width:128});
  const frames=meta.frames.filter(f=>f.time>flash.delay&&f.time<flash.delay+flash.life);
  assert.ok(frames.length>=6&&frames.every(f=>f.energy>0));
  assert.equal(meta.coverage.sampled,meta.coverage.eligible);
  // Isolate the actual pulse. Other layers alone must not satisfy this check.
  const off=structuredClone(pulse);
  off.layers[pulse.layers.findIndex(l=>l.name===flash.name)].enabled=false;
  const shots=multiview(pulse,{time:frames[0].time});
  const lit=await capture(pulse,shots,256),dark=await capture(off,shots,256);
  lit.forEach((f,i)=>{
    assert.ok(f.rgb.some((value,j)=>Math.abs(value-dark[i].rgb[j])>=3),shots[i].direction);
  });
});

test('report skipped cues instead of silently implying full coverage',()=>{
  const p=structuredClone(presets[0]);
  p.duration=8;
  p.layers=Array.from({length:10},(_,i)=>({...p.layers[0],motion:'burst',enabled:i!==7,
    life:.1,delay:i,name:'Burst '+i,trigger:-1}));
  const plan=samplePlan(p);
  assert.equal(plan.coverage.eligible,7);
  assert.equal(plan.coverage.sampled,6);
  const [entry]=plan.coverage.missed;
  assert.ok(entry.index<7&&entry.time>entry.index&&entry.time<entry.index+.1);
  assert.deepEqual(samplePlan(p),plan);
});

test('selective tuning keeps unrelated flashes, linked and locked emitters unchanged',()=>{
  const p=structuredClone(presets[0]);
  p.loop=true;p.duration=2;
  p.layers=Array.from({length:5},(_,i)=>({...p.layers[0],name:'Emitter '+i,enabled:true,
    gravity:0,trail:0,motion:'orbit',shape:'spark',delay:0,life:.94,count:20,glow:1}));
  p.layers[1].locked=true;
  p.layers[3].trigger=2;p.layers[3].event='end';
  const report={warnings:[{code:'white',layers:[0,1]},{code:'crop'},{code:'loop'}]};
  const fix=options=>tune(p,report,undefined,undefined,options);
  assert.deepEqual(fix([]),p);
  const next=fix(['highlights','loop']);
  assert.equal(next.span,p.span);
  assert.equal(next.layers[0].glow,.77);
  assert.equal(next.layers[0].life,1);
  assert.deepEqual(next.layers.slice(1,4),p.layers.slice(1,4));
  assert.equal(next.layers[4].glow,1);
  assert.equal(tune(p,report).layers[0].life,.94);
  assert.throws(()=>fix(['other']));
  assert.throws(()=>fix(['loop','loop']));
  assert.throws(()=>tune(p,report,undefined,'mobile',['tail']));
});
