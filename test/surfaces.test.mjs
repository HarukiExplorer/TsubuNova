import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync,unlinkSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {checkViews,grid} from '../scripts/check-views.mjs';
import {shellVariation} from '../web/review.mjs';
import {camera,kernel,referenceFrame} from '../web/renderer.mjs';
import {compileShader,interpreter,shaderPlan,shaderSource,starter} from '../web/shader.mjs';
import {generationSchema,maxQuads,parseProject,quadCount,serializeProject,surfaceQuads,validate} from '../web/project.mjs';
import {presets,makeLayer} from '../web/presets.mjs';
import {checkAngles,directions,inspect,metrics} from '../lib/quality.mjs';

const read=file=>readFileSync(new URL('../'+file,import.meta.url));
const bloom=parseProject(read('examples/AstralBloom.tsubunova.json').toString());
const sim=await kernel(read('web/tsubunova.wasm'));
const layer=(extra={})=>makeLayer('Light','shader','#80d3ff','#ffa65c',{shader:starter,life:6,...extra});
const clip=(...layers)=>validate({...bloom,layers,focus:0,span:224});
const n=112;
const view=(p,{yaw=0,pitch=0},ortho=false)=>camera({yaw:yaw*Math.PI/180,pitch:pitch*Math.PI/180,zoom:1,ortho},p,n,n);
const capture=(p,time,v)=>{
  const cam=view(p,v);
  const rgb=referenceFrame(sim.frame(p.seed,time,cam),cam,n,n,sim,true);
  return metrics(rgb,n,n);
};

test('Spatial defaults work without rewriting earlier projects or accepting invalid profiles',()=>{
  const old=layer();
  delete old.surface;delete old.depth;
  const p=clip(old);
  assert.deepEqual(parseProject(serializeProject(p)),p);
  assert.equal(quadCount(old),surfaceQuads);
  assert.equal(quadCount(layer({surface:'plane'})),1);
  assert.equal(quadCount(layer({enabled:false})),0);
  assert.equal(quadCount(makeLayer('Shock','wave','#ffffff','#1245ff',{})),surfaceQuads);
  for(const bad of [{depth:0},{depth:1.51},{depth:null},{surface:'unknown'}])
    assert.throws(()=>clip(layer(bad)),/surface|depth/);
  const props=generationSchema.properties.layers.items;
  assert.ok(props.required.includes('surface')&&props.required.includes('depth'));
  assert.deepEqual(props.properties.surface.enum,['shell','petals','plane']);
});
test('A camera orbit preserves world geometry, axial coordinates and texture anchoring',()=>{
  for(const surface of ['shell','petals']) for(const [shape,index] of [['spark',1],['mist',1],['star',2],['shard',0]]) {
    const p=clip(layer({shape,surface,offset:18,turns:1,depth:.73}));
    sim.set(p);
    const first=sim.frame(p.seed,.84,view(p,directions[0])).slice();
    assert.equal(first.length,40*surfaceQuads);
    for(const d of directions.slice(1))
      assert.ok(Buffer.from(first.buffer).equals(Buffer.from(sim.frame(p.seed,.84,view(p,d)).slice().buffer)));
    let front=-Infinity,back=Infinity;
    for(let i=0;i<first.length;i+=10) {
      const local=(first[i+index]-(index===2?18:0))/80;
      assert.ok(Math.abs(local-(4*first[i+5]-2))<1e-5);
      front=Math.max(front,local);back=Math.min(back,local);
      if(surface==='shell')
        assert.ok(Math.abs(first[i+3]**2+first[i+4]**2+(local/.73)**2-1)<.00001);
    }
    assert.ok(front>.49&&back<-.49);
  }
});
test('The petal geometry alone remains visible from each axis at three animation phases',()=>{
  // Exclude sparks, pollen, the spherical core and the smaller inner tier.
  const p=validate({...bloom,layers:bloom.layers.slice(0,2)});
  sim.set(p);
  for(const time of [1.2,2.7,4.8]) {
    const frames=directions.map(direction=>capture(p,time,direction));
    assert.ok(frames.every(f=>f.coverage>.21&&f.energy>.008));
    const energy=frames.map(f=>f.energy);
    assert.ok(Math.min(...energy)/Math.max(...energy)>.33);
  }
});
test('The measured view check catches a plane behind stray sparks and flags an all-billboard effect',async()=>{
  const thin=layer({surface:'plane',shader:'float f=exp(-6*r);return vec4(4*f,f,0,0);'});
  const p=clip(thin,makeLayer('Flecks','orbit','#ffffff','#fcbb11',{count:100,size:.26,glow:.1}));
  const result=await checkAngles(p);
  assert.ok(result.retention<.12);
  assert.deepEqual(result.warnings.find(w=>w.code==='flat').directions,['right','left','top','bottom']);
  const face=await checkAngles(clip({...thin,shape:'mist'}));
  assert.ok(face.retention>.98&&face.warnings.some(w=>w.code==='billboard'));
  const accents=await checkAngles(clip({...thin,shape:'mist'},p.layers[1]));
  assert.ok(accents.warnings.some(w=>w.code==='billboard'));
  const {meta}=await inspect(clip({...thin,surface:'petals'}),{width:160});
  assert.equal(meta.frames.length,12);
  assert.deepEqual(meta.layout.rows,4);
  assert.ok(meta.frames.slice(6).every(f=>f.time===meta.views.time));
  assert.ok(!meta.warnings.some(w=>['loop','jump'].includes(w.code)));
});
test('A linked planar tail is checked even when the peak is a 3D flash. Variations keep the same instant and leave unrelated layers alone',async()=>{
  const shader='float v=exp(-3*r);return vec4(v, 2*v, 4*v, 0);';
  const original=clip(layer({shader,glow:1.55,life:2}),
    layer({shader,life:2.9,trigger:0,event:'end',surface:'plane',glow:.3}),
    layer({shader,enabled:false,surface:'plane'}),
    makeLayer('Floor','ground','#442200','#335544',{delay:5.1,life:.4,count:1}));
  const check=await checkAngles(original);
  assert.ok(check.time>=2&&check.time<4.9);
  assert.ok(check.peakTime<2);
  assert.deepEqual(check.checkedTimes,[check.peakTime,check.time]);
  assert.deepEqual(check.planes,[1]);
  assert.equal(check.warnings[0].code,'flat');
  const fixed=shellVariation(original,check.planes);
  assert.equal(original.layers[1].surface,'plane');
  assert.deepEqual(fixed.layers[1],{...original.layers[1],surface:'shell'});
  for(const i of [0,2,3]) assert.deepEqual(original.layers[i],fixed.layers[i]);
  const {meta}=await inspect(fixed,{time:check.time,width:160});
  assert.deepEqual(meta.views.checkedTimes,[check.time]);
  assert.ok(meta.frames.slice(6).every(f=>f.time===check.time));
  assert.ok(meta.summary.retention>.12);
  assert.ok(!meta.warnings.some(w=>w.code==='flat'));
  assert.equal((await checkAngles(clip(layer()))).checkedTimes.length,1);
  await assert.rejects(inspect(original,{time:7,width:160}));
});
test('Both wave profiles and the bundled projects have meaningful contrast on all six axes',()=>{
  for(const p of [...presets,...['AzureHelix','Stone'].map(f=>parseProject(read('examples/'+f+'.tsubunova.json').toString())),
       ...['spark','mist'].map(shape=>clip(makeLayer('Shock','wave','#ffffff','#5aadff',{life:6,shape})))]) {
    sim.set(p);
    const frames=directions.map(direction=>capture(p,.31*p.duration,direction));
    const energy=frames.map(f=>f.energy);
    assert.ok(Math.min(...energy)>.12*Math.max(...energy),p.name+' '+energy);
  }
});
test('Depth reaches CPU and generated shaders. Tint and time curves use independent clocks',()=>{
  const shader='return vec4(red,green,max(0,z),0);';
  const p=clip(layer({shader,color:'#ff0000',endColor:'#00ff00',depth:1,keys:[
    {channel:'color',at:0,value:.2,ease:'linear'},{channel:'color',at:1,value:.6,ease:'linear'},
    {channel:'progress',at:0,value:0,ease:'linear'},{channel:'progress',at:.5,value:.25,ease:'linear'},
    {channel:'progress',at:1,value:1,ease:'linear'}
  ]}));
  const {programs}=shaderPlan([p]);
  sim.set(p);
  const mesh=sim.frame(p.seed,3,view(p,{})),i=40*surfaceQuads/2;
  assert.ok(Math.abs(mesh[i+7]-.4)<1e-5);
  assert.ok(Math.abs((mesh[i+9]-16)/.875-.25)<1e-5);
  const rgba=interpreter(programs[0],sim.native)(0,0,.25,1,mesh[i+5],mesh[i+6],mesh[i+7]);
  assert.ok(Math.abs(rgba[0]-.6)<1e-5&&Math.abs(rgba[1]-.4)<1e-5&&rgba[2]>.999);
  for(const gl of [true,false]) assert.match(shaderSource(programs,gl),/fxv10=red\*4.0-2.0/);
  const legacy=interpreter(compileShader('float z=0.7;return vec4(z,z,z,0);'),{});
  assert.ok(Math.abs(legacy(0,0,0,1,1,1,1)[0]-.7)<1e-5);
});
test('Offline view sweeps include each pole once and keep a CSV even below an optional threshold',async t=>{
  const file=join(tmpdir(),'tsubunova-views-'+randomUUID()+'.csv');
  t.after(()=>{if(existsSync(file)) unlinkSync(file);});
  const source=fileURLToPath(new URL('../examples/AstralBloom.tsubunova.json',import.meta.url));
  for(const [step,n] of [[15,266],[30,62],[45,26],[90,6]]) {
    const angles=grid(step);
    assert.equal(angles.length,n);
    assert.equal(angles.filter(a=>Math.abs(a.pitch)===90).length,2);
  }
  assert.throws(()=>grid(0));
  const run=(...opts)=>checkViews([source,file,...opts],()=>{});
  await assert.rejects(run('--times','0,1.2,1.2'),/distinct times/);
  await assert.rejects(run('--times','3,7'),/distinct times/);
  await assert.rejects(run('--min-retention','2'),/min-retention/);
  const {summary,passed}=await run('--times','1.2','--both','--step','90','--min-retention','1');
  assert.deepEqual(summary.map(s=>s.projection),['perspective','orthographic']);
  assert.ok(summary.every(s=>s.count===6&&s.retention>.75&&s.retention<1));
  assert.equal(passed,false);
  const csv=readFileSync(file,'utf8').trim().split('\n');
  assert.equal(csv.length,13);
  assert.equal(csv[0].split(',').length,10);
  assert.ok(csv.every(line=>line.split(',').length===10));
  await assert.rejects(run('--step','90'),/Output exists/);
});
test('The combined maximum surface and ribbon allocation is bounded and maintains layer offsets',()=>{
  const surface=layer({shader:'return vec4(r,0,t,0);',delay:2});
  const p=clip(...Array(22).fill(surface),
    ...[4096,4074].map(count=>makeLayer('Ribbons','orbit','#333333','#ffffff',{count,trail:.1})));
  const quads=p.layers.reduce((sum,l)=>sum+quadCount(l),0);
  assert.ok(quads<=maxQuads);
  sim.set(p);
  for(const t of [1,3,9]) {
    const frame=sim.frame(p.seed,t,view(p,directions[4]));
    assert.equal(frame.length,quads*40);
    assert.ok(Number.isFinite(frame.at(-1)));
    assert.equal(frame[8]===0,t!==3);
    assert.equal(frame[22*surfaceQuads*40+9],4);
  }
});

// A camera turn must change the projection, never rebuild the subject to
// face the viewer. Lighting is allowed to respond to the view direction.
function positions(frame) {
  const xyz=[];
  for(let i=0;i<frame.length;i+=10) xyz.push(frame[i],frame[i+1],frame[i+2]);
  return xyz;
}
test('Petals tumble in world space and cannot alias a ribbon or a shader slot',()=>{
  const petal=makeLayer('Blossom','rain','#ffc5d3','#ee3856',{shape:'petal',count:81,life:4});
  for(const extra of [{trail:.01},{motion:'burst'},{motion:'ice'},{motion:'volume'},{motion:'shader',shader:starter,count:1}])
    assert.throws(()=>clip({...petal,...extra}),/Petals/);
  const p=clip(petal);sim.set(p);
  const sample=(yaw,pitch,time)=>sim.frame(p.seed,time,view(p,{yaw,pitch})).slice();
  const a=sample(0,0,1.17),b=sample(70,40,1.17),c=sample(0,0,1.49);
  assert.deepEqual(a,b);
  assert.equal(a[9],15);
  assert.equal(a.length,40*petal.count);
  assert.notEqual(a[22]-a[2],c[22]-c[2]);
  assert.ok(directions.every(d=>capture(p,1.17,d).energy>0));
});

test('Cut ice allocates eight quads per crystal even outside its time window',()=>{
  const ice=makeLayer('Quartz','ice','#69daff','#5695ff',{shape:'shard',count:13,size:12,height:106,offset:-47,delay:.2,life:2});
  const p=clip(ice);
  const render=(dir,t)=>sim.frame(p.seed,t,view(p,dir)).slice();
  assert.equal(quadCount(ice),8*ice.count);
  assert.equal(quadCount({...ice,shape:'spark'}),ice.count);
  assert.equal(quadCount({...ice,trail:.3}),8*ice.count);
  sim.set(p);
  const front=render(directions[0],.9),side=render({yaw:61,pitch:33},.9);
  assert.equal(front.length,40*quadCount(ice));
  assert.deepEqual(positions(front),positions(side));
  assert.notDeepEqual(front,side);
  for(let j=0;j<front.length;j+=10) assert.equal(front[j+9],15.25);
  for(const t of [0,2.3]) {
    const blank=render({},t);
    assert.equal(blank.length,front.length);
    assert.ok(blank.every(x=>x===0));
  }
  assert.ok(directions.every(d=>capture(p,.9,d).energy>0));
  const max=clip({...ice,count:4096},{...ice,count:4096});
  sim.set(max);
  const full=sim.frame(max.seed,.8,view(max,{}));
  assert.equal(full.length,40*8*8192);
  assert.ok(full.every(Number.isFinite));
});

test('Bolt filaments and their halos taper at the free end of the ribbon',()=>{
  // Integrate over the width because the illuminated centerline wanders.
  function light(kind,v) {
    let sum=0;
    for(let i=-48;i<=48;i++) {
      const j=sim.shade(i/48,v,kind,1,.2,.65,1)/4;
      assert.equal(sim.memory[j+3],0);
      sum+=sim.memory[j+2];
    }
    return sum;
  }
  for(const kind of [13,13.17,13.44,13.86]) {
    assert.equal(light(kind,0),0);
    const tip=light(kind,.04),near=light(kind,.15),stem=light(kind,.86);
    assert.ok(tip>0&&tip<near*.3);
    assert.ok(near<stem&&stem>6);
  }
});

test('Bolt shape and intensity remain continuous across former step boundaries',()=>{
  const bolt=makeLayer('Fork','bolt','#bb96ff','#60baff',{count:7,height:180,offset:-90,life:1,trail:.3,spread:.8});
  const p=clip(bolt);sim.set(p);
  const render=t=>sim.frame(p.seed,t,view(p,{yaw:33,pitch:27})).slice();
  for(const x of [1/9,3/9,6/9,1/20,7/20,11/20,18/20]) {
    const a=render(x-.00001),b=render(x+.00001);
    let shift=0,brightness=0;
    for(let i=0;i<a.length;i+=10) {
      for(let c=0;c<3;c++) shift=Math.max(shift,Math.abs(a[i+c]-b[i+c]));
      brightness=Math.max(brightness,Math.abs(a[i+8]-b[i+8]));
    }
    assert.ok(shift<.1&&brightness<.003,'Jump around '+x);
  }
  assert.notDeepEqual(positions(render(.24)),positions(render(.44)));
});
