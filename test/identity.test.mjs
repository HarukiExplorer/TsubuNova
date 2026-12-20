import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {workspace} from '../lib/workspace.mjs';
import {detailLevels} from '../web/detail.mjs';
import {once} from 'node:events';
import {server} from '../server.mjs';
import {presets} from '../web/presets.mjs';
import {mergeEdit} from '../web/editing.mjs';
import {effectId,levelId,validEffectId} from '../web/effect-id.mjs';
import {parseProject,serializeProject,validate,generationSchema} from '../web/project.mjs';
import {exportPackage,archive} from '../lib/export.mjs';
import {manifestName,identities,planUpdate} from '../lib/export-manifest.mjs';

const first={...presets[0],effectId:'cast_1'},second={...presets[1],effectId:'land-1'};
test('Schema compatibility follows the wire format across producer versions',()=>{
  const {manifest}=exportPackage([first],'godot');
  const update=previous=>planUpdate([first],'godot',null,{previous,changesOnly:true});
  for(const version of ['4.3.0','4.12.4','5.0.0','10.3.5']) {
    const previous={...manifest,version};
    const result=update(previous);
    assert.equal(result.effects[0].effectId,'cast_1');
    assert.equal(result.base.version,version);
    assert.throws(()=>update({...previous,format:'tsubunova.export/2'}));
    assert.throws(()=>update({...previous,engine:'unity'}));
    assert.throws(()=>update({...previous,unknown:true}));
  }
  for(const version of [5,'','5','5.0','05.0.0','5.-1.0','3.9.0','6.0.0\n',null])
    assert.throws(()=>update({...manifest,version}));
});

test('Game IDs are optional, strict and independent of names and generator output',()=>{
  assert.ok(!Object.hasOwn(generationSchema.properties,'effectId'));
  assert.equal(effectId(presets[0]),'solar-vortex');
  for(const name of ['魔法','폭발','123','---','étoile','0'.repeat(48)]) assert.ok(validEffectId(effectId({name})));
  assert.equal(parseProject(serializeProject(first)).effectId,'cast_1');
  assert.equal(mergeEdit(first,{...first,name:'New name',effectId:'new-key'}).effectId,'cast_1');
  assert.equal(mergeEdit(presets[0],first).effectId,undefined);
  for(const effectId of ['',null,0,'7','a\n','a"','A','a.b','a'.repeat(49),'雪','a/b','a '])
    assert.throws(()=>validate({...first,effectId}));
  assert.throws(()=>identities([first,first]));
  const legacy=exportPackage([presets[0],presets[0]]);
  assert.equal(new Set(legacy.manifest.effects.map(x=>x.effectId)).size,2);
  assert.throws(()=>exportPackage([presets[0],presets[0]],'unreal',{}, {previous:legacy.manifest}));
});

test('A patch reconstructs the exact fresh export after a rename, edit, reorder and addition',()=>{
  for(const [engine,pipeline] of [['unreal'],['unity','builtin'],['unity','urp'],['unity','hdrp'],['godot']]) {
    const options=pipeline?{pipeline}:undefined;
    const build=(ps,previous,changesOnly=false)=>exportPackage(ps,engine,options,{previous,changesOnly});
    const base=build([first,second]),previous=JSON.parse(base.files.get(manifestName));
    const same=build([second,first],previous,true);
    assert.deepEqual(same.order,[1,0]);
    assert.deepEqual(same.summary.changed,[]);
    assert.deepEqual([...same.files.keys()],['TsubuNova.changes.json',manifestName]);
    const edited={...first,name:'New name',seed:1001};
    const patch=build([second,presets[2],edited],previous,true);
    assert.deepEqual(patch.order,[2,0,1]);
    assert.equal(patch.manifest.effects[0].effectId,'cast_1');
    assert.ok(patch.files.has('Projects/0.tsubunova.json'));
    assert.ok(!patch.files.has('Projects/1.tsubunova.json'));
    const fresh=build([edited,second,presets[2]]);
    const rebuilt=new Map([...base.files,...patch.files]);
    rebuilt.delete('TsubuNova.changes.json');
    assert.deepEqual(rebuilt,fresh.files);
    const src=Array.from(fresh.files).find(([path])=>/TsubuNovaEffect(?:Actor\.h|\.cs)$/.test(path))[1].toString();
    assert.match(src,/bool SelectEffect\(/);
    assert.throws(()=>build([first],previous));
    assert.throws(()=>build([first,{...second,effectId:'other'}],previous));
  }
});

test('Removed baked geometry is identified without writing or deleting old paths',()=>{
  const rock=parseProject(readFileSync(new URL('../examples/Stone.tsubunova.json',import.meta.url),'utf8'));
  const old=exportPackage([{...rock,effectId:first.effectId}]);
  const patch=exportPackage([first,second],'unreal',undefined,{previous:old.manifest,changesOnly:true});
  const changes=JSON.parse(patch.files.get('TsubuNova.changes.json'));
  assert.ok(changes.retired.some(k=>k.startsWith('Meshes/')));
  assert.ok(changes.retired.includes('TsubuNova.tnlive'));
  assert.deepEqual(changes.retired,patch.summary.retired);
  assert.ok(changes.retired.every(k=>old.files.has(k)&&!patch.files.has(k)));
});

test('Malformed or unrelated manifests and incomplete requests are rejected',()=>{
  const {manifest}=exportPackage([first],'unity',{pipeline:'urp'});
  const build=update=>exportPackage([first],'unity',{pipeline:'urp'},update);
  assert.throws(()=>build({changesOnly:true}));
  assert.throws(()=>build({previous:manifest,changesOnly:'yes'}));
  assert.throws(()=>build({path:'relative'}));
  for(const previous of [null,{},[],{...manifest,format:'other'},{...manifest,version:'3.0.0'},
    {...manifest,engine:'godot'},{...manifest,pipeline:'hdrp'},{...manifest,effects:[]},
    {...manifest,effects:[{...manifest.effects[0],index:1}]},
    {...manifest,files:{}},...['../bad','/abs','user.txt','Assets/user.txt'].map(k=>({...manifest,
      files:{...manifest.files,[k]:'0'.repeat(64)}}))]) assert.throws(()=>build({previous}));
});

test('Editor updates are same-origin bounded ZIPs and can be applied repeatedly',async t=>{
  const app=server({},{}).listen(0,'127.0.0.1');await once(app,'listening');t.after(()=>app.close());
  const origin='http://127.0.0.1:'+app.address().port;
  const request=(update,source=origin,engine='godot')=>fetch(origin+'/api/update-export',{method:'POST',
    headers:{origin:source,'content-type':'application/json'},body:JSON.stringify({project:first,engine,update})});
  const previous=exportPackage([first],'godot').manifest;
  const update={previous,changesOnly:true};
  assert.equal((await request(update,'https://example.org')).status,403);
  assert.equal((await request(update,origin,'card')).status,400);
  assert.equal((await request({})).status,400);
  assert.equal((await request({previous:'A'.repeat(215000)})).status,413);
  const response=await request(update);
  assert.equal(response.status,200);
  assert.deepEqual(Buffer.from(await response.arrayBuffer()),archive([first],'godot',undefined,update));
});

const tiers=['cinematic','ultra','high','medium','low'];
test('Each game target exports exactly the previewed levels with stable IDs and patch support',()=>{
  const source=serializeProject(first);
  const levels=detailLevels(first);
  for(const [engine,pipeline] of [['unreal'],['unity','builtin'],['unity','urp'],['unity','hdrp'],['godot']]) {
    const build=(p,previous)=>exportPackage([p],engine,pipeline?{pipeline}:undefined,{allLevels:true,previous,changesOnly:!!previous});
    const {files,manifest}=build(first);
    assert.deepEqual(manifest.effects.map(x=>x.effectId),tiers.map(t=>'cast_1-'+t));
    for(const [i,{project,id}] of levels.entries()) {
      const clip=parseProject(files.get('Projects/'+i+'.tsubunova.json').toString());
      assert.deepEqual(clip,{...project,effectId:'cast_1-'+id});
      assert.ok(files.has('Live/'+i+'/TsubuNova.tnack'));
      assert.ok(files.has('Live/'+i+'/TsubuNova.tnlive'));
    }
    assert.equal(build(first,manifest).files.size,2);
    const next={...first,seed:125,name:'Next'};
    const patch=build(next,manifest);
    const restored=new Map([...files,...patch.files]);
    restored.delete('TsubuNova.changes.json');
    assert.deepEqual(restored,build(next).files);
    assert.throws(()=>build(second,manifest));
  }
  assert.equal(serializeProject(first),source);
});

test('Long keys remain bounded and five-level updates cannot replace an unrelated library',()=>{
  const key='w'.repeat(47),a={...first,effectId:key+'0'},b={...first,effectId:key+'1'};
  const ids=tiers.map(level=>levelId(a,level));
  assert.ok(ids.every(validEffectId));
  assert.notEqual(ids[0],levelId(b,'cinematic'));
  assert.equal(ids[0].length,48);
  const build=(projects,allLevels,previous)=>exportPackage(projects,'godot',undefined,{allLevels,previous});
  assert.deepEqual(build([a],true).manifest.effects.map(x=>x.effectId),ids);
  assert.equal(build([a],false).manifest.effects.length,1);
  assert.throws(()=>build([first,second],true));
  assert.throws(()=>build([a],true,build([{...a,effectId:ids[0]}],false).manifest));
  for(const value of [null,0,'true',{},[]]) assert.throws(()=>build([a],value));
});

test('CLI and MCP share the game IDs and do not invent new workspace revisions',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'tsubunova-levels-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const store=workspace(dir),ids=['solar-vortex'];
  const full=await store.exportUnity(ids,'urp',{allLevels:true});
  assert.deepEqual(full.effects.map(row=>row.level),tiers);
  assert.ok(full.effects.every(row=>row.sourceId===ids[0]&&!Object.hasOwn(row,'id')));
  const patch=await store.exportUnity(ids,'urp',{allLevels:true,previousManifestId:full.manifestId,changesOnly:true});
  assert.deepEqual(patch.changed,[]);
  const run=(...args)=>execFileSync(process.execPath,[fileURLToPath(new URL('../scripts/export.mjs',import.meta.url)),
    '--engine','unity','--pipeline','urp','--levels',...args,'source.json'],{cwd:dir});
  writeFileSync(join(dir,'source.json'),serializeProject(presets[0]));
  run();
  const zip=name=>readFileSync(join(dir,'output','TsubuNova-Unity-URP-Levels'+name+'.zip'));
  assert.deepEqual(zip(''),readFileSync(full.path));
  run('--previous',join('exports',full.manifestId+'.manifest.json'),'--changes-only');
  assert.deepEqual(zip('-Patch'),readFileSync(patch.path));
});

test('A CLI plan writes nothing and the audio ZIP matches the MCP workspace',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'tsubunova-game-plan-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const project={...presets[0],duration:.5};
  const file='project with spaces.json';
  writeFileSync(join(dir,file),serializeProject(project));
  const cli=fileURLToPath(new URL('../scripts/export.mjs',import.meta.url));
  const run=(...args)=>execFileSync(process.execPath,[cli,...args,file],{cwd:dir,stdio:'pipe'});
  const flags=['--engine','godot','--game-audio','spatial','--near','2','--far','20'];
  const plan=JSON.parse(run('--plan',...flags));
  assert.equal(plan.engine,'godot');
  assert.equal(plan.gameAudio.wavBytes,44+24000*2);
  assert.throws(()=>run('--plan','--game-audio','stereo','--far','10'));
  assert.throws(()=>run('--game-audio','spatial','--near','12','--far','12'));
  assert.throws(()=>run('--plan','--plan'));
  assert.equal(existsSync(join(dir,'output')),false);
  const store=workspace(dir),id=(await store.save(project)).id;
  const gameAudio={mode:'spatial',nearMeters:2,farMeters:20};
  const saved=await store.exportGodot([id],{gameAudio});
  run(...flags);
  const zip=kind=>readFileSync(join(dir,'output','TsubuNova-Godot-Spatial'+kind+'.zip'));
  assert.deepEqual(zip(''),readFileSync(saved.path));
  const manifest=join('exports',saved.manifestId+'.manifest.json');
  run(...flags,'--previous',manifest,'--changes-only');
  const patch=zip('-Patch');
  assert.equal(patch.readUInt16LE(patch.length-12),2);
});
