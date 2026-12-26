import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {skillSample,skillIds} from '../web/skill-samples.mjs';
import {gameCues} from '../web/timeline-range.mjs';
import {shotAudio} from '../web/shot-audio.mjs';
import {readShot,startView,shotRecorder,prepareShot,shotMoment,shotPicture,shotInput,maxReplayBytes} from '../web/shot-record.mjs';
import {kernel,referenceFrame} from '../web/renderer.mjs';

test('portable input follows aim and orbit only while recorded and freezes aim after release',()=>{
  const p=skillSample('thunder-lance'),eye=startView(),target=[134,11,0];
  const recorder=shotRecorder(10,eye,target);
  recorder.push(10.6,eye,target);
  eye.yaw=1.34;target[0]=216;
  recorder.push(10.8,eye,target);
  const rec=recorder.finish({hold:1,branch:'guard',aim:target});
  eye.pitch=-.3;target[0]=232;
  recorder.push(11.5,eye,target);
  const parsed=readShot(p,JSON.stringify(rec));
  assert.deepEqual(rec,parsed);
  const replay=prepareShot(p,parsed);
  assert.equal(shotMoment(replay,.1).view.yaw,.34);
  assert.ok(Math.abs(shotMoment(replay,.7).view.yaw-.84)<1e-6);
  assert.equal(shotMoment(replay,1.5).view.pitch,-.3);
  assert.equal(shotMoment(replay,1.5).aim[0],216);
  assert.equal(shotMoment(replay,1.5).sample.signal,'guard');
  const slow=prepareShot(p,parsed,{yaw:-1,pitch:0,zoom:2},.25);
  assert.deepEqual(shotMoment(slow,6).sample,shotMoment(replay,1.5).sample);
  assert.equal(shotMoment(slow,6).view.zoom,2);
  assert.equal(slow.duration,replay.duration*4);
});

test('reject malformed, oversized, unbounded or unrelated fields before replacing a shot',()=>{
  const p=skillSample('gale-crescent');
  const shot=shotInput({hold:1,branch:'hit'}),key=shot.keys[0];
  for(const change of [{format:'x'},{version:2},{keys:[]},{keys:[key,key]},{keys:[{...key,pitch:2}]},
    {keys:[{...key,at:1}]},{keys:[{...key,zoom:0}]},{aim:[0,null,0]},{aim:[2,3]},{path:'x'},
    {keys:[{...key,extra:1}]},{keys:Array(961).fill(key)},{hold:29},{hold:-1},{cut:'2'}]) {
    assert.throws(()=>readShot(p,JSON.stringify({...shot,...change})));
  }
  for(const bad of ['[','null',' '.repeat(maxReplayBytes+1)]) assert.throws(()=>readShot(p,bad));
  assert.throws(()=>prepareShot(p,shot,undefined,0));
  const recorder=shotRecorder(0,startView(),null);
  for(let i=1;i<3600;i++) recorder.push(i/120,{...startView(),yaw:i/120},null);
  const record=recorder.finish({hold:1,aim:null,branch:'hit'});
  assert.ok(record.keys.length<=960);
  assert.ok(readShot(p,JSON.stringify(record)));
});

test('recorded game sound loops just charge, skips other contacts, follows speed, fades on cut',()=>{
  const p=skillSample('thunder-lance'),cues=gameCues(p);
  const mono=new Float32Array(Math.round(p.duration*48000));
  cues.forEach((c,i)=>mono.fill((i+1)/8,Math.round(c.start*48000),Math.round(c.end*48000)));
  for(const cut of [0,.15,null]) for(const speed of [.5,1]) {
    const shot=prepareShot(p,shotInput({hold:1.61,branch:'guard',cut}),undefined,speed);
    const [a,b]=shotAudio(shot,[mono,mono.map(x=>-x)]);
    assert.equal(a.length,Math.round(shot.duration*48000));
    for(const part of shot.plan.parts) {
      const i=Math.round(48000*part.at/speed);
      assert.equal(a[i],0);
      const j=i+Math.round(.05*48000/speed);
      assert.equal(b[j],-a[j]);
      if(part.signal!=='charge') {
        const ref=cues.findIndex(c=>c.id===part.signal)+1;
        assert.ok(Math.abs(a[j]-ref/8*p.skill.volume)<.0001);
      }
    }
    assert.ok(a[Math.round(1.2*48000/speed)]>0);
    assert.ok(a[Math.round(1.2*48000/speed)]<.126);
    assert.equal(a.at(-1),0);
  }
});

test('the same input survives a seek, a different viewing angle and a return to the first frame',async()=>{
  const sim=await kernel(readFileSync(new URL('../web/tsubunova.wasm',import.meta.url)));
  const w=116,h=68;
  for (const id of skillIds) {
    const p=skillSample(id);
    sim.set(p);
    const shot=prepareShot(p,shotInput({hold:.6,branch:'guard'}));
    const t=shot.plan.parts.at(-1).at+.16;
    function frame(seconds,turn=0) {
      const {cam,time}=shotPicture(p,shot,seconds,w,h,turn);
      return referenceFrame(sim.frame(p.seed,time,cam),cam,h,w,sim,true).slice();
    }
    const a=frame(t);
    assert.notDeepEqual(frame(t,1.4),a);
    assert.notDeepEqual(frame(.1),a);
    assert.deepEqual(frame(t),a);
  }
});
