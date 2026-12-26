import test from 'node:test';
import assert from 'node:assert/strict';
import {skillSample} from '../web/skill-samples.mjs';
import {signals} from '../web/skill.mjs';
import {exportPackage} from '../lib/export.mjs';
import {playbackTable,cppCueMap,managedCueMap} from '../lib/skill-kit.mjs';

const key='TsubuNova/Source/TsubuNova/';
const map=key+'Private/TsubuNovaCueMap.h';
const sound={gameAudio:{mode:'spatial',nearMeters:2.5,farMeters:15}};
const one=skillSample('thunder-lance');
const two=skillSample('rime-arrow');
two.skill.routes.guard='ground';
const render=(projects,context=sound,update)=>exportPackage(projects,'unreal',undefined,update,context);
const sheet=out=>JSON.parse(out.files.get('TsubuNova.audio.json'));

test('exported cue map and Blueprint pool use the ordered mix, including remapped contacts',()=>{
  const out=render([one,two]);
  const audio=sheet(out);
  const table=playbackTable([one,two],audio);
  assert.equal(table.first,0);
  assert.equal(table.near,2.5);
  assert.equal(table.far,15);
  assert.equal(out.files.get(map).toString(),cppCueMap(table));
  assert.ok(out.files.has(key+'Public/TsubuNovaSkillPool.h'));
  assert.ok(out.files.has(key+'Private/TsubuNovaSkillPool.cpp'));
  assert.ok(out.files.has(key+'Private/TsubuNovaSkillAudio.h'));
  assert.ok(out.files.get('README.txt').includes('Resolve Shot'));
  for(const [i,clip] of audio.clips.entries()) {
    assert.equal(table.rows[i].track,i);
    for(const [j,key] of signals.entries()) {
      const id=clip.events.skill.routes[key];
      const cue=clip.events.named.find(c=>c.id===id);
      assert.deepEqual(table.rows[i].spans.slice(j*2,j*2+2),[cue.startSample,cue.endSample]);
    }
  }
  const patch=render([two,one],sound,{previous:out.manifest,changesOnly:true});
  assert.deepEqual(patch.summary.changed,[]);
  assert.ok(!out.files.get(map).includes(one.name));
});

test('unbound effects stay silent and the five distance levels share one fixed track',()=>{
  const plain=structuredClone(one);
  delete plain.skill;
  const off=render([plain,two],{});
  const silent=playbackTable([plain,two]);
  assert.equal(silent.first,1);
  assert.ok(silent.rows.every(r=>r.track===-1));
  assert.equal(off.files.get(map).toString(),cppCueMap(silent));
  assert.equal(playbackTable([plain]).first,-1);
  const levels=render([two],{gameAudio:{mode:'stereo'}},{allLevels:true});
  const clips=Array.from({length:5},(_,i)=>
    JSON.parse(levels.files.get('Projects/'+i+'.tsubunova.json')));
  const shared=playbackTable(clips,sheet(levels));
  assert.equal(shared.channels,2);
  assert.ok(shared.rows.every(r=>r.track===0));
  assert.equal(levels.files.get(map).toString(),cppCueMap(shared));
});

test('the generated source never takes paths, code or arbitrary offsets from metadata',()=>{
  const meta=sheet(render([one]));
  const invalid=change=>{
    const copy=structuredClone(meta);
    change(copy.clips[0]);
    assert.throws(()=>playbackTable([one],copy),/Invalid skill/);
  };
  invalid(c=>{c.file='../Clip0.wav';});
  invalid(c=>{c.index=99;});
  invalid(c=>{c.frames++;});
  invalid(c=>{c.events.named[1].startSample++;});
  invalid(c=>{c.events.skill.routes.hit='guard';});
});

test('only the sound-enabled skill tracks are staged in UE builds',()=>{
  const plain=structuredClone(one);
  delete plain.skill;
  const matches=out=>out.files.get(key+'TsubuNova.Build.cs').toString().match(/new int\[\] \{ (.*?) \}/)[1];
  assert.equal(matches(render([plain,two])),'1');
  assert.equal(matches(render([one,two])),'0, 1');
  assert.equal(matches(render([two],sound,{allLevels:true})),'0');
  assert.equal(matches(render([one],{})),'');
  assert.equal(matches(render([plain])),'');
});

test('all Unity pipelines ship a prefab builder and matching runtime in the exported namespace',()=>{
  for(const pipeline of ['builtin','urp','hdrp']) {
    const out=exportPackage([one,two],'unity',{pipeline},undefined,sound);
    const {files}=out;
    const read=name=>files.get('Assets/TsubuNova/'+name+'.cs').toString();
    for(const name of ['TsubuNovaEffect','TsubuNovaSkillPool','Editor/TsubuNovaPrefab','TsubuNovaSkillRuntime']) {
      assert.match(read(name),/^namespace TsubuNova\s*\{/m);
      assert.doesNotMatch(read(name),/UnityTemplate/);
    }
    assert.match(read('Editor/TsubuNovaPrefab'),/GenerateUniqueAssetPath\("Assets\/TsubuNova Skill Pool\.prefab"\)/);
    assert.match(read('TsubuNovaSkillPool'),/Resources\.Load<AudioClip>\("TsubuNova\/Audio\/Clip"\+row\.Track\)/);
    assert.equal(read('TsubuNovaCueMap'),managedCueMap(playbackTable([one,two],sheet(out))));
    assert.ok(files.get('README.txt').includes('Create Skill Pool Prefab'));
  }
});

test('GDScript uses the exported pool and both managed runtimes agree on silent and audible shots',()=>{
  const plain=structuredClone(one);
  delete plain.skill;
  for(const clips of [[plain],[plain,two]]) for(const ctx of [{},{gameAudio:{mode:'stereo'}}]) {
    const [gd,cs]=['godot','unity'].map(engine=>exportPackage(clips,engine,undefined,undefined,ctx));
    const addon=name=>gd.files.get('addons/tsubunova/'+name+'.cs').toString();
    const unity=name=>cs.files.get('Assets/TsubuNova/'+name+'.cs').toString();
    const table=playbackTable(clips,ctx.gameAudio?sheet(gd):undefined);
    assert.equal(addon('TsubuNovaCueMap'),managedCueMap(table));
    assert.equal(addon('TsubuNovaCueMap'),unity('TsubuNovaCueMap'));
    assert.equal(addon('TsubuNovaSkillRuntime'),unity('TsubuNovaSkillRuntime'));
    assert.match(addon('GameWave'),/res:\/\/Audio\/Clip\{track\}\.wav/);
    assert.match(addon('TsubuNovaSkillPool'),/public bool ResolveShot/);
    assert.ok(gd.files.get('SkillArena.tscn').includes('res://addons/tsubunova/TsubuNovaSkillPool.cs'));
    assert.ok(gd.files.get('SkillArena.gd').includes('pool.ResolveShot(ticket, branch, point)'));
    assert.ok(gd.files.get('README.txt').includes('SkillArena.tscn'));
    assert.equal(gd.files.has('Audio/Clip0.wav'),Boolean(ctx.gameAudio));
  }
});
