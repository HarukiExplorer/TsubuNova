import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validate,lookDefaults,requireShader} from '../web/project.mjs';
import {kernel,camera,referenceFrame} from '../web/renderer.mjs';
import {gasDomain,portableField} from '../web/volume.mjs';
import {volumeStarter,compileShader,shaderPlan} from '../web/shader.mjs';
import {makeLayer} from '../web/presets.mjs';
import {bakeVolume,encodeVoxels} from '../lib/bake.mjs';

const core=await kernel(readFileSync(new URL('../web/tsubunova.wasm',import.meta.url)));
import {spatialFixture} from './fixtures.mjs';
const p=spatialFixture();
const view=(q,yaw=.46)=>camera({yaw,pitch:.27,zoom:1},q,320,180);
const cloud=(name,extra={})=>makeLayer(name,'volume','#ffb44c','#bb6838',
  {count:212,life:1,radius:0,height:0,offset:27,size:24,shape:'star',...extra});
const shot=(...layers)=>validate({...p,span:245,focus:54,duration:1,look:{...lookDefaults},layers});
function gas(q,t=.35) {
  const cam=view(q);core.set(q);core.frame(q.seed,t,cam);
  return cam.gas.slice();
}
test('3D gas materials isolate volume programs, allow local z in old shaders, and guard target mode',()=>{
  const q=shot(cloud('cool',{shader:volumeStarter}));
  assert.equal(requireShader(q,true),q);
  assert.equal(shaderPlan([q]).programs.length,0);
  assert.equal(shaderPlan([q]).materials.size,1);
  assert.throws(()=>validate({...q,look:{...lookDefaults,quality:'legacy'}}),/Low, Medium or High/);
  assert.throws(()=>compileShader('return vec4(heat,0,0,1);'),/heat/);
  assert.doesNotThrow(()=>compileShader('float z=2; return vec4(z,0,0,1);'));
  assert.throws(()=>shot(cloud('bad',{shader:'return vec4(heat,density,z,unsafe);'})),/unsafe/);
  const q2=shot(cloud('first'),cloud('second'),cloud('third'));
  const before=gas(q2),first=core.native.gasEnd(0)*12,end=core.native.gasEnd(1)*12;
  q2.layers[1].shader='return vec4(heat, 3, z*z, density*.2);';
  const after=gas(validate(q2));
  assert.ok(first>0&&end>first&&end<after.length);
  assert.deepEqual(before.subarray(0,first),after.subarray(0,first));
  assert.deepEqual(before.subarray(end),after.subarray(end));
  for(let j=first;j<end;j+=12) {
    assert.equal(after[j+4],before[j+11]);
    assert.equal(after[j+5],2);
    assert.ok(Math.abs(after[j+6]-Math.min(2,((before[j+2]-27)/24)**2))<1e-5);
    assert.ok(Math.abs(after[j+7]-before[j+7]**2*.2)<1e-6);
  }
});
test('Volume materials reach the 3D engine caches. Empty density produces only zero runs',()=>{
  const normal=shot(cloud('cold',{shape:'mist'}));
  const colored=shot(cloud('cold',{shape:'mist',shader:'return vec4(.05,.22,1,1);'}));
  const hidden=shot(cloud('cold',{shape:'mist',shader:'return vec4(red,green,blue,0);'}));
  const base=bakeVolume(normal,{fps:3});
  assert.notDeepEqual(base,bakeVolume(colored,{fps:3}));
  const data=bakeVolume(hidden,{fps:3});
  assert.equal(data.toString('ascii',0,4),'FLX2');
  const zero=encodeVoxels(new Uint8Array(32**3*4));
  assert.equal(data.length,16+4*(20+zero.length));
  for(let i=0;i<4;i++) {
    const offset=data.readUInt32LE(16+i*20);
    assert.deepEqual(data.subarray(offset,offset+zero.length),zero);
  }
  assert.throws(()=>portableField(view(p),core,64),/resolution/);
});
test('Gas lingers after its source stops. Cached geometry and lighting are stable on seek and change with camera',()=>{
  const q=structuredClone(p);
  q.layers=q.layers.slice(0,2);
  assert.ok(gas(q,2.72).length>0);
  assert.equal(gas(q,3.68).length,0);
  const capture=(t,yaw=.46)=>{
    core.set(p);
    const cam=view(p,yaw);
    const mesh=core.frame(p.seed,t,cam);
    const field=portableField(cam,core);
    assert.ok(field.bytes.some(x=>x>0));
    const a=gasDomain(cam,128);
    assert.ok(a.uniforms.every(Number.isFinite));
    return {pixels:referenceFrame(mesh,cam,180,320,core),span:a.span};
  };
  const a=capture(2.15);
  const back=capture(2.15,Math.PI);
  assert.ok(Math.abs(a.span-back.span)<.001);
  assert.notDeepEqual(a.pixels,back.pixels);
  capture(3.19);
  assert.deepEqual(a,capture(2.15));
});
test('3D debris has a bounded number of opaque triangle faces',()=>{
  const l=p.layers.find(l=>l.motion==='debris');
  const q=shot({...l,trigger:-1,delay:0});
  core.set(q);
  const cam=view(q);
  const a=core.frame(q.seed,.31,cam);
  assert.equal(cam.rockQuads,l.count*8);
  assert.ok(a.every(Number.isFinite));
  assert.ok(a.some(x=>x>1));
  assert.throws(()=>shot({...l,trigger:-1,count:193}),/192/);
});

test('Ground dust is a cool, low expanding ring and stays above the contact plane',()=>{
  const dust=cloud('dust',{shape:'dust',offset:5});
  const measure=a=>{
    let r=0,z=0;
    for(let j=0;j<a.length;j+=12) {
      assert.ok(a[j+2]>=0);
      assert.equal(a[j+11],0);
      r+=Math.hypot(a[j],a[j+1]);
      z+=a[j+2];
    }
    return [r*12/a.length,z*12/a.length];
  };
  const q=shot(dust);
  const [near]=measure(gas(q,.09)),[far,z]=measure(gas(q,.39));
  assert.ok(far>near*1.5&&z<far*.35);
  assert.throws(()=>shot({...dust,motion:'rain'}),/Dust/);
});
