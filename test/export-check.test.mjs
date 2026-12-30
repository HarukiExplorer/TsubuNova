import test from 'node:test';
import assert from 'node:assert/strict';
import {planExport,exportPackage} from '../lib/export.mjs';
import {planUpdate} from '../web/export-plan.mjs';
import {compatibility} from '../web/export-compatibility.mjs';
import {catalogs,setLanguage} from '../web/i18n.mjs';
import {skillSample} from '../web/skill-samples.mjs';
import {presets,makeLayer} from '../web/presets.mjs';
import {lookDefaults} from '../web/project.mjs';
import {composeParts} from '../web/parts.mjs';

const skill=skillSample('thunder-lance');
const gameAudio={mode:'spatial'};
const codes=result=>result.checks.map(c=>c.code);
const shots=[skill,presets[0]];

test('the editor and the read-only export plan agree on setup for each game target',()=>{
  for(const engine of ['unreal','unity','godot']) {
    const opts=engine==='unity'?{pipeline:'hdrp'}:undefined;
    const plan=planUpdate(shots,engine,opts?.pipeline??null);
    const silent=planExport(shots,engine,opts).compatibility;
    assert.equal(silent.skills,1);
    assert.ok(codes(silent).includes('muted'));
    const result=planExport(shots,engine,opts,undefined,{gameAudio}).compatibility;
    assert.deepEqual(result,compatibility(plan,gameAudio));
    assert.equal(result.skills,1);
    for(const code of [engine,'pool-'+engine,'audio-'+engine,'events','collision'])
      assert.ok(codes(result).includes(code));
    assert.ok(!codes(result).includes('muted'));
    assert.ok(!JSON.stringify(result).includes(skill.name));
    assert.equal(planExport([skill],engine,opts,{allLevels:true}).compatibility.skills,5);
  }
});

test('check only enabled scene features and use pipeline-specific actions in all languages',()=>{
  const first=structuredClone(presets[0]);
  first.look={...lookDefaults,quality:'high',contactFade:6};
  first.layers=[
    makeLayer('smoke','volume','#ffcc89','#dc5145',{count:160,size:19,life:.5,radius:0,height:12}),
    makeLayer('lens','horizon','#efa127','#704024',{count:1,life:.5})
  ];
  const blade=composeParts([{id:'silver-fang'}]);
  try {
    for(const lang of Object.keys(catalogs)) {
      setLanguage(lang);
      for(const pipeline of ['builtin','urp','hdrp']) {
        const info=planExport([first,blade],'unity',{pipeline}).compatibility;
        assert.ok(info.depth&&info.lens&&info.volume);
        assert.equal(info.skills,0);
        assert.deepEqual(codes(info),['unity','depth-unity',pipeline==='builtin'?'lens':'lens-'+pipeline,'volume','weapon']);
        assert.ok(info.checks.every(c=>c.message&&!c.message.includes('{')));
      }
      for(const row of planExport([skill],'godot',undefined,undefined,{gameAudio}).compatibility.checks)
        assert.ok(row.message&&!row.message.includes('{'));
      const pixi=planExport([first,skill],'pixi3d').compatibility;
      assert.deepEqual(pixi,compatibility(planUpdate([first,skill],'pixi3d',null),null));
      assert.equal(pixi.skills,1);
      assert.equal(pixi.playableSkills,0);
      assert.deepEqual(codes(pixi),['pixi3d-setup','pixi3d-package','pixi3d-skills','pixi3d-volume']);
      assert.ok(pixi.checks.every(c=>c.message&&!c.message.includes('{')));
    }
  } finally {setLanguage('en');}
  first.layers[1].enabled=false;
  first.look={...first.look,quality:'legacy',contactFade:0};
  const remaining=planExport([first],'unity',{pipeline:'urp'}).compatibility;
  assert.deepEqual(codes(remaining),['unity']);
});

test('warn about retiring WAVs and empty scores without reading paths from a manifest',()=>{
  const plain=structuredClone(presets[0]);
  for(const layer of plain.layers) layer.sfx={voice:'silent'};
  const muted=planExport([plain],'godot',undefined,undefined,{gameAudio});
  assert.ok(codes(muted.compatibility).includes('silent'));
  const previous=exportPackage([plain],'godot',undefined,undefined,{gameAudio}).manifest;
  const update={previous,changesOnly:true};
  const next=planExport([plain],'godot',undefined,update).compatibility;
  assert.deepEqual(codes(next),['godot','patch','retire']);
  assert.throws(()=>planUpdate([plain],'unreal',null,update));
  previous.files['../outside.txt']='a'.repeat(64);
  assert.throws(()=>planUpdate([plain],'godot',null,update));
});
