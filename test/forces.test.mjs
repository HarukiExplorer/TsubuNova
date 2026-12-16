import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {kernel} from '../web/renderer.mjs';
import {forceProfile,forceProfiles} from '../web/forces.mjs';
import {validate,serializeProject,parseProject} from '../web/project.mjs';
import {makeLayer} from '../web/presets.mjs';
import {library,unityLibrary} from '../lib/export.mjs';
import {forceFixture} from './fixtures.mjs';

const wasm=await kernel(readFileSync(new URL('../web/tsubunova.wasm',import.meta.url)));
const front=()=>({right:[1,0,0],up:[0,0,1]});
function sample(physics,settings={}) {
  const p=forceFixture();
  p.layers=[makeLayer('Point','burst','#ffac33','#d43a18',{
    radius:0,height:0,count:1,spread:0,size:1,life:2,offset:100,physics,...settings})];
  wasm.set(validate(p));
  return t=>{
    const a=wasm.frame(p.seed,t,front());
    return [0,1,2].map(i=>(a[i]+a[20+i])*.5);
  };
}
test('Native forces support acceleration, drag, smooth turbulence, signed pull and spin',()=>{
  const [x,y,z]=sample({windX:60,windY:-40,windZ:20})(1);
  assert.ok(x>30&&x<32&&y<-20&&z>110);
  assert.ok(sample({windX:60,drag:2})(1)[0]<x*.7);
  assert.ok(sample({pull:170,z:10})(.7)[2]<100);
  assert.ok(sample({pull:-170,z:10})(.7)[2]>100);
  assert.ok(sample({x:-40,spin:200})(.6)[1]>0);
  assert.ok(Math.abs(sample({gust:100})(1)[1])>1);
});
test('Ground sweeps respond to bounce and friction without penetrating the floor',()=>{
  const base={ground:true,floorZ:8,bounce:.7};
  const falling=sample(base,{gravity:-600});
  const z=Array.from({length:189},(_,i)=>falling(i*.01)[2]);
  assert.ok(Math.min(...z)>=7.999&&Math.min(...z)<8.5);
  assert.ok(z[80]>30);
  assert.ok(Math.abs(sample({...base,bounce:0},{gravity:-600})(1)[2]-8)<.001);
  const slippery=sample({...base,windX:60,friction:0},{gravity:-600})(1)[0];
  assert.ok(sample({...base,windX:60,friction:1},{gravity:-600})(1)[0]<slippery);
});
test('Fast particles cannot tunnel through a small sphere and embedded starts stay finite',()=>{
  const falling=sample({sphere:3,z:0,bounce:.75},{gravity:-980,offset:400});
  const z=Array.from({length:150},(_,i)=>falling(i*.01)[2]);
  assert.ok(Math.min(...z)>=2.999&&z[115]>100);
  const embedded=sample({sphere:55,z:100,ground:true,floorZ:110});
  assert.ok(embedded(0).every(Number.isFinite));
  assert.ok(embedded(0)[2]>=155);
});
test('Scrubbing, trails, keyed petals and exported force parameters agree',()=>{
  const p=forceFixture();
  wasm.set(p);
  const frame=t=>wasm.frame(p.seed,t,front()).slice();
  const a=frame(1.3);
  frame(2.4);frame(.3);
  assert.deepEqual(frame(1.3),a);
  assert.ok(a.every(Number.isFinite));
  assert.match(library([p]),/ForceField\{21.0f/);
  assert.match(unityLibrary([p]),/new ForceField\(21.0f/);
  const clean={...p,layers:p.layers.map(({physics,...l})=>l)};
  wasm.set(clean);
  assert.notDeepEqual(frame(1.3),a);
  assert.doesNotMatch(library([clean]),/ForceField/);
  for(const id of Object.keys(forceProfiles)) {
    const layer={...clean.layers[0],physics:forceProfile(id,p)};
    const project={...p,layers:[layer]};
    assert.deepEqual(parseProject(serializeProject(project)),project);
  }
});
test('Untrusted physics fields reject unsupported paths, types and values outside the limits',()=>{
  const p=forceFixture();
  for(const physics of [{windX:1e9},{spin:NaN},{pull:'0'},{friction:-1},{ground:1},{range:0},{gust:60000},{foo:42},[{}]]) {
    assert.throws(()=>validate({...p,layers:[{...p.layers[0],physics}]}));
  }
  assert.throws(()=>validate({...p,layers:[{...p.layers[0],motion:'bolt'}]}),/Forces/);
});
