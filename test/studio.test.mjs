import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {readFileSync} from 'node:fs';
import {crc32} from 'node:zlib';
import {presets} from '../web/presets.mjs';
import {validate,parseProject,quadCount,handoff,generationSchema as schema} from '../web/project.mjs';
import {kernel} from '../web/renderer.mjs';
import {generate} from '../lib/ai.mjs';
import {library,entries,archive} from '../lib/export.mjs';
import {server} from '../server.mjs';

const sample=()=>structuredClone(presets[0]);
const wasm=readFileSync(new URL('../web/tsubunova.wasm',import.meta.url));
const cam={right:[1,0,0],up:[0,0,1]};
const azure=readFileSync(new URL('../examples/AzureHelix.tsubunova.json',import.meta.url),'utf8');

test('Every preset round trips, including AI chat code fences',()=>{
  for(const p of presets)
    assert.deepEqual(parseProject(JSON.stringify(p)),p);
  assert.equal(parseProject('```json\n'+azure+'\n```').name,'Azure Helix');
  assert.match(handoff('色を青く',presets[0]),/currentProject/);
  assert.doesNotMatch(handoff('色を青く',null),/currentProject/);
});
test('Reject unknown keys, bad types, invalid ranges and excessive allocations',()=>{
  for(const mutate of [p=>p.version++,p=>delete p.loop,p=>p.layers[0].trail=-1,p=>p.name=' ',
    p=>p.layers[1].color='black',p=>p.layers[0].life=NaN,p=>p.nope=1,p=>p.layers[0].motion='code',
    p=>p.layers[0].enabled=1,p=>p.layers[1].size=Infinity,p=>p.layers[1].count=2.5,
    p=>p.layers.forEach(l=>l.count=4096),p=>p.layers=[],p=>p.layers=Array(25).fill(p.layers[0])]) {
    const p=sample();mutate(p);assert.throws(()=>validate(p));
  }
  assert.throws(()=>parseProject('x'.repeat(65537)));
  assert.throws(()=>parseProject('{"__proto__":{}}'));
});
test('All motion paths are deterministic, finite and fit the expected buffer',async ()=>{
  const core=await kernel(wasm);
  for(const p of presets) {
    core.set(p);
    const expected=p.layers.reduce((n,l)=>n+quadCount(l)*40,0);
    const first=core.frame(p.seed,.67,cam).slice();
    assert.equal(first.length,expected);
    assert.ok(first.every(Number.isFinite));
    assert.notDeepEqual(first,core.frame(p.seed,1.2,cam));
    assert.deepEqual(first,core.frame(p.seed,.67,cam));
    assert.notDeepEqual(first,core.frame(p.seed+1,.67,cam));
  }
});
test('Layer visibility preserves sibling trajectories and seed slots',async()=>{
  const p=sample(),core=await kernel(wasm);
  core.set(p);
  const next=core.frame(p.seed,.5,cam).slice(p.layers[0].count*8*40);
  p.layers[0].enabled=false;
  core.set(p);
  assert.deepEqual(core.frame(p.seed,.5,cam),next);
  assert.match(library([p]),/Shape\(0\), 0,/);
  p.layers.forEach(l=>l.enabled=false);
  assert.throws(()=>archive([p]),/at least one layer/);
});
test('Maximum ribbon budget renders without overflow',async()=>{
  const p=sample(),core=await kernel(wasm);
  p.layers=Array(2).fill({...p.layers[0],count:4096,life:.1,trail:1.5});
  core.set(validate(p));
  const f=core.frame(p.seed,0,cam);
  assert.equal(f.length,8192*8*40);assert.ok(f.every(Number.isFinite));
});
test('Generated C++ excludes user strings and only embeds typed effect data',()=>{
  const p=sample();
  p.name='"; #include "other.h"';
  p.layers[0].name='system("bad")';
  assert.doesNotMatch(library([p]),/other\.h|system/);
  assert.match(library(presets),/ClipCount = 6/);
});
test('UE ZIP contains a complete template and JSON, with valid offsets and CRCs',()=>{
  const zip=archive(presets);
  const expected=entries(presets);
  assert.deepEqual(expected.get('TsubuNova/LICENSE.txt'),readFileSync(new URL('../LICENSE',import.meta.url)));
  assert.match(expected.get('README.txt').toString(),/TsubuNova\.InstallMaterial/);
  const end=zip.length-22;
  assert.equal(zip.readUInt32LE(end),0x06054b50);
  assert.equal(zip.readUInt16LE(end+10),expected.size);
  let i=zip.readUInt32LE(end+16);
  for(const [key,data] of expected) {
    assert.equal(zip.readUInt32LE(i),0x02014b50);
    const n=zip.readUInt16LE(i+28),offset=zip.readUInt32LE(i+42);
    assert.equal(zip.readUInt32LE(offset),0x04034b50);
    assert.equal(zip.toString('utf8',i+46,i+46+n),key);
    const start=offset+30+n;
    assert.equal(crc32(data),zip.readUInt32LE(i+16));
    assert.deepEqual(data,zip.subarray(start,start+zip.readUInt32LE(i+20)));
    i+=46+n;
  }
  assert.equal(i,end);
  assert.equal(JSON.parse(expected.get('TsubuNova/TsubuNova.uplugin')).Modules.length,2);
  // A global class named TsubuNova would shadow the shared C# namespace
  // when repository-wide tools inspect the engine sources together.
  for(const name of ['TsubuNova','TsubuNovaEditor']) {
    const rules=expected.get('TsubuNova/Source/'+name+'/'+name+'.Build.cs').toString();
    assert.match(rules,/^namespace UnrealBuildTool\.Rules;/m);
    assert.ok(rules.includes('public class '+name+' : ModuleRules'));
  }
  assert.ok(expected.has('TsubuNova/Source/TsubuNova/Private/TsubuNovaLibrary.h'));
});
test('Direct AI generation uses strict schema and keeps API key out of prompt',async()=>{
  const out=await generate({prompt:'氷',project:presets[0]},'test-token',async(url,opts)=>{
    assert.equal(url,'https://api.openai.com/v1/responses');
    assert.equal(opts.headers.Authorization,'Bearer test-token');
    assert.ok(!opts.body.includes('test-token'));
    const body=JSON.parse(opts.body);
    assert.equal(body.store,false);
    assert.equal(body.text.format.strict,true);
    assert.deepEqual(body.text.format.schema,schema);
    assert.equal(JSON.parse(body.input).currentProject.name,'Solar Vortex');
    return Response.json({output:[{type:'reasoning'},{type:'message',content:[{type:'output_text',text:azure}]}]});
  });
  assert.equal(out.name,'Azure Helix');
});
test('Reject missing key, API errors, refusals and malformed responses',async()=>{
  const req={prompt:'氷'};
  await assert.rejects(generate(req,''),/OPENAI_API_KEY/);
  await assert.rejects(generate(req,'mock-test-key',async()=>new Response('',{status:429})),/429/);
  for(const result of [{output:[]},{output:[{content:[{type:'output_text',text:'{}'}]}]},
    {status:'incomplete',output:[{content:[{type:'output_text',text:azure}]}]}])
    await assert.rejects(generate(req,'mock-test-key',async()=>Response.json(result)));
});
test('Loopback service confines assets, rejects cross-origin writes, exports ZIP',async t=>{
  const app=server({}, {status:()=>({connected:false,providers:{}})}).listen(0,'127.0.0.1');
  await once(app,'listening');
  t.after(()=>app.close());
  const origin='http://127.0.0.1:'+app.address().port;
  const req=(data,from=origin)=>fetch(origin+'/api/export',{method:'POST',
    headers:{'Content-Type':'application/json',Origin:from},body:data});
  for(const url of ['/','.env','/server.mjs','/tsubunova.wasm','/mark.svg','/api/config']) {
    const path=url.startsWith('/')?url:'/'+url;
    const r=await fetch(origin+path);
    assert.equal(r.status,['/.env','/server.mjs'].includes(path)?404:200);
    if(path==='/api/config') assert.equal((await r.json()).app,'tsubunova');
    if(path==='/mark.svg') assert.equal(r.headers.get('Content-Type'),'image/svg+xml');
    if(path==='/tsubunova.wasm') assert.equal(r.headers.get('Content-Type'),'application/wasm');
  }
  assert.equal((await req(azure,'http://example.org')).status,403);
  assert.equal((await req('[]')).status,400);
  assert.equal((await req('1'.repeat(65537))).status,413);
  const res=await req(azure);
  assert.equal(res.headers.get('Content-Type'),'application/zip');
  assert.deepEqual(Buffer.from(await res.arrayBuffer()),archive([parseProject(azure)]));
});
