import test from 'node:test';
import assert from 'node:assert/strict';
import {catalogs,language,setLanguage} from '../web/i18n.mjs';
import {studyIds,studyInfo,factoryProject,factoryPreview,studyReplay} from '../web/impact-studies.mjs';
import {skillIds,skillSample} from '../web/skill-samples.mjs';
import {readShot,prepareShot,shotMoment} from '../web/shot-record.mjs';
import {parseProject,serializeProject} from '../web/project.mjs';
import {shaderPlan} from '../web/shader.mjs';
import {gameCues} from '../web/timeline-range.mjs';
import {camera,referenceFrame} from '../web/renderer.mjs';
import {mixSound} from '../web/mix.mjs';
import {shotAudio} from '../web/shot-audio.mjs';
import {soundBank} from '../lib/game-audio.mjs';
import {entries} from '../lib/export.mjs';
import {getSimulation} from '../mcp/preview.mjs';

test('ten independent impact examples preserve the ten factory skills and export to each engine',()=>{
  assert.equal(studyIds.length,10);
  assert.equal(new Set([...studyIds,...skillIds]).size,20);
  assert.deepEqual(studyIds.map(id=>studyInfo(id).sample),skillIds);
  for(const id of skillIds) assert.deepEqual(factoryProject(id),skillSample(id));
  for(const bad of ['__proto__','constructor','toString','missing']) {
    assert.equal(studyInfo(bad),null);
    assert.throws(()=>factoryProject(bad));
    assert.throws(()=>studyReplay(bad,{}));
  }
  const initial=language();
  try {
    for(const lang of Object.keys(catalogs)) {
      setLanguage(lang);
      for(const id of studyIds) {
        const project=factoryProject(id);
        assert.equal(project.effectId,id);
        assert.equal(project.name,catalogs[lang]['skill.name.'+id]);
        assert.deepEqual(parseProject(serializeProject(project)),project);
      }
    }
  } finally {setLanguage(initial);}
  const batch=studyIds.map(factoryProject);
  assert.ok(shaderPlan(batch).programs.length<=32);
  for(const target of ['unreal','unity','godot']) assert.ok(entries(batch,target).size>10);
});

test('every featured replay follows its own camera path and plays the chosen contact with sound',()=>{
  const bank=soundBank();
  for(const id of studyIds) {
    const {branch,options}=studyInfo(id);
    const {project,trimmed}=factoryPreview(id,branch,options);
    assert.equal(trimmed,0);
    assert.deepEqual(project,factoryProject(id));
    options.normal[0]=17;
    assert.notDeepEqual(studyInfo(id).options,options);
    assert.deepEqual(gameCues(project).map(c=>c.id),['charge','release','hit','guard','ground','cancel']);
    const record=studyReplay(id,project);
    const shot=prepareShot(project,readShot(project,JSON.stringify(record)));
    assert.deepEqual(shot.plan.parts.map(p=>p.signal),['charge','release',branch]);
    const contact=shot.plan.parts.at(-1);
    assert.equal(shotMoment(shot,contact.at+.1).sample.signal,branch);
    assert.notEqual(shotMoment(shot,0).view.yaw,shotMoment(shot,contact.at).view.yaw);
    const samples=shotAudio(shot,mixSound(project,bank).channels);
    for(const channel of samples)
      assert.ok(channel.subarray(Math.ceil(contact.at*48000)).some(v=>Math.abs(v)>.01),id);
  }
});

test('impacts stay visible from the front, back, sides, above and below',async()=>{
  const q=Math.PI/2;
  const views=[[0,0],[q,0],[2*q,0],[-q,0],[0,q],[0,-q]];
  const w=132,h=88;
  for(const id of studyIds) {
    const p=factoryProject(id),core=await getSimulation(p);
    const {branch,portrait}=studyInfo(id);
    const cue=gameCues(p).find(c=>c.id===branch);
    core.set(p);
    for(const fraction of [.125,portrait.fraction,.52]) {
      const at=cue.start+(cue.end-cue.start)*fraction;
      const light=views.map(([yaw,pitch])=>{
        const cam=camera({yaw,pitch,zoom:1.08,ortho:false},p,w,h);
        const pixels=referenceFrame(core.frame(p.seed,at,cam),cam,h,w,core);
        let sum=0;
        for(const v of pixels) if(v>40) sum+=v-40;
        return sum;
      });
      assert.ok(Math.min(...light)>400&&Math.min(...light)>.4*Math.max(...light),
        [id,fraction,...light].join(' '));
    }
  }
});
