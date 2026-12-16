import test from 'node:test';
import assert from 'node:assert/strict';
import {inspect,tune} from '../lib/quality.mjs';
import {bakeVolume} from '../lib/bake.mjs';
import {gasCost} from '../lib/performance.mjs';
import {quadCount,validate,total,lookDefaults} from '../web/project.mjs';
import {makeLayer} from '../web/presets.mjs';

const layer=(motion,changes={})=>makeLayer('Sample',motion,'#f5cd78','#e56738',
  {radius:42,offset:45,height:15,size:4,count:24,...changes});
const scene=(...layers)=>validate({version:1,seed:447,loop:false,name:'Draw test',span:214,
  focus:45,duration:2,look:{...lookDefaults},layers});
const quads=p=>p.layers.reduce((n,l)=>n+quadCount(l),0);

test('overlap is measured on covered pixels, with layer IDs intact after sorting',async()=>{
  const p=scene(layer('orbit',{count:60,trail:.14,turns:1}),layer('orbit',{enabled:false}),
    layer('rock',{count:1,size:26}),layer('volume',{size:24,shape:'mist'}),layer('orbit',{delay:4}));
  const {meta,image}=await inspect(p,{width:145}),{performance:m}=meta;
  assert.equal(m.samples.length,12);
  assert.equal(m.screens,Math.max(...m.samples));
  assert.equal(m.samples[m.frame],m.screens);
  assert.equal(m.heat.values.length,32*18);
  assert.ok(m.heat.peak>1);
  assert.ok(m.heat.values.every(n=>Number.isFinite(n)&&n>=0&&n<=m.heat.peak));
  assert.ok(m.layers[0].screens>0&&m.layers[2].screens>0);
  for(const i of [1,3,4]) assert.equal(m.layers[i].screens,0);
  assert.deepEqual(m.layers.map(l=>l.quads),p.layers.map(quadCount));
  assert.equal(quads(p),meta.summary.quads);
  assert.equal(m.gas.rawBytes,4*32**3*37);
  const again=await inspect(p,{width:145});
  assert.deepEqual(again.meta.performance,m);
  assert.deepEqual(again.image,image);
});

test('a performance profile preserves locks, hidden alternatives, timing and the original',()=>{
  const p=scene(layer('orbit',{count:2500,trail:.3,physics:{spin:1}}),
    layer('orbit',{count:21,locked:true}),layer('rain',{enabled:false,count:120}),
    layer('volume',{count:630}),layer('rock',{count:1}));
  p.look.quality='high';
  const before=structuredClone(p),stats={warnings:[{code:'crop'},{code:'white'}]};
  const q=tune(p,stats,undefined,'mobile');
  assert.deepEqual(p,before);
  assert.deepEqual(q.layers[1],before.layers[1]);
  assert.deepEqual(q.layers[2],before.layers[2]);
  assert.deepEqual(q.layers[4],before.layers[4]);
  assert.equal(q.look.quality,'low');
  assert.deepEqual(q.layers[0].physics,before.layers[0].physics);
  assert.equal(q.span,p.span);
  assert.ok(total(q)<=1200+120&&quads(q)<=6000);
  assert.ok(total(tune(p,stats,380,'desktop'))<=380);
  assert.throws(()=>tune(p,stats,40,'balanced'));
  p.layers[3].locked=true;
  assert.equal(tune(p,stats,undefined,'mobile').look.quality,'high');
  for(const invalid of ['unknown','toString','__proto__',{},null]) assert.throws(()=>tune(p,stats,1200,invalid));
});

test('mobile reduces concentrated overlap below the particle limit and keeps fixed geometry',async()=>{
  const p=scene(layer('orbit',{size:37,count:145,radius:2,height:2}));
  const {meta}=await inspect(p,{width:128});
  assert.ok(meta.summary.screens>2);
  const q=tune(p,meta,undefined,'mobile');
  const after=(await inspect(q,{width:128,time:meta.views.time})).meta;
  assert.ok(after.summary.screens<meta.summary.screens);
  assert.ok(after.summary.coverage>0);
  const dense=scene(...Array.from({length:4},()=>layer('rock',{count:1})),layer('rain',{count:120}));
  const detail=tune(dense,meta,undefined,'mobile');
  assert.ok(detail.layers[4].count>=60);
  const mesh=scene(...Array.from({length:4},()=>layer('rock',{count:1})));
  assert.ok(quads(mesh)>6000);
  assert.deepEqual(tune(mesh,meta,undefined,'mobile'),mesh);
});

test('gas parcels omit volume rays but track the separate flying embers',async()=>{
  const p=scene(layer('volume',{count:200,size:35}));
  const {meta}=await inspect(p,{width:144});
  assert.ok(meta.performance.gas);
  assert.ok(meta.performance.layers[0].screens>0);
  assert.equal(meta.performance.layers[0].screens,meta.performance.screens);
});

test('gas estimate uses the same dimensions and time sampling as the cache',()=>{
  const p=scene(layer('volume'));
  p.duration=.5;p.look.quality='low';
  const bytes=bakeVolume(p),cost=gasCost(p);
  assert.equal(cost.grid,bytes.readUInt32LE(4));
  assert.equal(cost.frames,bytes.readUInt32LE(8));
  assert.equal(cost.rawBytes,4*cost.grid**3*cost.frames);
  p.look.quality='legacy';assert.equal(gasCost(p),null);
});
