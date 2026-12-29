import {checkReview,reviewChanges} from '../web/mcp-review.mjs';
import {textureFixture} from './fixtures.mjs';
import {materialSettings} from '../web/materials.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {readFileSync,writeFileSync} from 'node:fs';
import {workspace} from '../lib/workspace.mjs';
import {archive} from '../lib/export.mjs';
import {composeParts} from '../web/parts.mjs';
import {presets} from '../web/presets.mjs';
import {server} from '../server.mjs';
import {connect,temp,azure} from './mcp-client.mjs';

test('MCP stdio handshake, schema, resources and discovery',async t=>{
  const {rpc,call}=await connect(t,temp());
  assert.deepEqual(await rpc('ping'),{});
  const {tools}=await rpc('tools/list');
  const expected=[
    'analyze_quality','apply_detail','apply_variation','capabilities',
    'cast','clear_export_cache','compare','compose',
    'create','detail_levels','edit','export_card',
    'export_flipbook','export_godot','export_movie','export_pack','export_pixi3d','export_sound',
    'export_ue','export_unity','extract_part','generate_sfx','get','impact',
    'list','list_parts','material','optimize',
    'plan_export','preview','preview_multiview','render_sequence','replay',
    'showcase','skill','sound_kit','validate','variations'
  ];
  assert.deepEqual(tools.map(t=>t.name).sort(),expected.map(name=>'tsubunova_'+name));
  assert.ok(tools.every(t=>t.inputSchema.type==='object' && !t.annotations.openWorldHint));
  const resources=await rpc('resources/list');
  assert.equal(resources.resources.length,2);
  const schema=await rpc('resources/read',{uri:'tsubunova://studio/schema'});
  assert.equal(JSON.parse(schema.contents[0].text).properties.layers.maxItems,24);
  assert.equal((await call('list')).presets.length,6);
  assert.deepEqual((await call('get',{id:'solar-vortex'})).project,presets[0]);
});
test('MCP builds and traces skills without a provider or game engine',async t=>{
  const {call,raw}=await connect(t,temp());
  const {skills}=await call('list');
  assert.equal(skills.length,10);
  const {id,skill}=await call('skill',{sample:skills[0].sample});
  const sequence=['charge','release','guard'];
  const {trace,project}=await call('get',{id,sequence,held:skill.seconds/2});
  assert.deepEqual(trace.map(s=>s.signal),sequence);
  assert.equal(trace.at(-1).power,.5);
  assert.equal(trace.at(-1).cue.id,'guard');
  assert.equal(project.effectId,skills[0].sample);
  skill.routes.guard='ground';
  const next=await call('edit',{id,settings:{skill}});
  assert.equal((await call('get',{id:next.id,sequence})).trace.at(-1).cue.id,'ground');
  assert.equal((await call('get',{id,sequence})).trace.at(-1).cue.id,'guard');
  const detached=await call('edit',{id,settings:{skill:null}});
  const simple=(await call('get',{id:detached.id})).project;
  assert.ok(!Object.hasOwn(simple,'skill'));
  assert.deepEqual(simple.markers,project.markers);
  assert.deepEqual(simple.layers,project.layers);
  assert.ok((await raw('get',{id:detached.id,sequence})).isError);
  assert.equal((await call('get',{id,sequence})).trace.at(-1).cue.id,'guard');
  assert.ok((await raw('skill',{sample:'constructor'})).isError);
  assert.ok((await raw('get',{id,sequence:['charge','hit']})).isError);
  assert.ok((await raw('get',{id,held:2})).isError);
  assert.ok((await raw('get',{id:'solar-vortex',sequence})).isError);
});

test('MCP can narrow the offline catalog using multilingual names and recipe ingredients',async t=>{
  const {call,raw}=await connect(t,temp());
  const filter={group:'recipes',query:'クラゲの傘 ＰＬＡＮＫＴＯＮ'};
  assert.deepEqual((await call('list_parts',filter)).parts.map(p=>p.id),['lantern-jelly']);
  assert.deepEqual((await call('list_parts',{...filter,group:'status'})).parts,[]);
  assert.deepEqual((await call('list_parts',{group:'healing',query:'mending-signs'})).parts.map(p=>p.id),['mending-signs']);
  assert.ok((await raw('list_parts',{query:'x'.repeat(121)})).isError);
});

test('MCP adds a contact mark at an emitter without changing the source',async t=>{
  const {call,raw}=await connect(t,temp());
  const {id}=await call('cast',{});
  const contact={index:2,time:.6,style:'ripple'};
  const {id:copy}=await call('edit',{id,contact});
  assert.notEqual(copy,id);
  const stamped=(await call('get',{id:copy})).project.layers.at(-1);
  assert.equal(stamped.surface,'plane');assert.equal(stamped.delay,.6);
  assert.equal((await call('get',{id})).project.layers.length,10);
  assert.ok((await raw('edit',{id,contact,settings:{name:'Mixed'}})).isError);
  assert.ok((await raw('edit',{id,contact:{...contact,style:'custom'}})).isError);
});

test('MCP can compare a moving miss with a led shot and edit a game event',async t=>{
  const {call,raw}=await connect(t,temp());
  const options={drift:60,lateral:65};
  const miss=await call('cast',options),hit=await call('cast',{...options,lead:true});
  assert.equal(miss.shot.hit,false);assert.equal(hit.shot.hit,true);
  const markers=[{name:'Test',time:0,cue:{id:'test_hit',end:.5,loop:false}}];
  const next=await call('edit',{id:hit.id,settings:{markers}});
  assert.deepEqual((await call('get',{id:next.id})).project.markers,markers);
  assert.ok((await raw('cast',{drift:-61})).isError);
});

test('MCP moves the existing drawing without retransmitting the original pixels',async t=>{
  const {call,raw}=await connect(t,temp());
  const p=textureFixture('petals');
  const base=await call('create',p);
  const flow={tiles:2,u:1,v:-2,ripple:.32,mirror:false};
  const rev=await call('edit',{id:base.id,changes:[{index:0,flow}]});
  const [layer]=(await call('get',{id:rev.id})).project.layers;
  assert.deepEqual(layer.flow,flow);
  assert.equal(layer.texture,p.layers[0].texture);
  assert.equal((await call('get',{id:base.id})).project.layers[0].flow,undefined);
  assert.ok((await raw('edit',{id:base.id,changes:[{index:0,flow:{...flow,v:-8}}]})).isError);
});

test('MCP material studies and retints are immutable and use the same shader source',async t=>{
  const {call,raw}=await connect(t,temp());
  const {id}=await call('material',{material:'lava',mode:'rock',cycles:2});
  const p=(await call('get',{id})).project,l=p.layers[0];
  assert.equal(l.motion,'rock');
  assert.equal(l.shader,materialSettings('lava','rock',{cycles:2}).shader);
  const edited=await call('material',{id,index:0,material:'ice',keepColors:true});
  const next=(await call('get',{id:edited.id})).project.layers[0];
  assert.equal(next.shader,materialSettings('ice','rock').shader);
  assert.equal(next.color,l.color);
  assert.deepEqual((await call('get',{id})).project,p);
  for(const input of [{id},{index:0},{mode:'rock',id,index:0},{id,index:7},{cycles:.5},{detail:0},{power:8},{material:'unknown'}])
    assert.ok((await raw('material',{material:'glass',...input})).isError);
});

test('MCP browses and assembles local parts without an AI provider',async t=>{
  const {call}=await connect(t,temp());
  const all=await call('list_parts',{});
  assert.equal(all.parts.length,344);
  const combos=await call('list_parts',{group:'recipes'});
  assert.equal(combos.parts.length,88);
  const combo=combos.parts.find(p=>p.id==='festival-sky');
  const replay=await call('compose',{parts:[{id:combo.id}]});
  assert.deepEqual((await call('get',{id:replay.id})).project,composeParts(combo.recipe));
  const ocean=await call('list_parts',{group:'ocean'});
  assert.equal(ocean.parts.length,15);
  assert.ok(ocean.parts.some(p=>p.id==='jelly-bell'));
  const water=await call('list_parts',{group:'water'});
  assert.ok(water.parts.length>0&&water.parts.every(part=>part.group==='water'));
  const selected=[{id:'silk-bloom',scale:.8},{id:'violet-rings',start:.2},{id:'stardust',lift:15}];
  const made=await call('compose',{name:'Moon Garden',parts:selected});
  const p=(await call('get',{id:made.id})).project;
  assert.deepEqual(p,composeParts(selected,{name:'Moon Garden'}));
  assert.ok(made.viewCheck.retention>0);
  const updated=await call('compose',{baseId:made.id,parts:[{id:'arc-pulse'}]});
  assert.notEqual(updated.id,made.id);
  const q=(await call('get',{id:updated.id})).project;
  assert.equal(q.layers.at(-1).trigger,p.layers.length);
  assert.deepEqual((await call('get',{id:made.id})).project,p);
  const file=await call('export_godot',{ids:[updated.id]});
  assert.deepEqual(readFileSync(file.path),archive([q],'godot'));
});
test('MCP reuses groups from saved revisions and replaces them without opening paths',async t=>{
  const {call,raw}=await connect(t,temp());
  const source=await call('compose',{grouped:true,parts:[{id:'jelly-bell'},{id:'mist-trail'}]});
  const original=(await call('get',{id:source.id})).project;
  const result=await call('compose',{baseId:source.id,replaceIndex:0,
    parts:[{sourceId:source.id,sourceIndex:2,hue:60,speed:2}]});
  const p=(await call('get',{id:result.id})).project;
  assert.equal(p.layers.length,6);
  assert.equal(p.layers[1].trigger,0);
  assert.equal(p.layers[4].trigger,3);
  assert.equal(p.layers[0].life,original.layers[1].life/2);
  assert.notEqual(p.layers[0].group,p.layers[3].group);
  assert.deepEqual((await call('get',{id:source.id})).project,original);
  for(const item of [{sourceId:'../x'},{sourceId:source.id,id:'stardust'},{sourceIndex:0},{sourceId:source.id,sourceIndex:20}])
    assert.ok((await raw('compose',{parts:[item]})).isError);
  assert.ok((await raw('compose',{replaceIndex:0,parts:[{id:'stardust'}]})).isError);
});

test('Invalid input, oversized projects and paths cannot read or replace a file',async t=>{
  const dir=temp(),{raw,call}=await connect(t,dir);
  const gate=presets.find(p=>p.name==='Void Gate');
  for(const [method,args] of [['get',{id:'../.env'}],['export_ue',{ids:['../TsubuNova']}],
    ['create',{name:'extra',layers:[{motion:'orbit',name:'a',unknown:1}]}],
    ['create',{name:'oversize',layers:Array(3).fill({motion:'burst',name:'a',count:4096})}],
    ['edit',{id:'void-gate',settings:{version:4}}],['edit',{id:'void-gate',changes:[{index:gate.layers.length,size:2}]}],
    ['edit',{id:'void-gate',changes:[{index:0,size:2}],remove:[0]}],
    ['edit',{id:'void-gate',remove:gate.layers.map((_,index)=>index)}],['preview',{id:'frost-nova',time:3}],
    ['preview',{id:'frost-nova',size:4000}],['create',{name:'blank'}]]) {
    const res=await raw(method,args);assert.equal(res.isError,true,JSON.stringify(args));
  }
  assert.equal((await call('list')).totalSaved,0);
  const rev=await call('create',azure);
  writeFileSync(rev.path,JSON.stringify(presets[0]));
  assert.equal((await raw('get',{id:rev.id})).isError,true);
  assert.equal((await raw('create',azure)).isError,true);
  assert.equal((await call('list')).saved[0].invalid,true);
  assert.deepEqual(JSON.parse(readFileSync(rev.path,'utf8')),presets[0]);
});
test('Browser shares opt-in copies with MCP, and can load the resulting draft',async t=>{
  const dir=temp(),{call}=await connect(t,dir);
  const app=server(workspace(dir),{}).listen(0,'127.0.0.1');
  await once(app,'listening');t.after(()=>app.close());
  const origin='http://127.0.0.1:'+app.address().port;
  const url=origin+'/api/mcp';
  const post=from=>fetch(url,{method:'POST',headers:{Origin:from,'Content-Type':'application/json'},body:JSON.stringify(azure)});
  assert.equal((await post('http://example.org')).status,403);
  const {id}=await (await post(origin)).json();
  const {id:edited}=await call('edit',{id,settings:{name:'TsubuNova test'}});
  const list=await (await fetch(url)).json();
  assert.equal(list.totalSaved,2);
  assert.equal((await (await fetch(url+'/'+edited)).json()).name,'TsubuNova test');
  assert.deepEqual(await (await fetch(url+'/'+id)).json(),azure);
  assert.equal((await fetch(url+'/abc/..%2f.env')).status,404);
});

test('shared version review compares settings and protects existing locks',()=>{
  const base=structuredClone(presets[0]);
  base.layers[0].locked=true;
  const next=structuredClone(base);
  next.seed++;next.layers[1].glow=.1;
  next.layers.pop();
  const {changes,settings}=reviewChanges(base,next);
  assert.deepEqual(settings,['seed']);
  assert.deepEqual(changes.map(c=>c.sign),['~','−']);
  assert.deepEqual(changes[0].keys,['glow']);
  assert.doesNotThrow(()=>checkReview(base,next));
  assert.equal(reviewChanges(next,base).changes.at(-1).sign,'+');
  delete next.layers[0].locked;
  assert.throws(()=>checkReview(base,next));
  next.layers[0].locked=true;next.layers[0].count--;
  assert.throws(()=>checkReview(base,next));
});
