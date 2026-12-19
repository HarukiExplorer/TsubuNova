import {materialSettings} from '../web/materials.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createInterface} from 'node:readline';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import {mkdtempSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {inflateSync} from 'node:zlib';
import {workspace} from '../lib/workspace.mjs';
import {archive} from '../lib/export.mjs';
import {readPartPack} from '../web/part-pack.mjs';
import {parseCard} from '../web/card.mjs';
import {variations} from '../web/variations.mjs';
import {composeParts} from '../web/parts.mjs';
import {presets} from '../web/presets.mjs';
import {server} from '../server.mjs';

const entry=fileURLToPath(new URL('../mcp/server.mjs',import.meta.url));
const temp=()=>mkdtempSync(join(tmpdir(),'tsubunova-mcp-'));
const azure=JSON.parse(readFileSync(new URL('../examples/AzureHelix.tsubunova.json',import.meta.url),'utf8'));

// Exercise the wire format using a real child, including the handshake used
// by pre-2026 clients. Test the release without any external packages.
async function connect(t,dir,version='2025-06-18') {
  const proc=spawn(process.execPath,[entry],{cwd:dir,windowsHide:true,env:{...process.env,TSUBUNOVA_MCP_DIR:dir}});
  const lines=createInterface({input:proc.stdout});
  let sequence=0,stderr='';
  proc.stderr.on('data',chunk=>stderr+=chunk);
  const pending=new Map();
  lines.on('line',line=>{
    const msg=JSON.parse(line);
    if(msg.id==null) return;
    const cb=pending.get(msg.id);
    pending.delete(msg.id);
    cb(msg);
  });
  const done=once(proc,'exit');
  proc.once('exit',()=>pending.forEach(cb=>cb({error:{message:stderr||'Closed'}})));
  t.after(async()=>{
    proc.stdin.end();
    const timeout=setTimeout(()=>proc.kill(),2500);
    const [code]=await done;
    clearTimeout(timeout);
    assert.equal(code,0,stderr);
    assert.equal(stderr,'');
  });
  const send=msg=>proc.stdin.write(JSON.stringify({jsonrpc:'2.0',...msg})+'\n');
  function rpc(method,params={}) {
    return new Promise((resolve,reject)=>{
      const id=++sequence;
      const timer=setTimeout(()=>{pending.delete(id);reject(Error('MCP timeout '+method+': '+stderr));},6500);
      pending.set(id,msg=>{
        clearTimeout(timer);
        if(msg.error) reject(Error(msg.error.message));
        else resolve(msg.result);
      });
      send({id,method,params});
    });
  }
  const init=await rpc('initialize',{protocolVersion:version,capabilities:{},clientInfo:{name:'test',version:'1.1'}});
  assert.equal(init.protocolVersion,version);
  assert.equal(init.serverInfo.name,'tsubunova');
  send({method:'notifications/initialized'});
  const raw=(name,args={})=>rpc('tools/call',{name:'tsubunova_'+name,arguments:args});
  async function call(name,args) {
    const res=await raw(name,args);
    assert.ok(!res.isError,res.content[0].text);
    assert.deepEqual(res.structuredContent,JSON.parse(res.content[0].text));
    return res.structuredContent;
  }
  return {rpc,call,raw};
}
test('MCP stdio handshake, schema, resources and discovery',async t=>{
  const {rpc,call}=await connect(t,temp());
  assert.deepEqual(await rpc('ping'),{});
  const {tools}=await rpc('tools/list');
  assert.deepEqual(tools.map(t=>t.name).sort(),['tsubunova_analyze_quality','tsubunova_apply_detail','tsubunova_apply_variation','tsubunova_cast','tsubunova_compare','tsubunova_compose','tsubunova_create','tsubunova_detail_levels','tsubunova_edit','tsubunova_export_card','tsubunova_export_flipbook','tsubunova_export_godot','tsubunova_export_pack','tsubunova_export_sound','tsubunova_export_ue','tsubunova_export_unity','tsubunova_extract_part','tsubunova_get','tsubunova_list','tsubunova_list_parts','tsubunova_material','tsubunova_optimize','tsubunova_preview','tsubunova_preview_multiview','tsubunova_render_sequence','tsubunova_validate','tsubunova_variations']);
  assert.ok(tools.every(t=>t.inputSchema.type==='object' && !t.annotations.openWorldHint));
  const resources=await rpc('resources/list');
  assert.equal(resources.resources.length,2);
  const schema=await rpc('resources/read',{uri:'tsubunova://studio/schema'});
  assert.equal(JSON.parse(schema.contents[0].text).properties.layers.maxItems,24);
  assert.equal((await call('list')).presets.length,6);
  assert.deepEqual((await call('get',{id:'solar-vortex'})).project,presets[0]);
});
test('MCP can narrow the offline catalog using multilingual names and recipe ingredients',async t=>{
  const {call,raw}=await connect(t,temp());
  const filter={group:'recipes',query:'クラゲの傘 ＰＬＡＮＫＴＯＮ'};
  assert.deepEqual((await call('list_parts',filter)).parts.map(p=>p.id),['lantern-jelly']);
  assert.deepEqual((await call('list_parts',{...filter,group:'status'})).parts,[]);
  assert.deepEqual((await call('list_parts',{group:'healing',query:'mending-signs'})).parts.map(p=>p.id),['mending-signs']);
  assert.ok((await raw('list_parts',{query:'x'.repeat(121)})).isError);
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
  assert.equal(all.parts.length,312);
  const combos=await call('list_parts',{group:'recipes'});
  assert.equal(combos.parts.length,72);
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
test('MCP creates, edits, previews and exports shader layers without a provider key',async t=>{
  const {call,raw}=await connect(t,temp());
  const shader='return vec4(r,t,1-t,0);';
  const {id,viewCheck}=await call('create',{name:'Custom',layers:[{name:'Field',motion:'shader',shader}]});
  assert.ok(viewCheck.retention>0);
  assert.deepEqual(viewCheck.warnings,[]);
  const first=(await call('get',{id})).project.layers[0];
  assert.equal(first.count,1);
  assert.equal(first.shader,shader);
  assert.equal(first.life,6);
  assert.equal(first.offset,75);
  assert.equal(first.surface,'shell');
  assert.ok(first.depth>.5);
  const flat=await call('edit',{id,changes:[{index:0,surface:'plane'}]});
  assert.ok(flat.viewCheck.warnings.some(w=>w.code==='flat'));
  assert.deepEqual(flat.viewCheck.planes,[0]);
  const pinned=await call('analyze_quality',{id:flat.id,time:1.521});
  assert.ok(pinned.frames.slice(6).every(f=>f.time===1.521));
  assert.deepEqual(pinned.views.planes,[0]);
  const sweep=await call('analyze_quality',{id:flat.id,detailed:true});
  assert.equal(sweep.frames.length,36);
  assert.ok(sweep.rows.some(r=>r.flags.some(f=>f.code==='flat')));
  const directional=await call('analyze_quality',{id:flat.id,detailed:true,directional:true});
  assert.equal(directional.warnings.some(w=>w.code==='flat'),false);
  assert.deepEqual(directional.frames.map(f=>f.energy),sweep.frames.map(f=>f.energy));
  assert.ok((await raw('analyze_quality',{id,time:0,detailed:true})).isError);
  assert.ok((await raw('analyze_quality',{id,directional:true})).isError);
  assert.equal((await raw('analyze_quality',{id,time:7})).isError,true);
  const short=await call('edit',{id,changes:[{index:0,life:.2}]});
  const angles=await call('preview_multiview',{id:short.id,width:192});
  assert.ok(angles.frames.every(f=>f.time===short.viewCheck.time&&f.time<.2&&f.coverage>.01));
  const polar=await raw('preview',{id,time:.5,pitch:90,size:256});
  assert.equal(polar.content[1].mimeType,'image/png');
  const fail=await raw('edit',{id,changes:[{index:0,shader:'float q = unknown;'}]});
  assert.ok(fail.isError);
  const second=await call('edit',{id,changes:[{index:0,shader:'return vec4(t,0,0,0);'}]});
  assert.notEqual(id,second.id);
  assert.equal((await raw('preview',{id:second.id,size:256,time:1})).content[1].mimeType,'image/png');
  const out=await call('export_ue',{ids:[id,second.id]});
  assert.ok(readFileSync(out.path).includes('kind<18.0'));
  const back=await call('edit',{id,changes:[{index:0,motion:'burst'}]});
  assert.equal((await call('get',{id:back.id})).project.layers[0].shader,undefined);
});

test('Two separate clients share immutable revisions and preserve original layer indices',async t=>{
  const dir=temp(),a=await connect(t,dir),b=await connect(t,dir,'2025-11-25');
  const [x,y]=await Promise.all([a.call('create',azure),b.call('create',azure)]);
  assert.equal(x.id,y.id);
  assert.deepEqual(JSON.parse(readFileSync(x.path,'utf8')),azure);
  const z=await b.call('edit',{id:x.id,settings:{name:'Emerald',duration:8},
    remove:azure.layers.map((_,i)=>i).filter(i=>i!==1),
    changes:[{index:1,color:'#59ff90',count:101}],addLayers:[{name:'ring',motion:'orbit',height:1}]});
  assert.notEqual(z.id,x.id);
  assert.equal(z.particles,201);
  assert.deepEqual((await a.call('get',{id:x.id})).project,azure);
  const {project}=await a.call('get',{id:z.id});
  assert.equal(project.duration,8);
  assert.equal(project.layers[0].color,'#59ff90');
  assert.equal(project.layers[1].motion,'orbit');
  assert.equal((await a.call('validate',{project})).warnings.length,1);
  const page=await b.call('list',{limit:1});
  assert.equal(page.totalSaved,2);
  const second=await a.call('list',{limit:1,offset:page.nextOffset});
  assert.notEqual(page.saved[0].id,second.saved[0].id);
  const zip=await b.call('export_ue',{ids:[z.id,x.id,'solar-vortex']});
  assert.deepEqual(readFileSync(zip.path),archive([project,azure,presets[0]]));
  const godot=await b.call('export_godot',{ids:[x.id,z.id]});
  assert.match(godot.path,/TsubuNova-Godot-[a-f0-9]{20}\.zip$/);
  assert.deepEqual(readFileSync(godot.path),archive([azure,project],'godot'));
  const unity=await b.call('export_unity',{ids:[x.id]});
  assert.deepEqual(readFileSync(unity.path),archive([azure],'unity'));
  assert.equal(unity.pipeline,'builtin');
  for(const pipeline of ['urp','hdrp']) {
    const data=await b.call('export_unity',{ids:[x.id],pipeline});
    assert.equal(data.pipeline,pipeline);
    assert.deepEqual(readFileSync(data.path),archive([azure],'unity',{pipeline}));
  }
  assert.ok((await b.raw('export_unity',{ids:[x.id],pipeline:'other'})).isError);
  assert.deepEqual(zip.effects.map(e=>e.name),['Emerald',azure.name,'Solar Vortex']);
});
test('MCP updates use immutable local manifests and stable game IDs across clients',async t=>{
  const dir=temp(),a=await connect(t,dir),b=await connect(t,dir);
  const original=await a.call('create',{...azure,effectId:'glacier'});
  const edit=await b.call('edit',{id:original.id,settings:{name:'Glacier III',seed:23}});
  for(const method of ['export_ue','export_unity','export_godot']) {
    const first=await a.call(method,{ids:[original.id,'solar-vortex']});
    assert.match(first.manifestId,/^export-[0-9a-f]{20}$/);
    const args={ids:['solar-vortex',edit.id],previousManifestId:first.manifestId,changesOnly:true};
    const next=await b.call(method,args);
    assert.equal(next.effects[0].id,edit.id);
    assert.equal(next.effects[0].effectId,'glacier');
    assert.ok(next.changed.includes('Projects/0.tsubunova.json'));
    assert.ok(!next.changed.includes('Projects/1.tsubunova.json'));
    const same=await a.call(method,{...args,previousManifestId:next.manifestId});
    assert.deepEqual(same.changed,[]);
    for(const previousManifestId of ['../file',original.id,'export-'+'0'.repeat(20)])
      assert.ok((await b.raw(method,{...args,previousManifestId})).isError);
  }
});
test('MCP exports and updates five levels without creating extra revisions',async t=>{
  const {call,raw}=await connect(t,temp());
  const args={ids:['solar-vortex'],allLevels:true};
  for(const method of ['export_ue','export_unity','export_godot']) {
    const {effects,manifestId}=await call(method,args);
    assert.deepEqual(effects.map(e=>e.level),['cinematic','ultra','high','medium','low']);
    for(const row of effects) {
      assert.equal(row.sourceId,'solar-vortex');
      assert.equal(row.effectId,'solar-vortex-'+row.level);
    }
    const patch=await call(method,{...args,previousManifestId:manifestId,changesOnly:true});
    assert.deepEqual(patch.changed,[]);
    assert.ok((await raw(method,{...args,ids:['solar-vortex','storm-engine']})).isError);
  }
  assert.equal((await call('list')).totalSaved,0);
});
test('MCP part packs are repeatable and accept only local project IDs and explicit terms',async t=>{
  const dir=temp(),{call,raw}=await connect(t,dir);
  const saved=await call('create',azure);
  const args={ids:['solar-vortex',saved.id],author:'Artist',title:'../shared',license:'For review',credits:'A & B'};
  const one=await call('export_pack',args);
  assert.equal(one.path,join(dir,'exports','TsubuNova-'+one.sha256.slice(0,20)+'.tsubunova-pack.zip'));
  assert.deepEqual(one,await call('export_pack',args));
  assert.deepEqual(one.ids,args.ids);
  assert.equal(one.unlinkedRecordings,0);
  const pack=await readPartPack(readFileSync(one.path));
  assert.equal(pack.audio.length,0);
  assert.equal(pack.info.credits,args.credits);
  assert.deepEqual(pack.entries.map(e=>e.project),[presets[0],azure]);
  for(const patch of [{ids:[]},{ids:['../private']},{ids:[saved.id,saved.id]},{ids:Array(25).fill(saved.id)},
    {author:' '},{license:''},{license:undefined},{credits:'a'.repeat(513)},{path:'somewhere'},{includeAudio:true}])
    assert.ok((await raw('export_pack',{...args,...patch})).isError);
});

test('MCP exports deterministic WAV mixes from trusted ids with no path inputs',async t=>{
  const {call,raw}=await connect(t,temp());
  const args={id:'solar-vortex',layout:'5.1',style:'game',take:7,yaw:45};
  const output=await call('export_sound',args);
  assert.match(output.path,/TsubuNova-[a-f0-9]{20}\.wav$/);
  const bytes=readFileSync(output.path);
  assert.equal(bytes.length,output.bytes);
  assert.equal(bytes.subarray(0,4).toString(),'RIFF');
  assert.deepEqual([bytes.readUInt16LE(22),bytes.readUInt32LE(24),bytes.readUInt16LE(34)],[6,48000,24]);
  assert.ok(output.events>0&&output.lufs<0);
  assert.deepEqual(await call('export_sound',args),output);
  assert.deepEqual((await call('get',{id:args.id})).project,presets[0]);
  for(const invalid of [{layout:'atmos'},{take:8},{style:'none'},{yaw:361},{path:'x.wav'},{id:'../foley'}])
    assert.equal((await raw('export_sound',{...args,...invalid})).isError,true);
  const edited=await call('edit',{id:args.id,settings:{audio:{take:7,style:'natural'}},changes:[{index:0,sfx:{voice:'ice'}}]});
  const wav=await call('export_sound',{id:edited.id});
  assert.equal(wav.channels,2);
  assert.notEqual(output.sha256,wav.sha256);
  const external=await call('edit',{id:args.id,changes:[{index:0,sfx:{voice:'sample',sample:'a'.repeat(64)}}]});
  const missing=await raw('export_sound',{id:external.id});
  assert.ok(missing.isError);
  assert.match(missing.content[0].text,/editor/);
});
test('MCP publishes repeatable editable cards by id, separate from plain previews',async t=>{
  const {call,raw}=await connect(t,temp());
  const args={id:'solar-vortex',time:1.5,yaw:45,pitch:0,zoom:1,ortho:true};
  const output=await call('export_card',args);
  assert.match(output.path,/TsubuNova-[a-f0-9]{20}\.tsubunova\.png$/);
  const bytes=readFileSync(output.path);
  assert.equal(bytes.length,output.bytes);
  const {project,view}=parseCard(bytes);
  assert.deepEqual(project,presets[0]);
  assert.deepEqual(view,{yaw:Math.PI/4,pitch:0,zoom:1,ortho:true,time:1.5});
  assert.deepEqual(await call('export_card',args),output);
  for(const invalid of [{time:30},{zoom:0},{ortho:1},{path:'other.png'}])
    assert.equal((await raw('export_card',{...args,...invalid})).isError,true);
});
test('MCP produces a deterministic in-chat PNG from Wasm at the requested time',async t=>{
  const {raw,call}=await connect(t,temp());
  const {id}=await call('create',{name:'Blue',preset:'frost-nova'});
  const render=time=>raw('preview',{id,time,size:256});
  const a=await render(.4),b=await render(.4),c=await render(.8);
  assert.equal(a.structuredContent.time,.4);
  const pic=a.content[1];
  assert.equal(pic.type,'image');assert.equal(pic.mimeType,'image/png');
  assert.equal(pic.data,b.content[1].data);assert.notEqual(pic.data,c.content[1].data);
  const png=Buffer.from(pic.data,'base64');
  assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  assert.equal(png.readUInt32BE(16),256);
  const rgb=inflateSync(png.subarray(41,41+png.readUInt32BE(33)));
  assert.equal(rgb.length,256*(3*256+1));
  assert.ok(rgb.some(n=>n>240));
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

test('Cast returns editable timeline links and the contact event without mutating its impact',async t=>{
  const {call,raw}=await connect(t,temp());
  const impactId='frost-nova';
  const source=await call('get',{id:impactId});
  const result=await call('cast',{element:'frost',distance:300,arc:0,radius:40,charge:.5,speed:400,impactId});
  assert.equal(result.shot.hit,true);
  assert.equal(result.shot.end,1.15);
  const {project}=await call('get',{id:result.id});
  assert.equal(project.layers.length,source.project.layers.length+5);
  assert.equal(project.layers[2].travel.x,-260);
  assert.deepEqual(source,await call('get',{id:impactId}));
  const missed=await call('cast',{lateral:-90});
  assert.equal(missed.shot.hit,false);
  assert.ok((await raw('cast',{radius:0})).isError);
  assert.ok((await raw('cast',{impactId,lateral:80})).isError);
});

test('MCP compares all quality levels without writing, then saves a single named level',async t=>{
  const {call,raw}=await connect(t,temp());
  const id='solar-vortex';
  const review=await raw('detail_levels',{id,time:.4});
  assert.ok(!review.isError);
  const {rows,layout,time}=review.structuredContent;
  assert.equal(rows.length,5);
  assert.equal(layout.rows,5);assert.equal(layout.columns,6);
  assert.equal(time,.4);
  assert.equal(review.content[1].mimeType,'image/png');
  assert.equal((await call('list')).totalSaved,0);
  const result=await call('apply_detail',{id,level:'low'});
  assert.equal(result.stats.particles,rows[4].particles);
  assert.equal(result.stats.quads,rows[4].quads);
  assert.ok(result.changed);
  assert.equal((await call('list')).totalSaved,1);
  assert.ok((await raw('apply_detail',{id,level:'max'})).isError);
  assert.ok((await raw('detail_levels',{id,time:30})).isError);
});

test('MCP previews nine candidates without saving, then saves only the requested slot',async t=>{
  const {call,raw}=await connect(t,temp());
  const options={id:'solar-vortex',seed:1618,amount:.8,indices:[0],change:['palette']};
  const original=await call('list');
  const response=await raw('variations',{...options,yaw:45,pitch:30,time:.2});
  assert.ok(!response.isError,response.content[0].text);
  assert.equal(response.content[1].mimeType,'image/png');
  const {slots,layout}=response.structuredContent;
  assert.equal(layout.columns,3);assert.equal(layout.rows,3);
  assert.equal(slots.length,9);
  assert.equal(slots[4].frame.time,.2);
  assert.equal(slots[4].frame.yaw,45);
  assert.deepEqual(original,await call('list'));
  const made=await call('apply_variation',{...options,slot:4});
  const {project}=await call('get',{id:made.id});
  assert.equal(made.theme,slots[4].theme);
  assert.deepEqual(project,variations(presets[0],options)[4].project);
  assert.equal(made.id,(await call('apply_variation',{...options,slot:4})).id);
  assert.ok((await raw('apply_variation',{...options,slot:9})).isError);
  assert.ok((await raw('variations',{...options,time:30})).isError);
  assert.ok((await raw('variations',{...options,indices:[0,0]})).isError);
});

test('MCP analyzes and compares contact sheets and preserves the source when tuning',async t=>{
  const client=await connect(t,temp());
  const id='solar-vortex';
  const a=await client.raw('render_sequence',{id,times:[.3,1,1.1],width:192});
  assert.equal(a.content[1].mimeType,'image/png');
  assert.equal(a.structuredContent.layout.columns,3);
  assert.deepEqual(a.structuredContent.frames.map(f=>f.time),[.3,1,1.1]);
  const b=await client.call('preview_multiview',{id,time:.4});
  assert.equal(b.frames.length,6);
  assert.equal(new Set(b.frames.map(f=>f.time)).size,1);
  const c=await client.call('analyze_quality',{id});
  assert.equal(c.frames.length,12);
  assert.deepEqual(b.frames.map(f=>[f.yaw,f.pitch]),[[0,0],[-90,0],[180,0],[90,0],[0,90],[0,-90]]);
  assert.deepEqual(c.frames.slice(6).map(f=>f.direction),['front','right','back','left','top','bottom']);
  assert.ok(c.summary.retention>0&&c.summary.retention<=1);
  assert.ok(c.summary.coverage>0);
  assert.ok(c.performance.heat.peak>0);
  assert.equal(c.performance.layers.length,presets[0].layers.length);
  const d=await client.call('optimize',{id,maxParticles:125,profile:'mobile'});
  assert.ok(d.before.quads>d.after.quads);
  assert.ok((await client.raw('optimize',{id,profile:'other'})).isError);
  assert.ok(d.after.particles<=125);assert.notEqual(d.id,id);
  const pair=await client.call('compare',{before:id,after:d.id,times:[.2,.7]});
  assert.equal(pair.layout.rows,2);assert.equal(pair.frames.length,4);
  assert.equal((await client.raw('render_sequence',{id,times:[28]})).isError,true);
});

test('Flipbook export preserves straight alpha, frame bounds and timing through MCP and the browser',async t=>{
  const dir=temp(),{call,raw}=await connect(t,dir);
  const options={frames:16,tile:128,start:.02,end:1.12,yaw:70,pitch:8,zoom:1.2,ortho:true,scale:2,samples:2,shutter:.6};
  // Exercise all eight samples on a small animated fixture, keeping the same
  // RPC deadline as other calls even on shared CI runners.
  const {id}=await call('create',{name:'Orbit atlas',layers:[
    {name:'Halo',motion:'orbit',count:64,size:4,glow:1.5,radius:65,height:20,offset:74,turns:1,trail:.08}
  ]});
  const {project}=await call('get',{id});
  const result=await call('export_flipbook',{id,...options});
  assert.equal(result.atlas.width,512);
  assert.equal(result.atlas.fps,16/(options.end-options.start));
  assert.equal(result.atlas.camera.yaw,70);
  const zip=readFileSync(result.path),files=new Map();
  for(let i=0;zip.readUInt32LE(i)===0x04034b50;) {
    const size=zip.readUInt32LE(i+18),n=zip.readUInt16LE(i+26);
    const name=zip.toString('utf8',i+30,i+30+n);
    i+=30+n;
    files.set(name,zip.subarray(i,i+size));i+=size;
  }
  assert.deepEqual(JSON.parse(files.get('Project.tsubunova.json')),project);
  const manifest=JSON.parse(files.get('Atlas.json'));
  assert.deepEqual(manifest.sampling,{scale:2,samples:2,shutter:.6});
  const png=files.get('Atlas.png');
  assert.equal(png.readUInt32BE(16),512);
  assert.equal(png.readUInt32BE(20),512);
  assert.equal(png[25],6);
  const rgba=inflateSync(png.subarray(41,41+png.readUInt32BE(33)));
  const stride=512*4+1;
  assert.equal(rgba.length,512*stride);
  let soft=0,visible=0;
  for(let y=0;y<512;y++) {
    assert.equal(rgba[y*stride],0);
    for(let x=0;x<512;x++) {
      const j=y*stride+4*x+1,alpha=rgba[j+3];
      if(x%128<3||y%128<3||x%128>=125||y%128>=125) assert.equal(alpha,0);
      if(!alpha) assert.equal(rgba[j]+rgba[j+1]+rgba[j+2],0);
      else {visible++;if(alpha<255) soft++;}
    }
  }
  assert.ok(soft>500&&visible>500);
  for(const [i,cell] of manifest.cells.entries()) {
    assert.equal(cell.x,128*(i%4)+2);assert.equal(cell.y,128*Math.floor(i/4)+2);
    assert.equal(cell.time,options.start+(i+.5)*manifest.secondsPerFrame);
  }
  for(const invalid of [{frames:512},{tile:12},{start:2,end:1},{samples:9},{scale:0},{shutter:2},{id:'../../evil'}])
    assert.ok((await raw('export_flipbook',{id,...invalid})).isError);
  const app=server(workspace(dir),{}).listen(0,'127.0.0.1');
  await once(app,'listening');t.after(()=>app.close());
  const origin='http://127.0.0.1:'+app.address().port;
  const req=options=>fetch(origin+'/api/export',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},
    body:JSON.stringify({engine:'flipbook',project,options})});
  assert.equal((await req({...options,frames:50000})).status,400);
  assert.equal((await req({...options,output:'wrong'})).status,400);
  const r=await req(options);
  assert.equal(r.status,200);
  assert.deepEqual(Buffer.from(await r.arrayBuffer()),zip);
});
test('MCP supports a volume shader without manually configuring a renderer',async t=>{
  const {call}=await connect(t,temp());
  const shader='return vec4(heat,abs(z),density,1);';
  const {id}=await call('create',{name:'Gas',layers:[{name:'Fire',motion:'volume',shader}]});
  const {project}=await call('get',{id});
  assert.equal(project.look.quality,'medium');
  assert.equal(project.layers[0].shader,shader);
  const next=await call('edit',{id,changes:[{index:0,motion:'fountain'}]});
  assert.equal((await call('get',{id:next.id})).project.layers[0].shader,undefined);
});

test('The documented MCP edit renders the example and leaves the preset intact',async t=>{
  const {call}=await connect(t,temp());
  const markdown=readFileSync(new URL('../mcp/README.md',import.meta.url),'utf8');
  const request=JSON.parse(markdown.split('```json')[1].split('```')[0]);
  const before=await call('get',{id:request.id});
  const edited=await call('edit',request);
  const after=await call('get',{id:edited.id});
  assert.equal(after.project.name,request.settings.name);
  for(const {index,color} of request.changes) assert.equal(after.project.layers[index].color,color);
  const sheet=await call('render_sequence',{id:edited.id,times:[.5,1,1.5],width:192});
  assert.deepEqual(sheet.frames.map(frame=>frame.time),[.5,1,1.5]);
  assert.deepEqual(await call('get',{id:request.id}),before);
});

test('Extract a branch to an immutable revision and reuse its id in a composition',async t=>{
  const {call,raw}=await connect(t,temp());
  const original=JSON.parse(readFileSync(new URL('../examples/PulseRelay.tsubunova.json',import.meta.url)));
  const {id}=await call('create',original);
  const a=await call('extract_part',{id,root:1,name:'Branch'});
  const b=await call('extract_part',{id,indices:[4,1],name:'Branch'});
  assert.notEqual(a.id,id);
  assert.equal(a.id,b.id);
  assert.deepEqual(a.indices,[1,4]);
  assert.equal(a.start,.75);
  assert.equal(a.graph.nodes[1].start,.18);
  const next=await call('compose',{parts:[{sourceId:a.id,start:.5}]});
  const {project,graph}=await call('get',{id:next.id});
  assert.equal(project.layers[1].sfx.voice,'electric');
  assert.equal(graph.nodes[1].start,.68);
  assert.equal((await call('get',{id})).graph.nodes[4].start,.93);
  for(const options of [{},{indices:[]},{indices:[1,1]},{root:23},{indices:[0],root:0}])
    assert.ok((await raw('extract_part',{id,...options})).isError);
});

test('MCP respects locks and shifts related layers atomically',async t=>{
  const {call,raw}=await connect(t,temp());
  const p=await call('create',{name:'Two',layers:[
    {name:'Flash',motion:'burst',delay:.2,life:1,group:'A'},
    {name:'Dust',motion:'burst',trigger:0,event:'end',delay:.1,group:'A',locked:true}
  ]});
  const shift={indices:[0,1],seconds:.4};
  for(const args of [{shift},{shift:{indices:[0],seconds:.3}},{changes:[{index:0,life:1.6}]},
    {remove:[0]},{remove:[1]},{changes:[{index:1,locked:false,count:60}]}])
    assert.ok((await raw('edit',{id:p.id,...args})).isError);
  const q=await call('edit',{id:p.id,changes:[{index:1,locked:false}]});
  const r=await call('edit',{id:q.id,shift});
  const {project}=await call('get',{id:r.id});
  assert.deepEqual(project.layers.map(l=>l.delay),[.6,.1]);
  assert.equal(project.layers[0].group,'A');
  assert.ok((await raw('edit',{id:q.id,shift,remove:[0]})).isError);
});

test('MCP accepts partial force objects, clears them and prevents inert physics on unrelated paths',async t=>{
  const {call,raw}=await connect(t,temp());
  const args={name:'Wind',layers:[{name:'Drops',motion:'rain',physics:{windX:50,ground:true}}]};
  const a=await call('create',args);
  const physics={pull:-20,spin:100,sphere:15};
  const b=await call('edit',{id:a.id,changes:[{index:0,physics}]});
  assert.deepEqual((await call('get',{id:b.id})).project.layers[0].physics,physics);
  const c=await call('edit',{id:b.id,changes:[{index:0,physics:null}]});
  assert.equal((await call('get',{id:c.id})).project.layers[0].physics,null);
  const d=await call('edit',{id:b.id,changes:[{index:0,motion:'bolt'}]});
  assert.equal((await call('get',{id:d.id})).project.layers[0].physics,undefined);
  for(const physics of [{range:-3},{ground:'true'},{windX:50000},{password:'unused'}])
    assert.ok((await raw('edit',{id:a.id,changes:[{index:0,physics}]})).isError);
});

test('MCP can preview both ends of a particle fade and clear the authored distances',async t=>{
  const {call,raw}=await connect(t,temp());
  const {id}=await call('create',{name:'Fade test',lod:{start:8,end:28},
    layers:[{name:'Ring',motion:'orbit',turns:1,count:100,size:4,offset:75}]});
  const image=async(effect,distance)=>(await raw('preview',{id:effect,time:1,size:256,distance})).content[1].data;
  const meta=await call('preview',{id,distance:32,size:256,time:1});
  assert.equal(meta.retained,25);
  assert.equal(meta.distance,32);
  const a=await image(id,2);
  assert.notEqual(a,await image(id,32));
  const b=await call('edit',{id,settings:{lod:null}});
  assert.equal(a,await image(b.id,32));
  assert.equal((await raw('preview',{id,distance:-1})).isError,true);
  assert.equal((await raw('edit',{id,settings:{lod:{start:8,end:7}}})).isError,true);
});

test('MCP links return the resolved graph and create independent revisions',async t=>{
  const {call,raw}=await connect(t,temp());
  const id='solar-vortex';
  const before=await call('get',{id});
  const link={parent:0,child:1,event:'cue',cueAt:.75,delay:.05};
  const next=await call('edit',{id,link});
  const source=before.project.layers[0];
  const stamp=+((source.delay??0)+source.life*.75+.05).toFixed(8);
  assert.equal(next.graph.nodes[1].start,stamp);
  assert.deepEqual(next.graph.edges.find(e=>e.child===1),link);
  assert.equal(next.graph.nodes[0].name,source.name);
  const detached=await call('edit',{id:next.id,link:{parent:-1,child:1}});
  assert.equal(detached.graph.nodes[1].start,stamp);
  assert.ok(!detached.graph.edges.some(e=>e.child===1));
  assert.deepEqual(await call('get',{id}),before);
  for(const input of [{link:{child:0,parent:1}},{link:{...link,cueAt:2}},{link:{child:2,parent:-1,event:'end'}},
    {link,settings:{seed:12}},{link:{...link,event:'start'}},{link:{child:23,parent:0}}])
    assert.ok((await raw('edit',{id:next.id,...input})).isError);
});
