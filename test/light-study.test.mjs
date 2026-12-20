import test from 'node:test';
import assert from 'node:assert/strict';
import {measureLight,lightPath,studyChoices,applyStudy} from '../web/light-study.mjs';
import {pathPoint} from '../web/timing.mjs';
import {presets} from '../web/presets.mjs';

function frame(x=1,y=1,r=240,g=71,b=18) {
  const data=new Uint8ClampedArray(20*20*4);
  data.set([r,g,b,255],4*(x+20*y));
  data.set([122,255,244,0],0);
  return {data,width:20,height:20};
}
const clip=Array.from({length:9},(_,i)=>frame(i*2+1,14-Math.round(i*(8-i)*.45),125+i*14));

test('a still image keeps only the visible palette and never infers a path',()=>{
  const still=measureLight([frame()]);
  assert.deepEqual(still,{colors:['#f04712'],levels:[1],path:[]});
  assert.throws(()=>measureLight([frame(1,2,0,0,0)]));
  assert.throws(()=>measureLight([frame(),frame()]));
  assert.throws(()=>measureLight([{...frame(),width:9000}]));
  const solid=measureLight(Array(9).fill(frame()));
  assert.deepEqual(solid.path,[]);
});

test('nine brightness samples yield a bounded curve and X/Z motion relative to the first sample',()=>{
  const input=measureLight(clip),route=lightPath(input.path,200);
  assert.ok(input.levels[0]<input.levels.at(-1));
  assert.equal(input.levels.at(-1),1);
  assert.deepEqual(pathPoint(route,0),[0,0,0]);
  assert.deepEqual(pathPoint(route,1),[160,0,0]);
  const [x,y,z]=pathPoint(route,.5);
  assert.ok(Math.abs(x-80)<.01&&y===0&&Math.abs(z-72)<4);
  assert.ok(Object.values(lightPath(input.path,2000)).every(v=>Number.isFinite(v)&&Math.abs(v)<=1000));
});

test('sampling changes only requested controls, rejects locked layers and preserves other animation',()=>{
  const original=structuredClone(presets[0]),input=measureLight(clip);
  original.layers[0].keys=[{channel:'scale',at:0,value:1,ease:'linear'},{channel:'glow',at:.1,value:1,ease:'smooth'}];
  const before=structuredClone(original);
  const palette=input.colors.slice(0,2);
  const changed=applyStudy(original,0,input,{palette,glow:true,route:true});
  assert.equal(changed.layers[0].color,palette[0]);
  assert.equal(changed.layers[0].endColor,palette[1]);
  assert.equal(changed.layers[0].keys.length,10);
  assert.deepEqual(changed.layers[0].keys[0],original.layers[0].keys[0]);
  assert.ok(changed.layers[0].travel.outZ>0);
  assert.deepEqual(changed.layers.slice(1),original.layers.slice(1));
  assert.deepEqual(original,before);
  assert.throws(()=>applyStudy(original,0,input,{}));
  assert.throws(()=>applyStudy(original,0,input,{palette:['#000000','#ffffff']}));
  original.layers[0].locked=true;
  assert.throws(()=>applyStudy(original,0,input,{glow:true}));
});

test('unavailable paths and full key tracks cannot be overwritten',()=>{
  const project=structuredClone(presets[0]),layer=project.layers[0],input=measureLight(clip);
  layer.keys=Array.from({length:24},(_,i)=>({channel:'scale',at:i/24,value:1,ease:'linear'}));
  assert.equal(studyChoices(project,0,input).glow,false);
  assert.throws(()=>applyStudy(project,0,input,{glow:true}));
  for(const motion of ['beam','blade','volume','rock','debris','horizon']) {
    layer.motion=motion;
    assert.equal(studyChoices(project,0,input).route,false);
    assert.throws(()=>applyStudy(project,0,input,{route:true}));
  }
});
