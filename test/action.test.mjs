import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {positionAt,timeline} from '../web/timing.mjs';
import {buildShot,solveShot,targetAt,elements} from '../web/action.mjs';
import {validate,serializeProject,parseProject,requestText} from '../web/project.mjs';
import {camera,kernel} from '../web/renderer.mjs';
import {textureFixture,spatialFixture} from './fixtures.mjs';
import {castLayout,castStatus,castEventTime} from '../web/cast.mjs';
import {editProject} from '../web/edit-commands.mjs';
import {localPart} from '../web/parts.mjs';
import {mergeEdit} from '../web/editing.mjs';
import {entries,castRig,castImpact,library,unityLibrary} from '../lib/export.mjs';
const near=(a,b,e=.00001)=>assert.ok(Math.abs(a-b)<e,a+' != '+b);
test('A target crossing the shot can be hit and leave again before the end plane',()=>{
  const settings={distance:168,speed:192,drift:56,arc:0,radius:48};
  const tangent=solveShot({...settings,lateral:1});
  assert.ok(tangent.hit);
  near(tangent.length,168*.92,.00002);
  near(Math.hypot(...targetAt(tangent,tangent.end)),48,.0001);
  assert.ok(!solveShot({...settings,lateral:2}).hit);
  const before=solveShot({...settings,lateral:0});
  assert.ok(before.hit&&before.length<tangent.length);
  near(targetAt(before,0)[1],0,.0001);
  assert.deepEqual(targetAt(before,before.end+3),before.target);
  assert.throws(()=>solveShot({drift:61}));assert.throws(()=>solveShot({lead:'true'}));
});

test('Leading a moving target keeps launch, projectile and burst in one 3D frame',()=>{
  for(const drift of [-60,-30,0,30,60]) for(const lateral of [-100,-16,55,100]) {
    for(const speed of [160,640]) for(const arc of [0,120]) {
      const {project,shot}=buildShot({distance:420,drift,lateral,speed,arc,lead:true});
      const layers=timeline(project.layers),path=layers[2];
      assert.equal(shot.hit,true);assert.ok(castImpact(project));
      near(Math.hypot(...shot.target),shot.radius,.0001);
      const gap=t=>Math.hypot(...positionAt(path,t).map((x,i)=>x-targetAt(shot,t)[i]));
      assert.ok(gap(shot.end-shot.flight*.01)>shot.radius);
      near(gap(shot.end),shot.radius,.0001);
      assert.deepEqual(positionAt(layers[0],0),positionAt(path,shot.launch));
      assert.deepEqual(parseProject(serializeProject(project)),project);
      near(layers[5].delay,shot.end);
    }
  }
});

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

test('Cast bindings survive renaming and small path edits in all languages',()=>{
  for(const element of Object.keys(elements)) {
    const p=buildShot({element}).project;
    for(const l of p.layers) {l.name='雪';l.group='Mixed';}
    assert.ok(castRig(p));
    assert.ok(castImpact(p));
    const isolated=structuredClone(p);
    for(const layer of isolated.layers.slice(5)) delete layer.trigger;
    assert.ok(!castImpact(isolated));
    assert.match(library([p]),/84\.0f, true, true, 0\.0f, 2, 3, 24\}/);
    assert.match(unityLibrary([p]),/84\.0f, true, true, 0\.0f, 2, 3, 24\)/);
    const edited=structuredClone(p);
    edited.layers[4].travel.toZ=1;
    assert.equal(castStatus(edited),'hit');
    assert.equal(castEventTime(edited,true),castEventTime(p,true));
    assert.equal(castEventTime(edited,false),castEventTime(p,false));
    const shifted=editProject(edited,{remove:[1]});
    assert.equal(castStatus(shifted),'hit');
    assert.deepEqual(castLayout(shifted),{core:1,anchors:1,trails:12});
    assert.match(library([shifted]),/true, true, 0\.0f, 1, 1, 12\}/);
    assert.match(unityLibrary([shifted]),/true, true, 0\.0f, 1, 1, 12\)/);
  }
  const source=textureFixture();
  assert.equal(castRig(source),false);
  assert.equal(castRig(buildShot({arc:0},source).project),true);
});

test('Resolve legacy casts without writing metadata and reject ambiguous or broken links',()=>{
  const p=buildShot().project;
  const legacy=structuredClone(p);
  for(const l of legacy.layers) delete l.castRole;
  const before=serializeProject(legacy);
  assert.equal(castStatus(legacy),'hit');
  assert.equal(serializeProject(legacy),before);
  legacy.layers[4].travel.toZ+=1;
  assert.equal(castStatus(legacy),'hit');
  legacy.layers[3].event='start';
  assert.equal(castStatus(legacy),null);
  assert.equal(castStatus(editProject(p,{remove:[1,3,4]})),'hit');
  assert.equal(castStatus(editProject(p,{remove:[0]})),'disconnected');
  assert.equal(castStatus(editProject(p,{remove:[2]})),'disconnected');
  assert.equal(castStatus({...p,duration:.5}),'outside');
  const miss=buildShot({lateral:90}).project;
  assert.equal(castStatus(miss),'launch');
  assert.equal(castEventTime(miss,true),null);
  for(const i of [0,2]) {
    const duplicate={...p,layers:[...p.layers,p.layers[i]]};
    assert.equal(castStatus(duplicate),'disconnected');
    assert.equal(castEventTime(duplicate,false),null);
  }
  const bad=structuredClone(p);
  bad.layers[1].castRole='bad';
  assert.throws(()=>validate(bad));
  bad.layers[1].castRole='charge';
  bad.layers[2].event='start';
  assert.equal(castStatus(bad),'disconnected');
  bad.layers[2].event='end';
  for(const layer of bad.layers.slice(5)) layer.enabled=false;
  assert.equal(castStatus(bad),'launch');
});

test('A reordered Cast keeps its impact links even when the impact comes first',()=>{
  const p=buildShot().project;
  const order=p.layers.map((_,i)=>i).reverse();
  const reversed=validate({...p,layers:order.map(i=>{
    const l=p.layers[i];
    return l.trigger>=0?{...l,trigger:order.indexOf(l.trigger)}:l;
  })});
  assert.equal(castLayout(reversed).core,order.indexOf(2));
  assert.equal(castStatus(reversed),'hit');
  assert.equal(castEventTime(reversed,true),castEventTime(p,true));
});

test('Cast bindings stay local across AI edits and do not hijack parts or nested impacts',()=>{
  const p=buildShot().project;
  const candidate=JSON.parse(requestText('Tint the projectile',p)).currentProject;
  assert.ok(candidate.layers.every(l=>!l.castRole));
  assert.equal(castStatus(mergeEdit(p,candidate,[2])),'hit');
  assert.ok(localPart('nested',p).layers.every(l=>!l.castRole));
  const next=buildShot({},p).project;
  assert.equal(castStatus(next),'hit');
  assert.ok(next.layers.slice(5).every(l=>!l.castRole));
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
