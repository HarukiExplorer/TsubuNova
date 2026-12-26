import test from 'node:test';
import assert from 'node:assert/strict';
import {skillIds,skillSample} from '../web/skill-samples.mjs';
import {planSounds,eventText,withTake} from '../web/sound-events.mjs';
import {auditionPath} from '../web/sound-audition.mjs';
import {soundFavorite} from '../web/sound-favorites.mjs';
import {soundExamples} from '../web/sfx-panel.mjs';
import {cueSheet} from '../web/score.mjs';
import {waveFile} from '../web/mix.mjs';
import {validate} from '../web/project.mjs';
import {gameCues} from '../web/timeline-range.mjs';

test('every starter skill can audition four distinct layers on each contact route',()=>{
  for(const id of skillIds) for(const branch of ['hit','guard','ground']) {
    const project=skillSample(id),saved=structuredClone(project);
    const events=planSounds(project,branch);
    assert.deepEqual(events.map(v=>v.signal),['charge','release',branch,'tail'],id+' '+branch);
    assert.equal(new Set(events.map(e=>e.index)).size,4);
    assert.deepEqual(project,saved);
    const prompts=new Set();
    for(const event of events) {
      const {signal,index,kind,seconds}=event;
      const prompt=eventText(signal,kind,soundExamples);
      assert.ok(prompt.length<=450&&prompt.length>10&&!prompt.includes('undefined'));
      prompts.add(prompt);
      assert.ok(seconds>=.5&&seconds<=6);
      withTake(project.layers[index],'a'.repeat(64),event);
      const sample=cueSheet(project,index)[0];
      const route=project.skill.routes[signal==='tail'?branch:signal];
      const bound=gameCues(project).find(c=>c.id===route);
      assert.ok(sample.start>=bound.start-1e-6&&sample.start<bound.end&&sample.end<=bound.end+1e-6,id+' '+signal);
      assert.equal(sample.kind,'sample');
      assert.equal(sample.loop,signal==='charge');
    }
    assert.equal(prompts.size,4);
    validate(project);
    assert.ok(!planSounds(project,branch).some(e=>events.some(v=>v.index===e.index)));
  }
});

test('event planning skips locked, disabled and already linked layers, and aliased routes',()=>{
  const p=skillSample('thunder-lance');
  assert.deepEqual(planSounds({...p,skill:undefined}),[]);
  assert.deepEqual(planSounds(p,'unknown'),[]);
  p.skill.routes.hit=p.skill.routes.release;
  assert.ok(!planSounds(p).some(e=>e.signal==='hit'));
  for(const [i,l] of p.layers.entries()) {
    if(i%3===0) l.locked=true;
    else if(i%3===1) l.enabled=false;
    else withTake(l,'b'.repeat(64));
  }
  assert.deepEqual(planSounds(p),[]);
  assert.throws(()=>withTake(p.layers[0],'a'.repeat(64)));
});

test('only recording bytes and reproducible sound settings can be saved locally',()=>{
  const x=new Float32Array(24000);
  const bytes=new Uint8Array(waveFile({layout:'stereo',channels:[x,x]}));
  const data={provider:'stable',model:'small-sfx',seed:42,prompt:'A short snap',seconds:.5,bytes};
  assert.deepEqual(soundFavorite({...data,apiKey:'private',path:'private',layer:'private',influence:.5}),data);
  const cloud=soundFavorite({...data,provider:'elevenlabs',influence:.5});
  assert.ok(!('seed' in cloud)&&!('model' in cloud));
  for(const patch of [{provider:'other'},{model:'toString'},{prompt:' '},{seed:2**31},{seconds:31},
    {bytes:new Uint8Array(64)},{bytes:'file'},{prompt:'x'.repeat(451)}])
    assert.throws(()=>soundFavorite({...data,...patch}));
});

test('a single take auditions its actual contact or cancellation and a kit follows the chosen branch',()=>{
  const p=skillSample('thunder-lance'),view={yaw:0,pitch:.35,zoom:1};
  const start=gameCues(p);
  for(const route of ['guard','ground','cancel']) {
    const event=start.find(c=>c.id===route);
    const {index}=cueSheet(p).find(c=>c.start>=event.start-1e-6);
    const {shot}=auditionPath(p,index,undefined,view);
    assert.equal(shot.plan.parts.at(-1).signal,route);
  }
  assert.equal(auditionPath(p,0,'guard',view).shot.plan.duration,2.48);
  delete p.skill;
  assert.equal(auditionPath(p,0,undefined,view).shot,undefined);
});
