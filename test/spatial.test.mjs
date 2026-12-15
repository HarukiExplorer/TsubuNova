import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {kernel,camera,referenceFrame} from '../web/renderer.mjs';
import {validate} from '../web/project.mjs';
import {rockOBJ} from '../web/mesh.mjs';
import {entries} from '../lib/export.mjs';

import {spatialFixture} from './fixtures.mjs';
const p=spatialFixture();
delete p.look;
const wasm=readFileSync(new URL('../web/tsubunova.wasm',import.meta.url));
const cam=(scene,yaw=0,pitch=.1)=>camera({yaw,pitch,zoom:1,ortho:false},scene,192,192);
test('Rock is a closed, consistently wound manifold shared by all three engine archives',async()=>{
  const obj=rockOBJ(await kernel(wasm),p,1);
  const points=obj.split('\n').filter(x=>x.startsWith('v '));
  const faces=obj.split('\n').filter(x=>x.startsWith('f '));
  assert.equal(points.length,1538);
  assert.equal(faces.length,3072);
  assert.equal(new Set(points).size,points.length);
  const edges=new Set();
  for(const line of faces) {
    const ids=line.slice(2).split(' ').map(Number);
    assert.equal(new Set(ids).size,3);
    for(let j=0;j<3;j++) {
      const a=ids[j],b=ids[(j+1)%3];
      assert.ok(a>0&&a<=points.length);
      const key=a+'/'+b;
      assert.ok(!edges.has(key));
      edges.add(key);
    }
  }
  for(const edge of edges) assert.ok(edges.has(edge.split('/').reverse().join('/')));
  for(const engine of ['unreal','unity','godot']) {
    const zip=entries([p],engine);
    assert.equal(zip.get('Meshes/0-Rock-1.obj').toString(),obj);
    assert.ok([...zip.keys()].some(k=>/TsubuNovaSpatial\.(cs|h)$/.test(k)));
  }
});
test('Orbit sees different surfaces without changing rock geometry; simulation replays exactly after seeking',async()=>{
  const core=await kernel(wasm);
  core.set(p);
  function capture(yaw,time) {
    const view=cam(p,yaw);
    const frame=core.frame(p.seed,time,view);
    const points=[];
    for(let i=0;i<view.rockQuads*40;i+=10) points.push(frame[i]+','+frame[i+1]+','+frame[i+2]);
    assert.equal(view.rockQuads,1536);
    return {points:points.sort(),rgb:referenceFrame(frame,view,192,192,core)};
  }
  const front=capture(0,2.1),back=capture(Math.PI,2.1);
  assert.deepEqual(front.points,back.points);
  assert.notDeepEqual(front.rgb,back.rgb);
  core.frame(p.seed,4.35,cam(p));
  core.frame(p.seed,.1,cam(p));
  assert.deepEqual(capture(0,2.1).rgb,front.rgb);
});
test('Volume parcels separate along all three axes, cool and disappear at the end',async()=>{
  const v=structuredClone(p.layers.find(l=>l.motion==='volume'&&l.shape==='star'));
  v.trigger=-1;
  const scene={...p,layers:[v]};
  const core=await kernel(wasm);
  core.set(scene);
  function stats(t) {
    const frame=core.frame(p.seed,v.delay+t*v.life,cam(scene));
    const coords=[[],[],[]],heat=[];
    for(let i=0;i<frame.length;i+=40) {
      if(frame[i+8]<=0) continue;
      heat.push(frame[i+9]-61);
      coords.forEach((list,j)=>list.push((frame[i+j]+frame[i+20+j])*.5));
    }
    return {extents:coords.map(list=>Math.max(...list)-Math.min(...list)),heat:heat.reduce((a,b)=>a+b,0)/heat.length};
  }
  const early=stats(.17),late=stats(.68);
  assert.ok(early.heat>late.heat);
  assert.ok(late.extents.every((x,i)=>x>early.extents[i]));
  assert.ok(core.frame(p.seed,v.delay+v.life+.01,cam(scene)).every(x=>x===0));
});
test('Spatial budgets reject invalid values before the geometry buffer is touched',()=>{
  const stone=p.layers[1],gas=p.layers[0];
  for(const layer of [{...stone,count:2},{...gas,count:2049},{...gas,trail:.2}])
    assert.throws(()=>validate({...p,layers:[layer]}));
  assert.throws(()=>validate({...p,layers:Array(7).fill(stone)}));
});
