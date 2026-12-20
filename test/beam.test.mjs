import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runtime,shapeId} from '../web/runtime-schema.mjs';
import {kernel,camera} from '../web/renderer.mjs';
import {validate,quadCount,parseProject,serializeProject} from '../web/project.mjs';
import {beamRoute,positionAt,smoothKeys} from '../web/timing.mjs';
import {editProject} from '../web/edit-commands.mjs';
import {composeParts,listParts} from '../web/parts.mjs';
import {suggestVoice} from '../web/score.mjs';
import {beamFixture} from './fixtures.mjs';

const project=overrides=>{
  const p=beamFixture();
  p.layers=[{...p.layers[0],...overrides}];
  return validate(p);
};
const engine=()=>kernel(readFileSync(new URL('../web/tsubunova.wasm',import.meta.url)));
const frame=(core,p,time,yaw=0,pitch=0)=>{
  const view=camera({yaw,pitch,zoom:1,ortho:false},p,300,220);
  core.set(p);
  return core.frame(p.seed,time,view).slice();
};
const stride=(1+runtime.BeamSides)*40;
const midpoint=(vertices,i,j)=>[0,1,2].map(k=>(vertices[i+k]+vertices[j+k])*.5);
const start=v=>midpoint(v,0,10);
const tip=v=>midpoint(v,(runtime.BeamSections-1)*stride+20,(runtime.BeamSections-1)*stride+30);
function close(actual,expected) {
  assert.equal(actual.length,expected.length);
  for(const [i,value] of actual.entries()) assert.ok(Math.abs(value-expected[i])<.0001,
    'Coordinate '+i+' in '+actual+' should match '+expected);
}
const route={x:-51,y:-7,z:4,toX:93,toY:67,toZ:12,lift:29};

test('One beam joins authored endpoints and stays in place while the camera orbits',async()=>{
  const core=await engine(),p=project({travel:route,offset:20});
  const front=frame(core,p,.75),top=frame(core,p,.75,1.42,Math.PI/2);
  assert.equal(quadCount(p.layers[0]),runtime.BeamQuads);
  assert.equal(front.length,40*runtime.BeamQuads);
  for(const vertices of [front,top]) {
    close(start(vertices),[-51,-7,24]);
    close(tip(vertices),[93,67,32]);
    const half=runtime.BeamSections/2*stride;
    close(midpoint(vertices,half,half+10),[21,30,57]);
    assert.ok(vertices.every(Number.isFinite));
  }
  // Core edges face the lens. The entire circular section around them is world geometry.
  const half=runtime.BeamSections/2*stride;
  assert.notDeepEqual(front.slice(half,half+3),top.slice(half,half+3));
  assert.deepEqual(front.slice(half+40,half+stride),top.slice(half+40,half+stride));
  assert.deepEqual(frame(core,p,.75),front);
  const centered=project(),manual=project({travel:beamRoute(centered.layers[0])});
  assert.deepEqual(frame(core,centered,.75),frame(core,manual,.75));
  close(start(frame(core,centered,.75)),[-114,0,46]);
  close(tip(frame(core,centered,.75)),[114,0,78]);
});

test('Beam reach respects delay, progress, immediate and capped shots and spatial audio',async()=>{
  const core=await engine();
  for(const [trail,dt,keys,expected] of [
    [.25,.125,[],[21,30,57]],
    [0,.01,[],[93,67,32]],
    [1.5,.375,[],[21,30,57]],
    [.25,.5,smoothKeys('progress',[0,0],[.5,.125],[1,1]),[21,30,57]]
  ]) {
    const p=project({travel:route,offset:20,life:1,delay:.5,trail,keys});
    close(tip(frame(core,p,dt+.5)),expected);
    const [x,y,z]=positionAt(p.layers[0],dt+.5);
    close([x,y,z+20],expected);
    close(tip(frame(core,p,1.46)),[93,67,32]);
    for(const at of [.25,.5,1.5]) assert.ok(frame(core,p,at).every(v=>v===0));
  }
});

test('All beam profiles have independent optics and safe geometry for vertical and zero spans',async()=>{
  const core=await engine();
  for(const [shape,voice] of Object.entries({spark:'electric',star:'charge',mist:'rush',shard:'steel'})) {
    const p=project({shape,radius:0,height:-228,trail:0});
    const v=frame(core,p,.75,0,Math.PI/2);
    assert.ok(v.every(Number.isFinite));
    assert.equal(Math.floor(v[9]),48+shapeId[shape]);
    assert.equal(Math.floor(v[49]),52+shapeId[shape]);
    close(tip(v),[0,0,-52]);
    assert.equal(suggestVoice(p.layers[0]),voice);
    const empty=frame(core,project({height:0,radius:0}),.75);
    assert.equal(empty.length,v.length);
    assert.ok(empty.every(x=>x===0));
  }
  assert.equal(frame(core,project({enabled:false}),.75).length,0);
  for(const patch of [{count:2},{shape:'petal',trail:0},{shape:'dust'},{travel:{...route,toY:1001}}])
    assert.throws(()=>project(patch));
});

test('Beam parts are editable, searchable across languages and follow composition transforms',()=>{
  const catalog=listParts({group:'beams'});
  assert.equal(catalog.length,8);
  for(const query of ['laser','ビーム','激光','레이저'])
    assert.deepEqual(listParts({group:'beams',query}),catalog);
  for(const {id} of catalog) {
    const base=composeParts([{id}]),p=composeParts([{id,speed:2,scale:1.5,lift:15,start:.25}]);
    const a=base.layers[0],b=p.layers[0];
    assert.equal(b.motion,'beam');
    assert.equal(b.trail,a.trail/2);
    assert.equal(b.delay,.25);
    assert.equal(b.offset,p.focus+15);
    if(b.travel) for(const key of Object.keys(b.travel)) assert.equal(b.travel[key],a.travel[key]*1.5);
    assert.deepEqual(parseProject(serializeProject(p)),p);
  }
  const original=project({motion:'burst',count:12,travel:{...route,toX:route.x,toY:route.y,toZ:route.z}});
  const edited=editProject(original,{changes:[{index:0,motion:'beam'}]});
  assert.equal(edited.layers[0].travel,undefined);
  assert.equal(edited.layers[0].count,1);
  assert.ok(edited.layers[0].radius>0);
  assert.equal(original.layers[0].count,12);
});
