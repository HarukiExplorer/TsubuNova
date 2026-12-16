import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {kernel,camera} from '../web/renderer.mjs';
import {validate,lodFraction} from '../web/project.mjs';
import {mergeEdit} from '../web/editing.mjs';
import {makeLayer} from '../web/presets.mjs';
import {library,unityLibrary} from '../lib/export.mjs';
import {forceFixture} from './fixtures.mjs';

const core=await kernel(readFileSync(new URL('../web/tsubunova.wasm',import.meta.url)));
const lod={start:8,end:28};
const layer=(motion,props={})=>makeLayer(motion,motion,'#ffa345','#bd3456',{
  size:7,life:3,offset:50,count:80,turns:1,...props
});
const scene=(...layers)=>validate({...forceFixture(),lod,layers});
function snapshot(p,distance,t=1.1) {
  const cam=camera({yaw:.23,pitch:.48,zoom:1},p,224,144);
  cam.distance=distance;core.set(p);
  return core.frame(p.seed,t,cam).slice();
}

test('optional meter ranges validate, export and persist through whole-project AI edits',()=>{
  const p=scene(layer('rain'));
  assert.equal(lodFraction(lod,0),0);
  assert.equal(lodFraction(lod,18),.5);
  assert.equal(lodFraction(lod,200),1);
  assert.equal(lodFraction(undefined,200),0);
  for(const invalid of [{},{start:-1,end:20},{start:8,end:8.01},{start:7,end:0},
    {start:0,end:1001},{start:2,end:NaN},{...lod,units:'m'}])
    assert.throws(()=>validate({...p,lod:invalid}));
  const next=structuredClone(p);delete next.lod;next.layers[0].glow=2;
  assert.deepEqual(mergeEdit(p,next).lod,lod);
  assert.deepEqual(snapshot(next,0),snapshot(next,100));
  assert.match(library([p]),/8\.0f, 28\.0f/);
  assert.match(unityLibrary([p]),/8\.0f, 28\.0f/);
});

test('distance fades complete trails while keeping the same surviving IDs and geometry',()=>{
  for(const path of ['vortex','orbit','burst','fountain','rain','drift','infall','nova','arc','surge']) {
    const p=scene(layer(path,{trail:.15}));
    const near=snapshot(p,0),mid=snapshot(p,18),far=snapshot(p,28);
    assert.equal(core.lodCount(8),80);
    assert.equal(core.lodCount(28),20);
    assert.ok(core.lodCount(18)>20&&core.lodCount(18)<80);
    assert.deepEqual(snapshot(p,8),near);
    assert.deepEqual(snapshot(p,100),far);
    assert.deepEqual(far.slice(0,20*320),near.slice(0,20*320));
    assert.ok(far.slice(20*320).every(v=>v===0));
    let fading=false;
    for(let i=8;i<near.length;i+=10) {
      assert.ok(mid[i]<=near[i]+.00001&&mid[i]>=far[i]-.00001);
      if(mid[i]>0&&mid[i]<near[i]-.00001) fading=true;
    }
    assert.ok(fading,path);
  }
});

test('protected accents and meshes keep full detail, and returning to near restores the force simulation',()=>{
  const p=scene(layer('burst',{count:10}),layer('rain',{count:12}),
    layer('rock',{count:1}),layer('bolt',{trail:.2}),layer('ice',{shape:'shard'}));
  assert.deepEqual(snapshot(p,0),snapshot(p,48));
  const q={...forceFixture(),lod};
  const near=snapshot(q,0);
  assert.notDeepEqual(near,snapshot(q,28));
  assert.deepEqual(near,snapshot(q,0));
  assert.deepEqual(near,snapshot({...q,lod:null},28));
});
