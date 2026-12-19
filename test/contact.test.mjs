import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {entries} from '../lib/export.mjs';
import {makeLayer} from '../web/presets.mjs';
import {camera,kernel,referenceFrame} from '../web/renderer.mjs';
import {lookDefaults,validate,requestText} from '../web/project.mjs';
import {mergeEdit} from '../web/editing.mjs';

const core=await kernel(readFileSync(new URL('../web/tsubunova.wasm',import.meta.url)));
const scene=(contactFade=0,highlightColor=0)=>validate({
  version:1,name:'Plasma contact',duration:2,loop:false,seed:52,focus:0,span:130,
  look:{...lookDefaults,contactFade,highlightColor},
  layers:[
    makeLayer('Stone','rock','#ee8844','#734536',{radius:0,height:0,size:24,count:1,life:2,offset:0,glow:.05}),
    makeLayer('Glints','nova','#ff7733','#ff4211',{radius:56,height:50,count:260,life:1.5,size:8,offset:0,glow:1.6})
  ]
});
function frame(p,ortho=false) {
  const cam=camera({yaw:.42,pitch:.2,zoom:1,ortho},p,240,144);
  core.set(p);
  return referenceFrame(core.frame(p.seed,.45,cam),cam,144,240,core,true);
}
const sum=bytes=>bytes.reduce((v,k,i)=>v+(i%4===3?0:k),0);
test('intersection fade uses linear separation in both projections and leaves isolated sparks alone',()=>{
  for(const ortho of [false,true]) {
    const p=scene(),solid=frame(p,ortho);
    delete p.look.contactFade;delete p.look.highlightColor;
    assert.deepEqual(frame(p,ortho),solid);
    const medium=frame(scene(8),ortho),soft=frame(scene(40),ortho);
    assert.ok(sum(soft)<sum(medium)&&sum(medium)<sum(solid));
    p.layers.shift();
    const alone=frame(p,ortho);p.look.contactFade=40;
    assert.deepEqual(frame(p,ortho),alone);
  }
});
test('local highlight and intersection settings survive an edit and are bounded',()=>{
  const p=scene(12,.75),next=scene();
  delete next.look.contactFade;delete next.look.highlightColor;
  assert.deepEqual(mergeEdit(p,next).look,p.look);
  assert.doesNotMatch(requestText('edit',p),/highlightColor|contactFade/);
  assert.throws(()=>scene(-1));
  assert.throws(()=>scene(101));
  assert.throws(()=>scene(1,1.1));
  const bright=scene(),graded=scene(0,1);
  assert.ok(sum(frame(graded))<sum(frame(bright)));
});
test('the engine bundles propagate the correct contact distance to each shader',()=>{
  const read=(map,name)=>[...map].find(([key])=>key.endsWith('/'+name))[1].toString();
  const godot=entries([scene(12)],'godot'),ue=entries([scene(12)],'unreal');
  const spatial=read(godot,'TsubuNova.gdshader');
  assert.match(spatial,/^#define TSUBUNOVA_DEPTH/m);
  assert.match(spatial,/varying flat float tsubu_style;/);
  assert.match(spatial,/tsubu_style = UV2\.y;/);
  assert.match(spatial,/tsubu_style >= 62\.0/);
  assert.doesNotMatch(spatial.split('void fragment()')[1],/UV2\.y/);
  assert.doesNotMatch(read(entries([scene()],'godot'),'TsubuNova.gdshader'),/^#define TSUBUNOVA_DEPTH/m);
  assert.match(read(ue,'TsubuNovaEditor.cpp'),/UMaterialExpressionDepthFade/);
  assert.match(read(ue,'TsubuNovaEffectActor.cpp'),/Effect\.ContactFadeCm/);
  for(const pipeline of ['builtin','urp','hdrp']) {
    const data=entries([scene(12)],'unity',{pipeline});
    const shader=read(data,'TsubuNovaParticle.shader');
    assert.match(shader,/_TsubuNovaContact/);
    assert.match(shader,/nointerpolation float style : TEXCOORD4;/);
    assert.match(shader,/\.style\s*=\s*\w+\.info\.y;/);
    assert.match(shader,/i\.style>=62\./);
    assert.doesNotMatch(shader,/i\.info\.y/);
    assert.match(shader,/SAMPLE_DEPTH_TEXTURE_PROJ|SampleSceneDepth|LoadCameraDepth/);
    assert.match(read(data,'TsubuNovaEffect.cs'),/clip\.ContactFadeCm\*\.01f/);
    assert.match(read(data,'TsubuNovaLibrary.cs'),/12(?:\.0*)?f\)/);
  }
});
