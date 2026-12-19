import test from 'node:test';
import assert from 'node:assert/strict';
import {setBoundary,changeMarker,previewRange,zoomOrigin} from '../web/timeline-range.mjs';
import {advanceClock} from '../web/playback.mjs';
import {presets} from '../web/presets.mjs';
import {mergeEdit} from '../web/editing.mjs';
import {requestText,validate,serializeProject,parseProject} from '../web/project.mjs';
import {clipOverview} from '../web/clip.mjs';

test('In/out playback preserves overshoot, respects camera moves and leaves authored looping alone',()=>{
  const project={duration:3,loop:false};
  const range=setBoundary(setBoundary(null,'start',1,3),'end',1.2,3);
  const c={time:1.18,playing:true,range};
  advanceClock(c,project,.46);
  assert.ok(Math.abs(c.time-1.04)<1e-8);
  advanceClock(c,project,.35,2);
  assert.ok(Math.abs(c.time-1.39)<1e-8);
  advanceClock(c,project,.62,2);
  assert.equal(c.time,2);assert.equal(c.playing,false);
  assert.equal(project.loop,false);
  assert.equal(previewRange(c,{duration:1.1}),undefined);
  assert.equal(setBoundary(range,'start',1.17,3),undefined);
  assert.equal(setBoundary(range,'start',NaN,3),undefined);
  assert.equal(setBoundary(range,'end',3.1,3),undefined);
});

test('Named markers survive local editing and save/load, stay out of provider requests and have a fixed limit',()=>{
  const base=presets[0];
  const one=changeMarker(base,-1,{time:2,name:'Release'});
  const two=changeMarker(one,-1,{time:.12,name:'Impact'});
  assert.deepEqual(two.markers.map(m=>m.name),['Impact','Release']);
  assert.deepEqual(parseProject(serializeProject(validate(two))).markers,two.markers);
  assert.deepEqual(mergeEdit(two,base).markers,two.markers);
  assert.equal(JSON.parse(requestText('a',two)).currentProject.markers,undefined);
  assert.deepEqual(changeMarker(changeMarker(two,0),0),base);
  const full={...one,markers:Array(32).fill(one.markers[0])};
  assert.equal(changeMarker(full,-1,{time:1,name:'next'}),null);
  assert.throws(()=>validate({...one,markers:[...full.markers,...one.markers]}));
  for(const m of [{time:99,name:'late'},{time:.2,name:''},{time:0,name:'bad\nkey'}])
    assert.throws(()=>validate({...one,markers:[m]}));
});

test('Zoom anchors the cursor and a stereo overview preserves attacks on either side',()=>{
  assert.equal(zoomOrigin(500,0,500,2000,.4),600);
  assert.equal(zoomOrigin(500,1000,2000,500,.4),0);
  assert.equal(zoomOrigin(500,0,2000,4000,.9),250);
  const l=new Float32Array(48000),r=l.slice();
  l[12000]=.5;r[24000]=1;
  const {peaks}=clipOverview([l,r],2400);
  assert.equal(peaks.length,2400);
  assert.equal(peaks[600],.5);assert.equal(peaks[1200],1);
  assert.equal(clipOverview([l,r]).peaks.length,640);
});
