import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {once} from 'node:events';
import {server} from '../server.mjs';
import {presets} from '../web/presets.mjs';
import {mergeEdit} from '../web/editing.mjs';
import {effectId,validEffectId} from '../web/effect-id.mjs';
import {parseProject,serializeProject,validate,generationSchema} from '../web/project.mjs';
import {exportPackage,archive} from '../lib/export.mjs';
import {manifestName,identities} from '../lib/export-manifest.mjs';

const first={...presets[0],effectId:'cast_1'},second={...presets[1],effectId:'land-1'};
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
