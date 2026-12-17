import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validate} from '../web/project.mjs';
import {rigs,lightValues,volumeLights} from '../web/lighting.mjs';
import {kernel,camera} from '../web/renderer.mjs';
import {portableField} from '../web/volume.mjs';
import {entries,library,unityLibrary} from '../lib/export.mjs';
import {flipbookFiles} from '../lib/flipbook.mjs';
import {makeLayer} from '../web/presets.mjs';
import {spatialFixture} from './fixtures.mjs';

const core=await kernel(readFileSync(new URL('../web/tsubunova.wasm',import.meta.url)));
function scene(rig,...layers) {
  const p=spatialFixture();
  if(rig!==undefined) p.look.rig=rig;
  if(layers.length) p.layers=layers;
  return validate(p);
}
function shot(p,t=.95) {
  const cam=camera({yaw:1,pitch:.3,zoom:1},p,256,256);
  core.set(p);
  const frame=core.frame(p.seed,t,cam).slice();
  return {frame,cam};
}
function single(motion) {
  return makeLayer(motion,motion,'#dd7045','#ffeeee',{
    height:0,offset:45,radius:0,size:22,count:motion==='rock'?1:10
  });
}

test('lighting is optional, bounded and uses a world-space unit direction',()=>{
  const legacy=scene();
  assert.deepEqual(shot(legacy).frame,shot(scene(null)).frame);
  for(const rig of [{power:2},{x:Infinity},{reach:0},{pulse:-1},{elevation:91},{key:4},
    {warmth:-1.01},{warmth:1.01},{softness:-.01},{softness:1.01},{warmth:'0'},[],'light'])
    assert.throws(()=>scene(rig));
  for(const rig of Object.values(rigs)) {
    const [x,y,z]=lightValues(rig);
    assert.ok(Math.abs(Math.hypot(x,y,z)-1)<1e-7);
  }
  const point={pulse:2,point:2};
  assert.ok(volumeLights(point,0)[7]>volumeLights(point,.25)[7]);
  assert.deepEqual(volumeLights(point,0),volumeLights(point,.5));
  assert.doesNotMatch(library([legacy]),/LightRig\{/);
  assert.match(library([scene(rigs.edge)]),/LightRig\{/);
  assert.match(unityLibrary([scene(rigs.edge)]),/lights: new LightRig/);
});

test('relighting changes mesh shading, preserves geometry and leaves emissive particles alone',()=>{
  for(const motion of ['rock','debris','burst']) {
    const layer=single(motion),a=scene(undefined,layer),b=scene(rigs.pulse,layer);
    const first=shot(a).frame,lit=shot(b).frame;
    assert.ok(first.length>0);
    assert.equal(lit.length,first.length);
    if(motion==='burst') assert.deepEqual(lit,first);
    else {
      assert.notDeepEqual(lit,first);
      for(let i=0;i<lit.length;i++)
        if(i%10===9) assert.ok(lit[i]>=60&&lit[i]<61);
        else assert.equal(lit[i],first[i]);
    }
    shot(b,2.1);
    assert.deepEqual(shot(b).frame,lit);
    assert.deepEqual(shot(a).frame,first);
  }
});

test('volume lighting changes radiance but preserves density and simulation bounds',()=>{
  const field=rig=>{
    const {cam}=shot(scene(rig)),data=portableField(cam,core);
    return {...data,bytes:data.bytes.slice()};
  };
  const a=field(null),b=field(rigs.under);
  assert.equal(a.cell,b.cell);
  assert.deepEqual(a.lower,b.lower);
  assert.notDeepEqual(a.bytes,b.bytes);
  for(let i=3;i<a.bytes.length;i+=4) assert.equal(a.bytes[i],b.bytes[i]);
  assert.deepEqual(a.bytes,field(null).bytes);
});

test('smoke warmth and filtered shadows affect light alone, including after a backwards seek',()=>{
  const base={...rigs.under,pulse:1};
  const field=(rig,t=.95)=>{
    const {cam,frame}=shot(scene(rig),t);
    const {bytes}=portableField(cam,core);
    return {frame,bytes:bytes.slice()};
  };
  const plain=field(base);
  assert.deepEqual(plain,field({...base,warmth:0,softness:0}));
  const soft=field({...base,softness:1});
  const cool=field({...base,warmth:-1}),warm=field({...base,warmth:1});
  for(const sample of [soft,cool,warm]) {
    assert.deepEqual(sample.frame,plain.frame);
    assert.notDeepEqual(sample.bytes,plain.bytes);
    for(let i=3;i<sample.bytes.length;i+=4) assert.equal(sample.bytes[i],plain.bytes[i]);
  }
  for(let i=0;i<plain.bytes.length;i+=4) {
    assert.ok(cool.bytes[i]<=plain.bytes[i]&&warm.bytes[i]>=plain.bytes[i]);
    assert.ok(cool.bytes[i+2]>=plain.bytes[i+2]&&warm.bytes[i+2]<=plain.bytes[i+2]);
  }
  const first=field(rigs.amber);
  field(rigs.moon,3.2);
  assert.deepEqual(first,field(rigs.amber));
});

test('all engine players receive the same relit volume cache',()=>{
  const clip=scene(rigs.moon,single('volume'));
  clip.look.quality='low';
  clip.duration=.5;
  const bake=(p,host)=>[...entries([p],host)].find(([name])=>name.endsWith('/Volume0.bytes'))[1];
  const cold=bake(clip,'unreal');
  assert.equal(cold.toString('ascii',0,4),'FLX2');
  assert.deepEqual(bake(clip,'unity'),cold);
  assert.deepEqual(bake(clip,'godot'),cold);
  clip.look.rig={...rigs.moon,warmth:1};
  assert.notDeepEqual(bake(clip,'unreal'),cold);
});

test('flipbook resolves coverage, keeps framing and respects a closed shutter',async()=>{
  const p=scene(rigs.edge,single('rock'));
  const options={frames:16,tile:128,start:.2,end:1.2};
  const bake=more=>flipbookFiles(p,{...options,...more});
  const a=await bake({}),b=await bake({scale:2}),c=await bake({samples:2,shutter:0});
  assert.equal(a.manifest.sampling,undefined);
  assert.deepEqual(a.manifest.cells,b.manifest.cells);
  assert.equal(a.pixels.byteLength,b.pixels.byteLength);
  assert.notDeepEqual(a.pixels,b.pixels);
  assert.deepEqual(a.pixels,c.pixels);
  assert.deepEqual(b.manifest.sampling,{scale:2,samples:1,shutter:0});
  for(const invalid of [{scale:3},{samples:8},{shutter:-.01},{shutter:1.1},{shutter:NaN},{scale:'2'}])
    await assert.rejects(bake(invalid));
});
