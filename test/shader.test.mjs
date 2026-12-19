import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {compileShader,interpreter,shaderPlan,shaderSource,starter} from '../web/shader.mjs';
import {kernel,camera,referenceFrame} from '../web/renderer.mjs';
import {parseProject,validate,handoff,requireShader,quadCount} from '../web/project.mjs';
import {entries} from '../lib/export.mjs';
import {presets} from '../web/presets.mjs';

const bloom=parseProject(readFileSync(new URL('../examples/AstralBloom.tsubunova.json',import.meta.url),'utf8'));
const wasm=readFileSync(new URL('../web/tsubunova.wasm',import.meta.url));
test('Shader math uses scalar precedence, phase and guarded functions',()=>{
  const fn=interpreter(compileShader('float d = 1+2*3; return vec4(d, t*red, length(3,4), smoothstep(1,0,0.5));'),{});
  assert.deepEqual([...fn(.3,.2,.5,2,.5,1,1)],[14,.5,10,.5]);
  const edge=interpreter(compileShader('return vec4(1/0, sqrt(-2), log(0), 5);'),{});
  assert.deepEqual([...edge(0,0,0,1,1,1,1)],[16,0,0,1]);
  const fn2=interpreter(compileShader('return vec4(mod(-2,3),fract(-1.5),mix(1,3,.5),step(.4,.4));'),{});
  assert.deepEqual([...fn2(0,0,0,1,1,1,1)],[1,.5,2,1]);
});
test('Shader parser rejects invalid syntax, external source and unbounded work with location',()=>{
  const ok='return vec4(x,y,r,t);';
  for(const s of [ok+' #include "file"',ok+' x', 'return vec4(1,2,3);','float a = 1;'+ok,
    'while(1) {}'+ok,'return vec4(eval(t),0,0,0);','return vec4(1e999,0,0,0);',
    'float v = '+'sin('.repeat(32)+'x'+')'.repeat(32)+';'+ok,
    'float v = '+'1+'.repeat(200)+'1;'+ok,'float v = '+'fbm(x,y)+'.repeat(14)+'1;'+ok])
    assert.throws(()=>compileShader(s),/Line [0-9]+, column [0-9]+/);
  assert.throws(()=>compileShader(' '.repeat(3072)+ok),/3,072/);
  assert.throws(()=>compileShader('float k=x;\nreturn vec4(k,unknown,0,0);'),/Line 2/);
  const safe=shaderSource([compileShader('// private_comment\nfloat private_variable=1; '+ok)],true);
  assert.doesNotMatch(safe,/private/);
  assert.match(safe,/vec4/);
});
test('Custom layers survive a JSON round trip and cap their shader budget',()=>{
  assert.equal(requireShader(bloom,true),bloom);
  const simple={...presets[0],layers:presets[0].layers.filter(l=>!l.shader)};
  assert.ok(simple.layers.length);
  assert.throws(()=>requireShader(simple,true),/shader/);
  assert.match(handoff('月',null,true),/at least one original/);
  const p=structuredClone(bloom);
  p.layers[0].trail=.1;assert.throws(()=>validate(p),/trail/);
  p.layers[0].trail=0;p.layers[0].shader='';assert.throws(()=>validate(p),/expression/);
  p.layers=Array.from({length:9},(_,i)=>({...p.layers[0],shader:'return vec4('+i+',0,0,0);'}));
  assert.throws(()=>validate(p),/8 distinct/);
  p.layers.forEach(l=>l.shader=starter);
  assert.equal(shaderPlan([validate(p)]).programs.length,1);
});
test('Runtime samples different phases and consistently maps multiple shader layers',async()=>{
  const sim=await kernel(wasm);
  sim.set(bloom);
  const cam=camera({yaw:0,pitch:0,zoom:1,ortho:true},bloom,144,144);
  const render=t=>{
    const vertices=sim.frame(bloom.seed,t,cam);
    assert.equal(Math.floor(vertices[9]),16);
    assert.equal(Math.floor(vertices[40*quadCount(bloom.layers[0])+9]),17);
    return referenceFrame(vertices,cam,144,144,sim);
  };
  const a=render(.5);
  assert.ok(a.some(v=>v>175));
  assert.deepEqual(a,render(.5));
  assert.notDeepEqual(a,render(2.5));
});
test('Both archives compile distinct slots across projects and avoid stale material references',()=>{
  const other=structuredClone(bloom);
  other.layers[0].shader=starter;
  const projects=[bloom,other];
  const ue=entries(projects),unity=entries(projects,'unity');
  const read=(zip,suffix)=>[...zip].find(([name])=>name.endsWith(suffix))[1].toString();
  const mat=read(ue,'README.txt').match(/M_TsubuNovaOptics_[0-9a-f]+/)[0];
  assert.ok(read(ue,'TsubuNovaEffectActor.cpp').includes(mat));
  const editor=read(ue,'TsubuNovaEditor.cpp');
  assert.ok(editor.includes(mat));
  assert.ok(editor.includes('float tnKind=floor(TsubuNovaInfo.y+.5)'));
  assert.ok(editor.includes('if(tnKind>=62.)'));
  assert.ok(editor.includes('floor(Params0.y+.5)!=8.'));
  assert.ok(!editor.includes('if(TsubuNovaInfo.y>=62.)'));
  // In 5.8 the logging macro can expand to multiple statements.
  assert.doesNotMatch(editor,/\b(?:if\s*\([^\n]*\)|else)\s*UE_LOG\(/);
  assert.ok(!read(entries([other]),'README.txt').includes(mat));
  const hlsl=read(unity,'TsubuNovaOptics.cginc');
  const reconstructed=read(ue,'TsubuNovaOptics.inl').trim().split('\n').map(l=>JSON.parse(l.slice(0,-1))).join('');
  assert.equal(reconstructed.trim(),hlsl.trim());
  assert.match(hlsl,/kind<19\.0/);
  const slot=shaderPlan([bloom]).programs.length;
  assert.ok(read(ue,'TsubuNovaLibrary.h').includes('Motion(16), Shape('+slot+')'));
  assert.ok(read(unity,'TsubuNovaLibrary.cs').includes('new Layer(16, '+slot+', 1,'));
  assert.deepEqual(parseProject(read(ue,'1.tsubunova.json')),other);
});

test('Procedural rock materials keep their coordinates on the spinning solid and use consistent shader slots',async()=>{
  const p=parseProject(readFileSync(new URL('../examples/Stone.tsubunova.json',import.meta.url),'utf8'));
  const l=p.layers[0];
  const core=await kernel(wasm);
  assert.equal(requireShader(p,true),p);
  assert.throws(()=>compileShader(l.shader),/Invalid variable|Unsupported expression/);
  const capture=(q,yaw,t)=>{
    core.set(q);
    const cam=camera({yaw,pitch:.23,zoom:1,ortho:true},q,192,192);
    const mesh=core.frame(q.seed,t,cam);
    assert.equal(cam.rockQuads,1536);
    const local=[],world=[];
    for(let j=0;j<mesh.length;j+=10) {
      local.push([mesh[j+3],mesh[j+4],mesh[j+5]].join(' '));
      world.push([mesh[j],mesh[j+1],mesh[j+2]].join(' '));
    }
    return {world:world.sort(),local:local.sort(),pixels:referenceFrame(mesh,cam,192,192,core)};
  };
  const a=capture(p,.2,.75),b=capture(p,.2,1.7),c=capture(p,2.87,.75);
  assert.deepEqual(a.local,b.local);
  assert.deepEqual(a.local,c.local);
  assert.notDeepEqual(a.world,b.world);
  assert.deepEqual(a.world,c.world);
  assert.notDeepEqual(a.pixels,c.pixels);
  const warm={...p,layers:[{...l,color:'#ff2000',endColor:'#e8a300'}]};
  assert.notDeepEqual(capture(warm,.2,.75).pixels,a.pixels);
  const plan=shaderPlan([bloom,p,warm]);
  assert.equal(plan.programs.filter(x=>x.rock).length,2);
  assert.match(shaderSource(plan.programs,true),/fxv10=red\*4\.0-2\.0/);
  assert.match(shaderSource(plan.programs),/fxv3=lerp/);
  assert.ok(!shaderSource(plan.programs).includes('float grain'));
  const rock=plan.programs.find(x=>x.rock);
  const shade=interpreter(rock,core.native);
  assert.equal(shade(.22,.7,.5,1,.45,.75,.6)[3],1);
  const ue=entries([bloom,p,warm]),unity=entries([bloom,p,warm],'unity');
  const rockSlot=128+shaderPlan([bloom]).programs.length;
  assert.ok(ue.get('TsubuNova/Source/TsubuNova/Private/TsubuNovaLibrary.h').toString().includes('Motion(17), Shape('+rockSlot+')'));
  assert.ok(unity.get('Assets/TsubuNova/TsubuNovaLibrary.cs').toString().includes('new Layer(17, '+(rockSlot+1)+', 1,'));
  assert.ok(ue.get('Meshes/1-Rock-0.obj').length>10000);
});

test('The shader in the authoring guide compiles and stays within budget',()=>{
  const guide=readFileSync(new URL('../docs/authoring.md',import.meta.url),'utf8');
  const code=guide.split('```glsl')[1].split('```')[0].trim();
  const {ops}=compileShader(code);
  assert.ok(ops.length>0&&ops.length<=256);
});
