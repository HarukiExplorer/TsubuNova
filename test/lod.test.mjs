import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {kernel,camera} from '../web/renderer.mjs';
import {validate,lodFraction} from '../web/project.mjs';
import {mergeEdit} from '../web/editing.mjs';
import {skillSample} from '../web/skill-samples.mjs';
import {makeLayer} from '../web/presets.mjs';
import {library,unityLibrary} from '../lib/export.mjs';
import {forceFixture} from './fixtures.mjs';

const core=await kernel(readFileSync(new URL('../web/tsubunova.wasm',import.meta.url)));
const lod={start:8,end:28};

test('game placement is local to one sample and moves a compact preview with its full mesh',()=>{
  const p=skillSample('thunder-lance');
  core.set(p);
  const target=[280,65,-78],center=[130,6,17],t=p.skill.seconds+.178;
  const frame=(placement,instanced)=>{
    const cam=camera({yaw:.23,pitch:.31,zoom:1,ortho:false},p,720,420);
    cam.placement=placement;
    return core.frame(p.seed,t,cam,instanced).slice();
  };
  const before=frame();
  for(const compact of [false,true]) {
    const use=()=>compact;
    const opts={target,intensity:.5,radius:1.25};
    const a=frame(opts,use),b=frame({...opts,center},use);
    assert.ok(a.length);
    assert.equal(a.length,b.length);
    let checked=0;
    for(let j=0;j<a.length;j+=10) if(a[j+8]>0) {
      for(let k=0;k<3;k++) assert.ok(Math.abs(a[j+k]-b[j+k]-center[k])<.0001);
      checked++;
    }
    assert.ok(checked>10);
  }
  const half=frame({intensity:.5});
  assert.ok(half.some((v,i)=>i%10===8&&v>0));
  for(let i=8;i<before.length;i+=10) assert.equal(half[i],before[i]*.5);
  for(const opts of [{target:[0,0]},{center:[1,2,NaN]},{radius:0},{intensity:Infinity}])
    assert.throws(()=>frame(opts));
  assert.deepEqual(frame(),before);
});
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

test('Gather centres keep the same world positions through an orbit and stop after one charge',()=>{
  const p=scene(layer('gather',{radius:90,height:80,turns:-1.35,spread:.98,life:2}));
  core.set(p);
  const sample=(yaw,pitch,t=1)=>core.frame(p.seed,t,camera({yaw,pitch,zoom:1},p,214,158)).slice();
  const first=sample(0,0),centre=(frame,i,axis)=>(frame[i+axis]+frame[i+20+axis])/2;
  const points=[[],[],[]];
  for(const [yaw,pitch] of [[Math.PI,.01],[Math.PI/2,.22],[0,1.49],[-1.1,-1.12]]) {
    const frame=sample(yaw,pitch);
    for(let i=0;i<first.length;i+=40) if(first[i+8]>0) {
      for(const axis of [0,1,2]) {
        const v=centre(first,i,axis);
        assert.ok(Math.abs(v-centre(frame,i,axis))<.00002);
        points[axis].push(v);
      }
    }
  }
  for(const axis of points) assert.ok(Math.max(...axis)-Math.min(...axis)>50);
  assert.deepEqual(sample(0,0),first);
  assert.ok(sample(.4,.4,2).every(n=>n===0));
});

test('distance fades complete trails while keeping the same surviving IDs and geometry',()=>{
  for(const path of ['vortex','orbit','burst','fountain','rain','drift','infall','gather','nova','arc','surge']) {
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
