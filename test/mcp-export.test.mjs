import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {readFileSync,readdirSync} from 'node:fs';
import {spatialFixture} from './fixtures.mjs';
import {join} from 'node:path';
import {inflateSync} from 'node:zlib';
import {workspace} from '../lib/workspace.mjs';
import {archive} from '../lib/export.mjs';
import {readPartPack} from '../web/part-pack.mjs';
import {parseCard} from '../web/card.mjs';
import {presets} from '../web/presets.mjs';
import {server} from '../server.mjs';
import {connect,temp,azure} from './mcp-client.mjs';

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
  const clip=await call('export_flipbook',{id,trim:true,frames:16,tile:128,zoom:.25});
  assert.equal(clip.atlas.trim.originalTile,128);
  assert.ok(clip.atlas.trim.inset>0);
  assert.equal(clip.atlas.tile+clip.atlas.trim.inset*2,128);
  assert.equal(clip.atlas.width,4*clip.atlas.tile);
  for(const invalid of [{trim:2},{frames:512},{tile:12},{start:2,end:1},{samples:9},{scale:0},{shutter:2},{id:'../../evil'}])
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

test('MCP can estimate a five-level export without writing files and clear only cached bytes',async t=>{
  const dir=temp(),{call,raw}=await connect(t,dir);
  const ids=['solar-vortex'];
  const before=readdirSync(dir);
  const plan=await call('plan_export',{ids,engine:'godot',allLevels:true});
  assert.equal(plan.clips.length,5);
  assert.equal(plan.compatibility.target,'Godot 4.8 .NET');
  assert.equal(plan.compatibility.checks[0].code,'godot');
  assert.equal(plan.clips[0].level,'cinematic');
  assert.equal(plan.clips[4].level,'low');
  assert.deepEqual(readdirSync(dir),before);
  assert.ok((await raw('plan_export',{ids,engine:'godot',pipeline:'urp'})).isError);
  assert.ok((await raw('plan_export',{ids,engine:'other'})).isError);
  const source=spatialFixture();source.duration=.5;source.look.quality='low';
  const rock=await call('create',source);
  const args={ids:[rock.id],engine:'unity',pipeline:'urp'};
  const file=await call('export_unity',{ids:args.ids,pipeline:'urp'});
  const again=await call('plan_export',{...args,previousManifestId:file.manifestId,changesOnly:true});
  assert.equal(again.compatibility.target,'Unity 6 · URP');
  assert.ok(again.compatibility.checks.some(c=>c.code==='patch'));
  assert.equal(again.clips[0].cachedMeshes,1);
  assert.equal(again.clips[0].cachedVolume,true);
  assert.ok((await call('clear_export_cache')).bytesFreed>0);
  assert.equal((await call('plan_export',args)).clips[0].cachedMeshes,0);
  assert.equal(readFileSync(file.path).length,file.bytes);
  assert.equal((await call('get',{id:rock.id})).id,rock.id);
});

test('Plan and export game audio with matching options over MCP without exposing a file selector',async t=>{
  const dir=temp(),{call,raw}=await connect(t,dir);
  const one=await call('edit',{id:'solar-vortex',settings:{duration:.5}});
  const ids=[one.id],gameAudio={mode:'spatial',nearMeters:1,farMeters:36};
  const plan=await call('plan_export',{ids,engine:'godot',gameAudio});
  assert.equal(plan.gameAudio.wavBytes,44+24000*2);
  const project=(await call('get',{id:one.id})).project;
  for(const [target,tool] of [['godot','export_godot'],['unity','export_unity'],['unreal','export_ue']]) {
    const file=await call(tool,{ids,gameAudio});
    assert.deepEqual(file.gameAudio,plan.gameAudio);
    assert.deepEqual(readFileSync(file.path),archive([project],target,undefined,undefined,{gameAudio}));
    const patch=await call(tool,{ids,gameAudio,previousManifestId:file.manifestId,changesOnly:true});
    assert.equal(patch.changed.length,0);
  }
  const linked=await call('edit',{id:one.id,changes:[{index:0,sfx:{voice:'sample',sample:'a'.repeat(64)}}]});
  assert.ok((await raw('plan_export',{ids:[linked.id],engine:'unity',gameAudio})).isError);
  assert.ok((await raw('export_ue',{ids:[linked.id],gameAudio})).isError);
  for(const invalid of [{mode:'surround'},{...gameAudio,file:'sound.wav'},{...gameAudio,pcm:'AAAA'},
    {...gameAudio,farMeters:.5},{mode:'stereo',nearMeters:1}])
    assert.ok((await raw('export_godot',{ids,gameAudio:invalid})).isError);
});
