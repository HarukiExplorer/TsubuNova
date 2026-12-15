import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {archive,entries,unityLibrary} from '../lib/export.mjs';
import {lookDefaults,parseProject} from '../web/project.mjs';
import {makeLayer,presets} from '../web/presets.mjs';

const bloom=parseProject(readFileSync(new URL('../examples/AstralBloom.tsubunova.json',import.meta.url),'utf8'));
const prefix='addons/tsubunova/';

test('Godot ZIP is a complete project and a copyable C# scene, with references inside the package',()=>{
  const projects=[bloom,...presets];
  const data=entries(projects,'godot');
  assert.equal(data.get(prefix+'TsubuNovaLibrary.cs').toString(),unityLibrary(projects));
  assert.ok(data.has(prefix+'LICENSE.txt'));
  assert.match(data.get('project.godot').toString(),/run\/main_scene="res:\/\/Preview.tscn"/);
  assert.match(data.get('TsubuNovaPreview.csproj').toString(),/Godot.NET.Sdk\/4\.8\.0/);
  for(const [name,bytes] of data) {
    assert.doesNotMatch(name,/^Assets\/|\.uplugin$/);
    if(name.endsWith('.cs')) assert.doesNotMatch(bytes.toString(),/using UnityEngine/);
    if(!name.endsWith('.tscn')) continue;
    for(const [,target] of bytes.toString().matchAll(/path="res:\/\/([^"]+)"/g)) {
      assert.ok(data.has(target),target);
      if(name.startsWith(prefix)) assert.ok(target.startsWith(prefix),target);
    }
  }
  projects.forEach((p,i)=>assert.deepEqual(parseProject(data.get('Projects/'+i+'.tsubunova.json').toString()),p));
  const shader=data.get(prefix+'TsubuNova.gdshader').toString();
  assert.match(shader,/shader_type spatial/);
  assert.match(shader,/fxv10=/);
  assert.doesNotMatch(shader,/GENERATED SURFACES|#define TSUBUNOVA_REFRACTION/);
  assert.deepEqual(archive(projects,'godot'),archive(projects,'godot'));
});

test('Godot export includes validated numeric data only in the compiled assets',()=>{
  const project=structuredClone(bloom);
  project.name='Clip "<outside>"';
  project.layers[0].name='body }; INJECTED';
  for(const [path,buf] of entries([project],'godot')) {
    if(!path.startsWith('Projects/')&&path!=='README.txt')
      assert.doesNotMatch(buf.toString(),/INJECTED|outside>/);
  }
  project.span=Infinity;
  assert.throws(()=>entries([project],'godot'));
});

test('Godot only allocates a screen texture for refraction and bakes gas at the right index',()=>{
  const p={...presets[0],duration:.5,look:{...lookDefaults},layers:[
    makeLayer('Mist','volume','#ffe599','#ed612c',{count:160,size:19,life:.5,radius:0,height:12}),
    makeLayer('Lens','horizon','#efa127','#704024',{count:1,life:.5})
  ]};
  const data=entries([bloom,p],'godot');
  assert.ok(!data.has(prefix+'Volume0.bytes'));
  assert.equal(data.get(prefix+'Volume1.bytes').toString('ascii',0,4),'FLX2');
  assert.match(data.get(prefix+'TsubuNova.gdshader').toString(),/^#define TSUBUNOVA_REFRACTION/);
  p.look.quality='legacy';
  p.layers[1].enabled=false;
  const simple=entries([p],'godot');
  assert.ok(!simple.has(prefix+'Volume0.bytes'));
  assert.doesNotMatch(simple.get(prefix+'TsubuNova.gdshader').toString(),/#define TSUBUNOVA_REFRACTION/);
});
