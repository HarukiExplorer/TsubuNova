import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {camera,kernel} from '../web/renderer.mjs';
import {defaultPose,layerSpace,poseLimits} from '../web/pose.mjs';
import {editProject} from '../web/edit-commands.mjs';
import {mergeEdit} from '../web/editing.mjs';
import {parseProject,requestText,serializeProject,validate} from '../web/project.mjs';
import {timeline} from '../web/timing.mjs';
import {portableField} from '../web/volume.mjs';
import {liveStructure} from '../web/live.mjs';
import {library,unityLibrary} from '../lib/export.mjs';
import {beamFixture,placedBeamFixture,spatialFixture,textureFixture} from './fixtures.mjs';

const pose={x:41,y:-26,z:12,rx:-32,ry:70,rz:125,scale:1.4};
function close(actual,expected,eps=.001) {
  assert.equal(actual.length,expected.length);
  for(let i=0;i<expected.length;i++) assert.ok(Math.abs(actual[i]-expected[i])<eps,actual+' ≠ '+expected);
}
const engine=()=>kernel(readFileSync(new URL('../web/tsubunova.wasm',import.meta.url)));

test('Local XYZ mapping rotates around the base and is invertible at the poles',()=>{
  const f=layerSpace({offset:70,pose:{...defaultPose,rz:90,scale:2,x:8}});
  close(f.world([10,0,0]),[8,20,70]);
  close(f.world([0,0,9]),[8,0,88]);
  for(const ry of [-180,-90,33,90,180]) {
    const space=layerSpace({offset:-20,pose:{...pose,ry}});
    const v=[12,22,17];
    close(space.local(space.world(v)),v,1e-8);
  }
});

test('The emitter, curved beam and textured geometry share the game transform',async()=>{
  const core=await engine();
  for(const p of [beamFixture(),textureFixture()]) {
    p.layers=[p.layers[p.layers.length>2?1:0]];
    const sample=()=>{
      const cam=camera({yaw:.45,pitch:.38,zoom:1},p,320,180);
      core.set(p);return core.frame(p.seed,.73,cam).slice();
    };
    const a=sample();
    p.layers[0].pose=pose;
    const b=sample(),l=p.layers[0],space=layerSpace(l);
    assert.equal(a.length,b.length);
    let count=0;
    for(let i=0;i<a.length;i+=40) {
      if(!a[i+8]) continue;
      // Use centers for camera-facing elements, and world corners for surfaces.
      if(l.motion==='beam'&&(a[i+9]>=48&&a[i+9]<52||a[i+9]>=56)) continue;
      const v=[a[i],a[i+1],a[i+2]-l.offset];
      close(b.subarray(i,i+3),space.world(v));
      count++;
    }
    assert.ok(count>20);
    assert.match(library([p]),/LayerPose\{true,/);
    assert.match(unityLibrary([p]),/pose: new LayerPose/);
  }
});

test('Every preview and HD bake retains the route and pose across repeated kernel calls',async()=>{
  const p=placedBeamFixture();
  const cam=camera({yaw:.4,pitch:.22,zoom:1},p,320,180);
  for(const file of ['tsubunova.wasm','tsubunova-hd.wasm']) {
    const core=await kernel(readFileSync(new URL('../web/'+file,import.meta.url)));
    const l=p.layers.find(l=>l.motion==='beam'&&l.travel&&l.pose);
    assert.ok(l);
    const sample=()=>core.frame(p.seed,.73,cam).slice();
    core.set(p);
    const first=sample();
    assert.ok(first.length);
    core.lodCount(0);
    assert.deepEqual(sample(),first);
    // Both attributes must still affect independently sampled geometry.
    for(const key of ['pose','travel']) {
      const saved=l[key];
      delete l[key];core.set(p);
      assert.ok(sample().some((x,i)=>Math.abs(x-first[i])>1));
      l[key]=saved;
    }
    core.set(p);
    assert.deepEqual(sample(),first);
  }
});

test('The smoke field and its velocity move with a rock, including the baked domain',async()=>{
  const core=await engine(),p=spatialFixture();
  function sample() {
    const cam=camera({yaw:0,pitch:0,zoom:1},p,240,180);
    core.set(p);core.frame(p.seed,.75,cam);
    return {gas:cam.gas.slice(),field:portableField(cam,core)};
  }
  const before=sample();
  p.layers[1].pose={...defaultPose,x:40,y:-25,z:20,scale:1.3};
  const moved=sample(),layer=timeline(p.layers)[0],space=layerSpace(layer);
  assert.deepEqual(layer.pose,p.layers[1].pose);
  assert.ok(before.gas.length>12);
  assert.equal(moved.gas.length,before.gas.length);
  for(let i=0;i<before.gas.length;i+=12) {
    const a=before.gas.subarray(i,i+12),b=moved.gas.subarray(i,i+12);
    close(b.subarray(0,3),space.world([a[0],a[1],a[2]-layer.offset]));
    close([b[3]],[a[3]*1.3]);
    close(b.subarray(8,11),space.vector(a.subarray(8,11)));
  }
  assert.ok(moved.field.bytes.some(v=>v));
  assert.notDeepEqual(moved.field.uniforms,before.field.uniforms);
});

test('Pose edits respect locked followers, immutable AI fields, cache identity and strict bounds',()=>{
  const p=spatialFixture();
  const q=editProject(p,{changes:[{index:1,pose}]});
  assert.notDeepEqual(liveStructure(p),liveStructure(q));
  assert.deepEqual(parseProject(serializeProject(q)),q);
  const candidate=JSON.parse(requestText('Edit',q)).currentProject;
  assert.ok(!candidate.layers[1].pose);
  assert.deepEqual(mergeEdit(q,candidate,[1]).layers[1].pose,pose);
  p.layers[0].locked=true;
  assert.throws(()=>editProject(p,{changes:[{index:1,pose}]}));
  for(const [k,[min,max]] of Object.entries(poseLimits)) {
    for(const v of [Infinity,NaN,min-.1,max+.1,'0']) {
      const bad=beamFixture();bad.layers[0].pose={...pose,[k]:v};
      assert.throws(()=>validate(bad));
    }
  }
  assert.equal(p.layers[1].pose,undefined);
});
