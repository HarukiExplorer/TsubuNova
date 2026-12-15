import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {curve,phase,timeline,removeLayers,previewStep} from '../web/timing.mjs';
import {validate} from '../web/project.mjs';
import {library,unityLibrary} from '../lib/export.mjs';
import {kernel} from '../web/renderer.mjs';

import {spatialFixture as make} from './fixtures.mjs';

test('Preview clocks cannot rewind on initial shader compilation or skip a long stall',()=>{
  assert.equal(previewStep(142),0);
  assert.equal(previewStep(142,15400),0);
  assert.equal(previewStep(158,142),.016);
  assert.equal(previewStep(30000,158),.1);
});

test('Mesh, gas and event triggers stay linked across edits, hides and removals',()=>{
  const p=make();
  p.layers[1].delay=.25;p.layers[1].life=3.1;p.layers[1].height=250;
  p.layers[1].enabled=false;
  const snapshot=JSON.stringify(p);
  const layers=timeline(p.layers);
  assert.equal(layers[0].height,250);
  assert.equal(layers[0].life,3.1);
  assert.equal(layers[0].delay,.25);
  assert.equal(phase(layers[0],.75),phase(layers[1],.75));
  assert.equal(layers[2].delay,3.35);
  assert.equal(layers[3].delay,3.362);
  assert.equal(snapshot,JSON.stringify(p));
  const shifted=removeLayers(p.layers,[0]);
  assert.equal(shifted[2].trigger,0);
  const frozen=removeLayers(p.layers,[1]);
  assert.equal(frozen[0].trigger,undefined);
  assert.equal(frozen[0].life,3.1);
  assert.equal(frozen[2].delay,3.362);
  assert.equal(phase(frozen[0],.75),phase(layers[1],.75));
  assert.ok(validate({...p,layers:frozen}));
});
test('Cycles, invalid tracks and incompatible attachments are rejected',()=>{
  for(const patch of [
    {trigger:0,event:'start'},{trigger:22},{trigger:2,event:'follow'},
    {keys:[{channel:'glow',at:0,value:1,ease:'smooth'},{channel:'glow',at:0,value:1,ease:'smooth'}]},
    {keys:[{channel:'progress',at:.7,value:.7,ease:'linear'}]},
    {keys:[{channel:'heat',at:.7,value:1,ease:'linear'}]},
    {keys:[{channel:'color',at:.7,value:2,ease:'linear'}]}]) {
    const p=make();
    Object.assign(p.layers[1],patch);
    assert.throws(()=>validate(p));
  }
});
test('Smooth, linear, constant endpoints, native curve export and deterministic replay',async()=>{
  const p=make(),keys=p.layers[1].keys;
  assert.equal(curve(keys,'progress',.19),.135);
  assert.ok(Math.abs(curve(keys,'glow',.195)-(.5+.6*.15625))<1e-10);
  assert.equal(curve(keys,'glow',2),1.75);
  assert.match(library([p]),/constexpr Key Keys0_1/);
  assert.match(unityLibrary([p]),/new Key\(3,/);
  const wasm=await kernel(readFileSync(new URL('../web/tsubunova.wasm',import.meta.url)));
  wasm.set(p);
  const frame=t=>wasm.frame(p.seed,t,{right:[1,0,0],up:[0,0,1]}).slice();
  const a=frame(1.43);frame(3.65);
  assert.deepEqual(frame(1.43),a);
  delete p.layers[1].keys;wasm.set(p);
  assert.notDeepEqual(frame(1.43),a);
});
