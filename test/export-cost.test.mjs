import test from 'node:test';
import assert from 'node:assert/strict';
import {exportCosts,bakeLimit} from '../web/export-cost.mjs';
import {detailLevels} from '../web/detail.mjs';
import {planExport,exportPackage} from '../lib/export.mjs';
import {createExportMemo} from '../lib/export-memo.mjs';
import {spatialFixture} from './fixtures.mjs';
import {presets} from '../web/presets.mjs';

test('Report largest single-clip loads separately from the uncompressed bake workload',()=>{
  const p=spatialFixture();p.look.quality='high';
  const one=exportCosts([p]);
  assert.equal(one.meshes,1);
  assert.equal(one.volumeFrames,91);
  assert.equal(one.rawVolumeBytes,91*64**3*4);
  assert.equal(one.compressedLimit,bakeLimit);
  const many=detailLevels(p).map(row=>row.project);
  const plan=exportCosts(many);
  assert.equal(plan.peakQuads,Math.max(...plan.clips.map(c=>c.quads)));
  assert.equal(plan.volumeFrames,plan.clips.reduce((n,c)=>n+c.frames,0));
  assert.equal(plan.rawVolumeBytes,plan.clips.reduce((n,c)=>n+c.cacheBytes,0));
  assert.ok(plan.rawVolumeBytes>one.rawVolumeBytes);
  assert.equal(exportCosts([presets[0]]).volumeFrames,0);
  assert.throws(()=>exportCosts([]));
  assert.throws(()=>exportCosts([{...p,layers:p.layers.map(l=>({...l,enabled:false}))}]));
});

test('Planning shares clip order, engine and level validation with the exporter and does no baking',()=>{
  const p=spatialFixture(),memo=createExportMemo();
  p.duration=.5;p.look.quality='low';
  const opts={pipeline:'urp'};
  const estimate=planExport([p],'unity',opts,{},{memo});
  assert.equal(estimate.clips[0].cachedVolume,false);
  assert.equal(memo.stats().misses,0);
  const {manifest}=exportPackage([p,presets[1]],'unity',opts,{},{memo});
  const before=memo.stats();
  const again=planExport([presets[1],p],'unity',opts,{previous:manifest,changesOnly:true},{memo});
  assert.equal(again.changesOnly,true);
  assert.deepEqual(again.clips.map(c=>c.effectId),manifest.effects.map(e=>e.effectId));
  assert.equal(again.clips[0].cachedVolume,true);
  assert.equal(again.clips[0].cachedMeshes,1);
  // The Pixi runtime draws the same geometry without writing any OBJ or FLX2 assets.
  const live=planExport([p],'pixi3d',undefined,undefined,{memo});
  assert.equal(live.peakParticles,estimate.peakParticles);
  assert.equal(live.peakQuads,estimate.peakQuads);
  assert.ok(live.compatibility.volume);
  for(const key of ['rawVolumeBytes','volumeFrames','meshes','compressedLimit']) assert.equal(live[key],0);
  for(const key of ['frames','cacheBytes','meshes','cachedMeshes']) assert.equal(live.clips[0][key],0);
  assert.equal(live.clips[0].cachedVolume,false);
  assert.deepEqual(memo.stats(),before);
  assert.throws(()=>planExport([p],'godot',undefined,{previous:manifest}));
  assert.throws(()=>planExport([p,p],'unity',opts,{allLevels:true}));
  assert.throws(()=>planExport([p],'other'));
});
