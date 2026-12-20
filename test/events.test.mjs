import test from 'node:test';
import assert from 'node:assert/strict';
import {buildShot} from '../web/action.mjs';
import {gameCues,setBoundary,previewRange} from '../web/timeline-range.mjs';
import {advanceClock} from '../web/playback.mjs';
import {projectFeatures} from '../web/capabilities.mjs';
import {editProject} from '../web/edit-commands.mjs';
import {parseProject,serializeProject,validate,requestText} from '../web/project.mjs';
import {library,unityLibrary} from '../lib/export.mjs';

const markers=[
  {name:'チャージ <label>',time:.1,cue:{id:'charge_01',end:.45,loop:true}},
  {name:'飛翔',time:.5,cue:{id:'fire-next',end:1.25,loop:false}},
  {name:'annotation only',time:1.26}
];
const project=()=>editProject(buildShot().project,{settings:{markers:structuredClone(markers)}});

test('Marker labels remain free text while event IDs stay unique, bounded and portable',()=>{
  const p=project();
  assert.deepEqual(parseProject(serializeProject(p)),p);
  assert.deepEqual(gameCues(p),[{id:'charge_01',start:.1,end:.45,loop:true},{id:'fire-next',start:.5,end:1.25,loop:false}]);
  assert.ok(projectFeatures(p).some(f=>f.key==='events'));
  for(const id of ['fire-next','Charge','攻撃','x'.repeat(49),'end");','',null]) {
    const q=project();q.markers[0].cue.id=id;
    assert.throws(()=>validate(q));
  }
  for(const end of [NaN,Infinity,.13,.1,0,p.duration+.05]) {
    const q=project();q.markers[0].cue.end=end;
    assert.throws(()=>validate(q));
  }
  p.markers[0].cue.end=.15;validate(p);
  assert.equal(gameCues({markers:[{name:'Fire',time:0}]}).length,0);
  assert.ok(!requestText('More sparks',p).includes('charge_01'));
});

test('An event audition expires when the cue changes, manual IN or OUT detaches it',()=>{
  const p=project(),range={start:.5,end:1.25,once:true,cueId:'fire-next'};
  assert.equal(previewRange({range},p),range);
  const manual=setBoundary(range,'start',.75,p.duration);
  assert.deepEqual(manual,{start:.75,end:1.25});
  for(const patch of [{id:'fire'},{loop:true},{end:1.26}]) {
    const q=structuredClone(p);
    Object.assign(q.markers[1].cue,patch);
    assert.equal(previewRange({range},q),undefined);
  }
  delete p.markers[1].cue;
  assert.equal(previewRange({range},p),undefined);
  assert.equal(previewRange({range:manual},p),manual);
});

test('Generated libraries encode IDs as numeric constants and never compile marker text',()=>{
  for(const code of [library([project()]),unityLibrary([project()])]) {
    assert.match(code,/GameCue/);
    assert.doesNotMatch(code,/charge_01|fire-next|annotation only|チャージ|<label>/);
  }
});

test('An event can hold a range, stop exactly at its end, then release manual controls',()=>{
  const p=project(),clock={playing:true,time:.1,range:{start:.1,end:.45,once:false}};
  advanceClock(clock,p,3.7);
  assert.ok(Math.abs(clock.time-.3)<.00001);
  clock.range={start:.5,end:1.25,once:true};
  advanceClock(clock,p,1.3);
  assert.equal(clock.time,1.25);assert.equal(clock.playing,false);
  assert.deepEqual(setBoundary(clock.range,'start',.65,p.duration),{start:.65,end:1.25});
});
