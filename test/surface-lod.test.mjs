import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {kernel,camera} from '../web/renderer.mjs';
import {parseProject,quadCount,validate,requestText} from '../web/project.mjs';
import {detailLevels} from '../web/detail.mjs';
import {listParts,composeParts} from '../web/parts.mjs';
import {editProject} from '../web/edit-commands.mjs';
import {mergeEdit} from '../web/editing.mjs';
import {textureFixture} from './fixtures.mjs';

const core=await kernel(readFileSync(new URL('../web/tsubunova.wasm',import.meta.url)));
const bloom=parseProject(readFileSync(new URL('../examples/AstralBloom.tsubunova.json',import.meta.url),'utf8'));
const snapshot=(p,distance)=>{
  core.set(p);
  const cam=camera({yaw:.42,pitch:.3,zoom:1},p,256,144);
  cam.distance=distance;
  return core.frame(p.seed,p.duration*.42,cam).slice();
};
test('curved surfaces retain the same shape profile with bounded detail and stable layer offsets',()=>{
  const p=structuredClone(bloom);
  p.layers=p.layers.slice(0,1);
  for(const [grid,count] of [['full',2304],['medium',1728],['low',1024],['compact',576]]) {
    p.layers[0].tessellation=grid;
    const data=snapshot(validate(p),0);
    assert.equal(data.length,40*count);
    assert.equal(quadCount(p.layers[0]),count);
    assert.ok(data.every(Number.isFinite));
    assert.ok(data.some((x,i)=>i%40===8&&x>0));
    assert.ok(data.some((x,i)=>i%40===2&&x!==0));
  }
  p.layers[0].tessellation='auto';p.lod={start:2,end:10};
  const near=snapshot(p,0),mid=snapshot(p,6),far=snapshot(p,10);
  assert.equal(near.length,far.length);
  assert.notDeepEqual(near,mid);assert.notDeepEqual(mid,far);
  assert.equal(far.filter((v,i)=>i%40===8&&v>0).length,576);
  assert.deepEqual(snapshot(p,2),near);
  p.layers[0].tessellation='compact';
  assert.deepEqual(snapshot(p,0),far.slice(0,576*40));
  p.layers[0].tessellation='full';
  assert.deepEqual(snapshot(p,0),near);
});

test('local detail survives AI edits, respects locks, and does not leak into image grids or planes',()=>{
  const p=structuredClone(bloom);
  p.layers[0].tessellation='low';
  const model=structuredClone(p);delete model.layers[0].tessellation;
  assert.equal(mergeEdit(p,model).layers[0].tessellation,'low');
  assert.ok(!requestText('edit',p).includes('tessellation'));
  assert.equal(editProject(p,{changes:[{index:0,surface:'plane'}]}).layers[0].tessellation,undefined);
  assert.equal(editProject(p,{changes:[{index:0,motion:'burst'}]}).layers[0].tessellation,undefined);
  p.layers[0].locked=true;
  assert.deepEqual(detailLevels(p).at(-1).project.layers[0],p.layers[0]);
  const tex=textureFixture();
  tex.layers.find(l=>l.texture).tessellation='low';
  assert.throws(()=>validate(tex));
  p.layers[0].tessellation='invalid';
  assert.throws(()=>validate(p));
});

test('all bundled Low recipes meet the quad target and match the raw Wasm vertex count',()=>{
  for(const {id,name} of listParts().filter(p=>p.recipe)) {
    const {project,stats}=detailLevels(composeParts([{id}],{name})).at(-1);
    assert.ok(stats.quads<=5200,name);
    core.set(project);
    const n=core.native.frame(project.seed,project.duration*.4,1,0,0,0,0,1,0,0);
    assert.equal(n,4*stats.quads,name);
  }
  const rows=detailLevels(bloom);
  assert.deepEqual(rows[0].project,bloom);
  assert.ok(rows.at(-1).stats.quads<=5200);
  const low=rows.at(-1).project.layers;
  assert.equal(low[0].tessellation,'medium');
  assert.equal(low[1].tessellation,'medium');
  assert.equal(low[2].tessellation,'compact');
});
