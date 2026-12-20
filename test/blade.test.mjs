import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {kernel,camera} from '../web/renderer.mjs';
import {runtime,motionId} from '../web/runtime-schema.mjs';
import {composeParts} from '../web/parts.mjs';
import {editProject} from '../web/edit-commands.mjs';
import {quadCount,validate} from '../web/project.mjs';

const engine=()=>kernel(readFileSync(new URL('../web/tsubunova.wasm',import.meta.url)));
function sample(core,p,at,yaw=0,pitch=0) {
  core.set(p);
  return core.frame(p.seed,at,camera({yaw,pitch,zoom:1},p,400,300)).slice();
}
const xyz=(v,i)=>v.slice(i,i+3);
test('A blade sweeps a connected world-space sheet from the grip to the tip',async()=>{
  const core=await engine(),p=composeParts([{id:'silver-fang'}]);
  const a=sample(core,p,.7),b=sample(core,p,.7,1.2,1.4);
  const stride=3*40;
  assert.equal(a.length,runtime.BladeSteps*stride);
  assert.equal(a.length,40*quadCount(p.layers[0]));
  assert.equal(motionId.beam,20);
  assert.ok(a.every(Number.isFinite)&&b.every(Number.isFinite));
  for(let i=0;i<a.length;i+=stride) {
    assert.ok(a[i+8]>0);
    assert.notDeepEqual(xyz(a,i),xyz(a,i+10));
    assert.deepEqual(a.slice(i,i+40),b.slice(i,i+40));
    if(i+stride<a.length) {
      assert.deepEqual(xyz(a,i+20),xyz(a,i+stride+10));
      assert.deepEqual(xyz(a,i+30),xyz(a,i+stride));
    }
  }
  assert.notDeepEqual(xyz(a,40),xyz(b,40));
  assert.deepEqual(sample(core,p,.7),a);
  assert.ok(sample(core,p,p.duration+.01).every(v=>v===0));
});

test('A reversed swipe, a shorter tail and an instant restart all sample deterministically',async()=>{
  const core=await engine(),p=composeParts([{id:'silver-fang'}]);
  const l=p.layers[0],a=sample(core,p,.65);
  l.turns*=-1;
  const b=sample(core,p,.65);
  assert.ok(Math.abs(a[10]+b[10])<.001);
  l.trail=0;
  const auto=sample(core,p,.65);
  l.trail=l.life*.25;
  assert.deepEqual(auto,sample(core,p,.65));
  assert.notDeepEqual(xyz(auto,auto.length-110),xyz(b,b.length-110));
  assert.ok(sample(core,p,0).filter((_,i)=>i%10===8).every(v=>v===0));
  l.enabled=false;assert.equal(sample(core,p,.6).length,0);
});

test('Changing motion sets safe defaults and only a single ribbon may occupy a layer',()=>{
  const p=composeParts([{id:'fuse-sparks'}]);
  const q=editProject(p,{changes:[{index:0,motion:'blade'}]});
  assert.equal(q.layers[0].count,1);
  assert.ok(q.layers[0].trail>0);
  q.layers[0].count=2;assert.throws(()=>validate(q));
  const a=composeParts([{id:'jade-sickle'}]).layers[0];
  const b=composeParts([{id:'jade-sickle',speed:2}]).layers[0];
  assert.equal(a.trail,b.trail*2);
});
