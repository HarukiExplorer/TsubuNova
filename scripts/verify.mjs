import { compile } from './build.mjs';
import { mkdirSync,writeFileSync,readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { strict as assert } from 'node:assert';
import { skillSample } from '../web/skill-samples.mjs';
import { library,unityLibrary,exportPackage } from '../lib/export.mjs';
import { presets,makeLayer } from '../web/presets.mjs';
import { parseProject } from '../web/project.mjs';
import {packMesh} from '../web/geometry.mjs';
import { kernel } from '../web/renderer.mjs';

import {rockStarter,shaderPlan} from '../web/shader.mjs';
import {editProject} from '../web/edit-commands.mjs';
import {addContact} from '../web/contact.mjs';
import {buildShot} from '../web/action.mjs';
import {materialStudy} from '../web/materials.mjs';
import {composeParts} from '../web/parts.mjs';
import {beamFixture,colliderFixture,forceFixture,spatialFixture,textureFixture} from '../test/fixtures.mjs';
const ore=spatialFixture();
ore.layers[1].shader=rockStarter;
const hidden=structuredClone(presets[0]);
hidden.layers[0].enabled=false;
const examples=['AstralBloom','AzureHelix','Stone'].map(name=>parseProject(readFileSync('examples/'+name+'.tsubunova.json','utf8')));
// Exercise inactive mesh slots, alternate axes, both shock shaders and
// the explicit plane alongside a ribbon on all three runtime backends.
const profiles={...presets[0],layers:[
  makeLayer('Lens','wave','#ffbd58','#c64116',{shape:'mist',delay:.2}),
  makeLayer('Front','wave','#74c8ff','#7744ff',{depth:.81}),
  {...examples[0].layers[0],surface:'shell',shape:'shard',depth:.76,turns:-.4,delay:.5},
  {...examples[0].layers[1],surface:'plane',shape:'mist'},
  presets[0].layers[0]
]};
const grids=structuredClone(profiles);
grids.lod={start:1,end:8};
grids.layers[0].tessellation='medium';
grids.layers[1].tessellation='low';
grids.layers[2].tessellation='auto';
grids.layers.push({...grids.layers[2],name:'Fold',surface:'petals',tessellation:'compact'});
const bezier=structuredClone(profiles);
bezier.layers[0].keys=[
  {channel:'scale',at:0,value:0,ease:'bezier',handles:[38,10,64,95]},
  {channel:'scale',at:1,value:1,ease:'linear'},
  {channel:'progress',at:0,value:0,ease:'bezier',handles:[21,91,44,100]},
  {channel:'progress',at:1,value:1,ease:'linear'}
];
const illuminated=spatialFixture();
illuminated.name='Moving light';
illuminated.look.rig={azimuth:-72,elevation:18,point:1.8,pulse:1.1,x:-22,y:35,z:52,reach:200};
illuminated.layers.push(makeLayer('Chips','debris','#ffa65c','#843c14',{count:5,gravity:-360}));
const imported=structuredClone(ore);
imported.name='Faceted prism';
imported.layers[1].mesh=packMesh([[0,0,1],[.8,.6,0],[-.8,.6,0],[0,-1,.1]],
  [0,1,2,0,2,3,0,3,1,1,3,2]);
const solid=structuredClone(imported);
delete solid.layers[1].shader;
solid.look.rig=illuminated.look.rig;
const projects=[textureFixture(),buildShot({element:'storm'}).project,textureFixture("plane"),textureFixture("petals"),imported,solid,ore,...presets,...examples,profiles,grids,bezier,hidden,beamFixture(),forceFixture(),colliderFixture(),illuminated,{...forceFixture(),lod:{start:3,end:27}}];
for(const surface of ['shell','petals','plane']) {
  const rim=materialStudy('corona');rim.name+=' '+surface;
  Object.assign(rim.layers[0],{surface,depth:.8});
  projects.push(rim);
}
for(const [surface,mirror] of [['petals',true],['plane',false]]) {
  const painted=textureFixture(surface);
  painted.name='Moving '+surface;
  painted.layers[0].flow={tiles:3,u:-4,v:2,ripple:.87,mirror};
  if(mirror) {
    painted.layers[0].travel={x:-18,y:6,z:23,toX:56,toY:3,toZ:-30,lift:65};
    painted.layers[0].pose={x:4,y:12,z:4,rx:11,ry:5,rz:31,scale:1.25};
  }
  projects.push(painted);
}
const stampSource=buildShot().project;
const stamp=addContact(stampSource,{style:'heat',index:2,time:.9});
stamp.name='Thermal wake';
projects.push(stamp);
const gathering=buildShot({charge:1.4}).project;
gathering.name='Orbital charge';
Object.assign(gathering.layers[1],{motion:'gather',height:76,gravity:-21,spread:.85});
projects.push(gathering);
const curved=buildShot().project;
Object.assign(curved.layers[2].travel,{outY:65,inX:8,inY:-42,inZ:22});
const tube=beamFixture();
tube.name='Cubic beam';
tube.layers[0].travel={x:-100,y:0,z:10,toX:95,toY:6,toZ:15,lift:13,outY:90,inY:-80,inZ:34};
const placed=spatialFixture(),posedArt=textureFixture(),posedMesh=structuredClone(imported);
const pose={x:52,y:-8,z:24,rx:20,ry:-7,rz:43,scale:1.1};
for(const p of [placed,posedArt,posedMesh]) {
  for(const l of p.layers) if(l.event!=='follow') l.pose=pose;
}
tube.layers[0].pose=pose;
projects.push(curved,tube,placed,posedArt,posedMesh);
projects.push(composeParts([{id:'silver-fang'}],{name:'Steel sweep'}),
  composeParts([{id:'sun-combo'}],{name:'Triple sweep'}));
projects.push({...buildShot({drift:-57,lateral:12,lead:true}).project,name:'Crossing sweep'});
const shifted=editProject(projects[1],{remove:[1]});
shifted.layers[3].travel.toZ+=1;
projects.push(shifted);
projects[1].effectId='chain_arc-01';
projects[1].markers=[{name:'A',time:.1,cue:{id:'charge',end:.4,loop:true}},
  {name:'B',time:.5,cue:{id:'release',end:1.25,loop:false}},
  {name:'C',time:.4,cue:{id:'splash',end:.7,loop:false}}];
projects[1].skill={seconds:2,intensity:2,radius:1.25,volume:.8,routes:{
  charge:'charge',release:'release',hit:'splash',guard:'release',ground:'splash',cancel:'splash'
}};
const exe=resolve('.build/compare'+(process.platform==='win32'?'.exe':''));
mkdirSync('.build',{recursive:true});
writeFileSync('.build/TsubuNovaLibrary.h',library(projects));
// Match the separate multiply and add operations in the preview Wasm.
// Limit this to the reference executable so engine builds keep their own flags.
compile(['-ffp-contract=off','-I.build','test/compare.cpp','-o',exe]);
execFileSync(exe);
const native=readFileSync('.build/native.bin');
const cpp=new Float32Array(native.buffer,native.byteOffset,native.length/4);
// Materials read the packed style from one vertex per primitive. Check all
// four corners so both triangles agree regardless of the provoking vertex.
function verifyStyle(values) {
  assert.equal(values.length%40,0);
  for(let i=9;i<values.length;i+=40) {
    const style=values[i];
    if(style!==values[i+10]||style!==values[i+20]||style!==values[i+30])
      throw Error('Inconsistent style on quad '+Math.floor(i/40));
  }
}
verifyStyle(cpp);
const wasm=await kernel(readFileSync('web/tsubunova.wasm'));
const sharedPlan=shaderPlan(projects);
let offset=0,peak=0;
for(const p of projects) {
  wasm.set(p,sharedPlan);
  for(const t of [0,.125,.47,.75,.93,1.5,2.6,3.44,3.82,4.52,5.32]) {
    const frame=wasm.frame(p.seed,t,{right:[1,0,0],up:[0,-.6,.8],distance:t*8});
    verifyStyle(frame);
    for(const v of frame) {
      const d=Math.abs(v-cpp[offset++]);
      assert.ok(d<.005,'Native mismatch at '+p.name+' '+t+'s #'+offset+' Δ='+d);
      peak=Math.max(peak,d);
    }
  }
}
let extra=0;
for(const shot of [projects[1],shifted]) {
  wasm.set(shot,sharedPlan);
  for(const target of [[40,315,143],[-165,174,-75],[0,0,245],[0,0,0]]) for(const time of [.25,.65,.95,1.2,1.5]) {
    const frame=wasm.frame(shot.seed,time,{right:[1,0,0],up:[0,-.6,.8],placement:{target,radius:1.5}});
    for(const value of frame) {
      const delta=Math.abs(value-cpp[offset+extra++]);
      if(!(delta<.005)) throw Error('Aimed Cast differs at '+target+' '+time+' s by '+delta);
    }
  }
}
assert.equal(offset+extra,cpp.length);
assert.ok(cpp.subarray(offset).every(Number.isFinite));
console.log('Retargeted Cast in four directions:',extra/10,'vertices');
console.log('Native C++ / Wasm:',offset/10,'vertices. Maximum absolute difference:',peak);

if(process.platform==='win32') {
  const skill=skillSample('thunder-lance');
  skill.skill.routes.guard='ground';
  const {files}=exportPackage([presets[0],skill],'unity',undefined,undefined,{gameAudio:{mode:'stereo'}});
  const sources=['TsubuNovaCueMap','TsubuNovaSkillRuntime','TsubuNovaLibrary'].map(name=>{
    const path=resolve('.build/pool-'+name+'.cs');
    writeFileSync(path,files.get('Assets/TsubuNova/'+name+'.cs'));
    return path;
  });
  execFileSync(resolve(process.env.SystemRoot,'Microsoft.NET/Framework64/v4.0.30319/csc.exe'),[
    '/nologo','/optimize+','/platform:x64','/out:'+resolve('.build/skill-pool.exe'),resolve('test/skill-pool.cs'),
    resolve('unity/TsubuNovaSimulation.cs'),resolve('unity/TsubuNovaSpatial.cs'),...sources
  ],{stdio:'inherit'});
  execFileSync(resolve('.build/skill-pool.exe'),[],{stdio:'inherit'});
  writeFileSync('.build/TsubuNovaLibrary.cs',unityLibrary(projects));
  execFileSync(resolve(process.env.SystemRoot,'Microsoft.NET/Framework64/v4.0.30319/csc.exe'),[
    '/nologo','/optimize+','/platform:x64','/out:'+resolve('.build/compare-cs.exe'),resolve('test/compare.cs'),
    resolve('unity/TsubuNovaSimulation.cs'),resolve('unity/TsubuNovaSpatial.cs'),resolve('.build/TsubuNovaLibrary.cs')
  ],{stdio:'inherit'});
  execFileSync(resolve('.build/compare-cs.exe'));
  const managed=readFileSync('.build/managed.bin');
  const cs=new Float32Array(managed.buffer,managed.byteOffset,managed.length/4);
  assert.equal(cs.length,cpp.length);
  verifyStyle(cs);
  let max=0;
  for(let i=0;i<cs.length;i++) max=Math.max(max,Math.abs(cs[i]-cpp[i]));
  console.log('Unity C# simulation / native C++:',cs.length/10,'vertices. Maximum absolute difference:',max);
  assert.ok(max<.005);
}

const {bakeVolume}=await import('../lib/bake.mjs');
const volume=resolve('.build/bake'+(process.platform==='win32'?'.exe':''));
compile(['test/volume.cpp','-o',volume]);
const field=resolve('.build/verify-volume.bytes');
const gas=spatialFixture();
if(process.platform==='win32') execFileSync(resolve(process.env.SystemRoot,'Microsoft.NET/Framework64/v4.0.30319/csc.exe'),[
  '/nologo','/optimize+','/platform:x64','/out:'+resolve('.build/bake-cs.exe'),resolve('test/volume.cs'),
  resolve('unity/TsubuNovaSimulation.cs'),resolve('unity/TsubuNovaSpatial.cs'),resolve('unity/TsubuNovaBake.cs')
],{stdio:'inherit'});
for(const n of [32,64]) {
  const bytes=bakeVolume(gas,{n,fps:4});
  writeFileSync(field,bytes);
  const native=execFileSync(volume,[field],{encoding:'utf8'}).trim();
  if(process.platform==='win32') {
    const managed=execFileSync(resolve('.build/bake-cs.exe'),[field],{encoding:'utf8'}).trim();
    assert.equal(managed,native);
  }
  console.log('Verified FLX2 cache, '+n+'³, '+bytes.length+' bytes');
}

await import('./verify-live.mjs');
