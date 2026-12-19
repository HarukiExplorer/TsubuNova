import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {positionAt,timeline} from '../web/timing.mjs';
import {buildShot,solveShot,elements} from '../web/action.mjs';
import {validate,serializeProject,parseProject} from '../web/project.mjs';
import {camera,kernel} from '../web/renderer.mjs';
import {textureFixture,spatialFixture} from './fixtures.mjs';
import {mergeEdit} from '../web/editing.mjs';
import {entries,castRig,castImpact,library,unityLibrary} from '../lib/export.mjs';
const near=(a,b,e=.00001)=>assert.ok(Math.abs(a-b)<e,a+' != '+b);
const wasm=readFileSync(new URL('../web/tsubunova.wasm',import.meta.url));

test('Solve the first sphere contact analytically along a path independently of frame rate',()=>{
  for(const distance of [140,420]) for(const radius of [10,60])
    for(const arc of [0,120]) for(const lateral of [-radius,0,radius-1,radius,radius+1]) {
      const {shot,project}=buildShot({distance,radius,arc,lateral,speed:640});
      const layers=timeline(project.layers);
      const projectile=layers[2];
      const gap=t=>Math.hypot(...positionAt(projectile,t).map((x,i)=>x-shot.target[i]))-radius;
      assert.ok(gap(shot.launch)>.1);
      assert.equal(shot.hit,Math.abs(lateral)<=radius);
      assert.equal(castImpact(project),shot.hit);
      if(shot.hit) {
        near(gap(shot.end),0);
        assert.ok(gap(shot.end-shot.flight*.01)>0);
        near(layers[5].delay,shot.end);
      } else {
        assert.ok(gap(shot.end)>0);
        assert.equal(layers.length,5);
      }
      const [x,y,z]=positionAt(projectile,shot.launch+shot.flight*.5);
      const u=.5*shot.length/distance;
      near(x,-shot.length*.5);near(y,0);near(z+shot.rise,4*arc*u*(1-u));
      near(shot.flight*640,shot.length,.001);
    }
  assert.throws(()=>solveShot({speed:Infinity}));
  assert.throws(()=>solveShot({arc:-2}));
  assert.throws(()=>solveShot({distance:null}));
  assert.throws(()=>buildShot({element:'constructor'}));
});

test('Cast, projectile and impact stay linked for all elements and editable exports',async()=>{
  const core=await kernel(wasm);
  for(const element of Object.keys(elements)) {
    const {project:p,shot}=buildShot({element});
    assert.deepEqual(parseProject(serializeProject(p)),p);
    assert.equal(p.layers.length,10);
    const layers=timeline(p.layers);
    const path=layers[2],t=shot.launch+shot.flight*.5;
    const single=structuredClone(p);
    single.layers=[{...path,trigger:-1}];
    const cam=camera({yaw:0,pitch:0,zoom:1},single,240,180);
    core.set(single);
    const moved=core.frame(p.seed,t,cam).slice();
    delete single.layers[0].travel;
    core.set(single);
    const expected=positionAt(path,t),local=core.frame(p.seed,t,cam);
    for(let i=0;i<local.length;i+=220)
      for(let k=0;k<3;k++) near(moved[i+k]-local[i+k],expected[k],.0001);
    for(const engine of ['unreal','unity','godot']) {
      const lib=[...entries([p],engine)].find(([k])=>/TsubuNovaLibrary\.(cs|h)$/.test(k))[1].toString();
      assert.match(lib,engine==='unreal'?/Travel\{true/:/route: new Travel/);
    }
  }
});

test('Using a project as the hit offsets roots once, preserves links and assets, and leaves the source untouched',()=>{
  for(const src of [textureFixture(),spatialFixture()]) {
    const before=structuredClone(src);
    const {project:p,shot}=buildShot({element:'storm'},src);
    const layers=timeline(p.layers);
    for(const [i,l] of timeline(src.layers).entries()) {
      near(layers[i+5].delay,(l.delay??0)+shot.end);
      assert.equal(layers[i+5].texture,l.texture);
    }
    assert.deepEqual(src,before);
    const edited=structuredClone(p);
    for(const l of edited.layers) delete l.travel;
    assert.deepEqual(mergeEdit(p,edited),p);
    assert.throws(()=>buildShot({lateral:100},src));
    src.layers[0].locked=true;
    assert.throws(()=>buildShot({},src));
    delete src.layers[0].locked;src.duration=30;
    assert.throws(()=>buildShot({},src));
  }
});

test('Travel rejects unsupported motions, missing axes and out-of-range coordinates',()=>{
  const p=buildShot().project;
  const l=p.layers[0];
  l.travel.toY=1001;
  assert.throws(()=>validate(p));
  delete l.travel.toY;
  assert.throws(()=>validate(p));
  l.travel.toY=0;
  l.motion='rock';
  assert.throws(()=>validate(p));
});

test('An exported Cast binds the five launch layers without depending on translated names',()=>{
  for(const element of Object.keys(elements)) {
    const p=buildShot({element}).project;
    for(const l of p.layers) {l.name='雪';l.group='Mixed';}
    assert.ok(castRig(p));
    assert.ok(castImpact(p));
    const isolated=structuredClone(p);
    for(const layer of isolated.layers.slice(5)) delete layer.trigger;
    assert.ok(!castImpact(isolated));
    assert.match(library([p]),/84\.0f, true, true, 0\.0f\}/);
    assert.match(unityLibrary([p]),/84\.0f, true, true, 0\.0f\)/);
    const edited=structuredClone(p);
    edited.layers[4].travel.toZ=1;
    assert.equal(castRig(edited),false);
    edited.layers.splice(1,1);
    assert.equal(castRig(edited),false);
  }
  const source=textureFixture();
  assert.equal(castRig(source),false);
  assert.equal(castRig(buildShot({arc:0},source).project),true);
});

test('Every engine exposes per-instance controls and shades final color without changing packed material data',()=>{
  const p=buildShot({element:'storm'}).project;
  const fixed=serializeProject(p);
  for(const [engine,pipeline] of [['unreal'],['unity','builtin'],['unity','urp'],['unity','hdrp'],['godot']]) {
    const files=entries([p],engine,pipeline?{pipeline}:{});
    const read=suffix=>[...files].find(([name])=>name.endsWith('/'+suffix))[1].toString();
    const ue=engine==='unreal';
    const player=read(ue?'TsubuNovaEffectActor.h':'TsubuNovaEffect.cs');
    for(const fn of ['SetColor','SetIntensity','SetRadius','SetTargetLocation','ClearTargetLocation','ResetParameters','Play','Cancel'])
      assert.ok(player.includes('void '+fn+'('),fn);
    for(const event of ['Hit','ChargeComplete']) assert.ok(player.includes('bool '+event+'('));
    if(ue) {
      assert.match(read('TsubuNovaEditor.cpp'),/response\*F\.fxSlice/);
      assert.match(read('TsubuNovaEffectActor.cpp'),/SetVectorParameterValue/);
    } else if(engine==='unity') {
      assert.match(read('TsubuNovaParticle.shader'),/_TsubuNovaResponse/);
    } else assert.match(read('TsubuNova.gdshader'),/pixel \*= runtime_response/);
    const guide=files.get('README.txt').toString();
    assert.match(guide,/SetTargetLocation/);
    assert.ok(guide.includes(p.name+'   [Cast]'));
    assert.equal(files.get('Projects/0.tsubunova.json').toString(),fixed);
  }
});
