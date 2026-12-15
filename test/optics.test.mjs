import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {presets,makeLayer} from '../web/presets.mjs';
import {validate,parseProject,generationSchema,fields} from '../web/project.mjs';
import {camera,kernel,referenceFrame} from '../web/renderer.mjs';
import {entries} from '../lib/export.mjs';
import {presetIds} from '../lib/workspace.mjs';

const waveLayer=makeLayer('Timed wave','wave','#abfaec','#3b54ff',
  {shape:'mist',count:1,life:1.2,radius:85,height:15,delay:3.2});
const p=validate({...presets[0],name:'Wave test',focus:0,span:215,loop:false,layers:[waveLayer]});
const core=await kernel(readFileSync(new URL('../web/tsubunova.wasm',import.meta.url)));
const n=256;
const cam=camera({yaw:.46,pitch:.27,zoom:1,ortho:false},p,n,n);
test('Optional start times preserve legacy projects, and supplied values are validated',()=>{
  const legacy=structuredClone(presets[0]);
  delete legacy.layers[0].delay;
  assert.deepEqual(parseProject(JSON.stringify(legacy)),legacy);
  assert.equal(fields(legacy.layers[0]).at(-1),0);
  assert.ok(generationSchema.properties.layers.items.required.includes('delay'));
  for(const bad of [-1,30.1,null,'1.5',Infinity]) {
    legacy.layers[0].delay=bad;
    assert.throws(()=>validate(legacy),/delay/);
  }
});
test('All engine archives preserve wave timing and include the optics shader',()=>{
  assert.deepEqual(presetIds, ['solar-vortex','frost-nova','sakura-drift','void-gate','ember-fall','spirit-bloom']);
  assert.ok(p.layers.some(l=>l.motion==='wave'&&l.shape==='mist'&&l.delay>3));
  for(const engine of ['unreal','unity','godot']) {
    const zip=entries([p],engine);
    assert.deepEqual(parseProject(zip.get('Projects/0.tsubunova.json').toString()),p);
    const src=[...zip].find(([path])=>/TsubuNova(Optics\.(inl|cginc)|\.gdshader)$/.test(path))[1].toString();
    assert.match(src,/fxBand/);
    assert.match(src,/kind>=14/);
  }
});
test('Delayed shock starts and stops cleanly, and the lens closes before it starts',()=>{
  const wave=p.layers.find(l=>l.motion==='wave');
  core.set({...p,layers:[wave]});
  assert.ok(core.frame(p.seed,wave.delay-.01,cam).every(x=>x===0));
  const f=core.frame(p.seed,wave.delay+.10,cam);
  assert.equal(Math.floor(f[9]),14);
  assert.ok(f[8]>0);
  assert.equal(cam.lens[2],0);
  assert.ok(core.frame(p.seed,wave.delay+wave.life+.01,cam).every(x=>x===0));
});
test('Lens radius, centered mask and temporal continuity are deterministic',()=>{
  const mask=makeLayer('Mask','horizon','#ffe089','#ff6033',
    {count:1,life:4,radius:34,height:0,glow:.7});
  const scene=validate({...p,layers:[mask]});
  const cam=camera({yaw:.46,pitch:.27,zoom:1,ortho:false},scene,n,n);
  core.set(scene);
  const render=t=>referenceFrame(core.frame(p.seed,t,cam),cam,n,n,core);
  const a=render(2.4);
  assert.deepEqual(a,render(2.4));
  assert.ok(cam.lens[2]>.11);
  const at=(x,y)=>a[y*(n*3+1)+1+x*3];
  assert.ok(at(128,128)<35);
  assert.ok(a.some(x=>x>190));
  const b=render(2.4+1/120);
  const delta=a.reduce((sum,v,i)=>sum+Math.abs(v-b[i]),0)/a.length;
  assert.ok(delta>.01 && delta<15,'mean channel change = '+delta);
  render(4.06);
  assert.equal(cam.lens[2],0);
});
