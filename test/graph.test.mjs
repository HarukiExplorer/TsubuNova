import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {presets,makeLayer} from '../web/presets.mjs';
import {kernel,camera} from '../web/renderer.mjs';
import {compileShader,interpreter,starter,volumeStarter,rockStarter,shaderPlan,injectShaders,browserShader} from '../web/shader.mjs';
import {patterns,examples,readGraph,graphSource,output,connect,addNode,removeNode,
  graphOrder,graphLayout,nodeHeight,nodeWidth} from '../web/graph.mjs';
import {listParts,composeParts} from '../web/parts.mjs';
import {entries} from '../lib/export.mjs';

const {native}=await kernel(readFileSync(new URL('../web/tsubunova.wasm',import.meta.url)));
function equivalent(src,mode) {
  const graph=readGraph(src,mode),compiled=graphSource(graph);
  const roundtrip=graphSource(readGraph(compiled,mode));
  assert.equal(roundtrip,compiled);
  const a=interpreter(compileShader(src,mode),native);
  const b=interpreter(compileShader(compiled,mode),native);
  for(let i=0;i<60;i++) {
    const point=[Math.sin(i*.7)*.9,Math.cos(i*.91),i/60,.91,.97,.68,.3,Math.sin(i*.26),.88,.71];
    assert.deepEqual(a(...point),b(...point),src);
  }
  const rects=[],layout=graphLayout(graph);
  for(const n of graph.nodes) {
    const {x,y}=layout.get(n.name),h=nodeHeight(n);
    assert.ok(Number.isFinite(x)&&Number.isFinite(y));
    for(const prev of rects)
      assert.ok(Math.abs(x-prev.x)>=nodeWidth||y>=prev.y+prev.h||prev.y>=y+h);
    rects.push({x,y,h});
  }
}

test('the node editor preserves sampled colors and alpha across the bundled shader library',()=>{
  const dir=new URL('../examples/',import.meta.url);
  const clips=readdirSync(dir).filter(f=>f.endsWith('.tsubunova.json')).map(f=>JSON.parse(readFileSync(new URL(f,dir))));
  const all=[...clips,...presets,...listParts().map(p=>composeParts([{id:p.id}]))];
  const done=new Set();
  for(const effect of all) for(const l of effect.layers) {
    const key=l.motion+'|'+l.shader;
    if(!l.shader||done.has(key)) continue;
    equivalent(l.shader,l.motion);done.add(key);
  }
  assert.ok(done.size>8);
  equivalent(starter,'shader');equivalent(volumeStarter,'volume');equivalent(rockStarter,'rock');
  equivalent('// Old z alias\nlet z=-1e-2; outR=z*x;return float4(mix(red,outR,t),-z,clamp(t,0,1),.75);','shader');
});

test('all node types can extend any starter without changing its disconnected result',()=>{
  for(const [mode,group] of Object.entries(examples)) for(const src of Object.values(group)) {
    equivalent(src,mode);
    for(const pattern of Object.keys(patterns)) {
      const g=readGraph(src,mode),id=addNode(g,pattern);
      assert.ok(!graphOrder(g).used.has(id));
      const modified=graphSource(g);equivalent(modified,mode);
      const point=[-.2,.5,.6,1,.87,.4,.6,.92,.5,.9];
      const run=text=>interpreter(compileShader(text,mode),native)(...point);
      assert.deepEqual(run(src),run(modified));
      connect(g,output,0,id);
      assert.ok(graphOrder(g).used.has(id));
      compileShader(graphSource(g),mode);
      removeNode(g,id);assert.equal(g.nodes.at(-1).inputs[0],0);
    }
  }
});

test('connections order dependencies and reject loops, non-finite numbers and missing inputs atomically',()=>{
  const g=readGraph('return vec4(red,green,blue,0);');
  const a=addNode(g,'product'),b=addNode(g,'pulse');
  connect(g,a,0,b);connect(g,a,1,1.5);connect(g,output,0,a);
  const before=graphSource(g);
  assert.ok(before.indexOf('float '+b)<before.indexOf('float '+a));
  assert.match(before,/pulse\*1\.5/);
  for(const invalid of [a,b,'missing','heat',output,'1;',1e6,1e-9,NaN,null,{}])
    assert.throws(()=>connect(g,b,0,invalid));
  assert.throws(()=>connect(g,a,-1,1));assert.throws(()=>connect(g,output,4,0));
  assert.throws(()=>removeNode(g,output));
  assert.throws(()=>addNode(g,'constructor'));
  assert.equal(graphSource(g),before);
  assert.throws(()=>readGraph('return vec4(unknown,0,0,0);'));
  for(let i=0;i<14;i++) addNode(g,'cloud');
  assert.throws(()=>graphSource(g));
});

test('a single preview keeps original layer indices without compiling hidden materials',async()=>{
  const core=await kernel(readFileSync(new URL('../web/tsubunova.wasm',import.meta.url)));
  const p=JSON.parse(readFileSync(new URL('../examples/AuroraWeave.tsubunova.json',import.meta.url)));
  const hidden=makeLayer('Mist','volume','#ffef9b','#d54b18',{enabled:false,count:16,life:1,shader:volumeStarter});
  p.layers=[hidden,...p.layers.map((l,i)=>({...l,enabled:i===1}))];
  const layer=p.layers[2];
  assert.ok(layer.shader);
  const plan=shaderPlan([{...p,layers:[layer]}]);
  core.set(p,plan);
  const view=camera({yaw:1,pitch:.42,zoom:1,ortho:false},p,400,400);
  const vertices=core.frame(p.seed,1.2,view);
  assert.ok(vertices.length>0);
  assert.equal(view.programs.length,1);
  assert.equal(view.programs[0].src,layer.shader);
  assert.equal(view.gas.length,0);
});

test('browser coefficients update without changing shader code or game exports',()=>{
  const p=JSON.parse(readFileSync(new URL('../examples/AuroraWeave.tsubunova.json',import.meta.url)));
  const wrapper='#version 300 es\nprecision highp float;\nvec4 fxSurface(){}';
  const prepare=()=>shaderPlan([p]).programs;
  const programs=prepare(),plain=injectShaders(wrapper,programs,true);
  const initial=browserShader(wrapper,programs,208);
  assert.match(initial.source,/^#version 300 es\nuniform highp vec4 novaValues\[/);
  assert.equal(initial.values.length%4,0);
  const vectors=initial.values.length/4;
  assert.ok(vectors>1);
  assert.deepEqual(browserShader(wrapper,programs,vectors-1),{source:plain});
  assert.deepEqual(browserShader(wrapper,[],208),{source:wrapper});
  // Substituting packed uniform values must recover the original registers,
  // including every color channel and every scalar literal at float precision.
  const floats=s=>s.replace(/\b\d+\.\d+(?:e[+-]?\d+)?|\b\d+e[+-]?\d+/gi,x=>String(Math.fround(x)));
  const unpack=({source,values})=>source.replace(/^uniform highp vec4 novaValues\[\d+\];\n/m,'')
    .replace(/novaValues\[(\d+)\]\.([xyzw])/g,(_,i,k)=>String(values[i*4+'xyzw'.indexOf(k)]));
  assert.equal(floats(unpack(initial)),floats(plain));
  p.layers[0].shader=p.layers[0].shader.replace('0.49','0.22');
  const updated=browserShader(wrapper,prepare(),vectors);
  assert.equal(updated.source,initial.source);
  assert.equal(updated.values.filter((x,i)=>x!==initial.values[i]).length,1);
  p.layers[0].color='#12ab32';
  const recolored=browserShader(wrapper,prepare(),vectors);
  assert.equal(recolored.source,initial.source);
  assert.notDeepEqual(recolored.values,updated.values);
  assert.equal(floats(unpack(recolored)),floats(injectShaders(wrapper,prepare(),true)));
  assert.doesNotMatch(injectShaders(wrapper,prepare()),/novaValues/);
  p.layers[0].shader=p.layers[0].shader.replace('sin(tide)','cos(tide)');
  assert.notEqual(browserShader(wrapper,prepare(),208).source,initial.source);
});

test('node-authored shaders use the existing game export path',()=>{
  const p=JSON.parse(readFileSync(new URL('../examples/AstralBloom.tsubunova.json',import.meta.url)));
  const layer=p.layers.find(l=>l.motion==='shader');
  const g=readGraph(examples.shader.pulse);
  const id=addNode(g,'bands');
  connect(g,'intensity',0,id);
  layer.shader=graphSource(g);
  for(const engine of ['unreal','godot','unity']) {
    const files=entries([p],engine,engine==='unity'?{pipeline:'urp'}:undefined);
    assert.deepEqual(JSON.parse(files.get('Projects/0.tsubunova.json')),p);
  }
});
