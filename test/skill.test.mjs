import test from 'node:test';
import assert from 'node:assert/strict';
import {gameCues} from '../web/timeline-range.mjs';
import {skillIds,skillSample} from '../web/skill-samples.mjs';
import {signals,contacts,signalSkill,bindSkill,defaultSkill} from '../web/skill.mjs';
import {parseProject,serializeProject,requestText,validate} from '../web/project.mjs';
import {mergeEdit} from '../web/editing.mjs';
import {castStatus} from '../web/cast.mjs';
import {catalogs,language,setLanguage} from '../web/i18n.mjs';
import {projectFeatures} from '../web/capabilities.mjs';
import {shaderPlan} from '../web/shader.mjs';
import {timeline,continuous} from '../web/timing.mjs';
import {camera,referenceFrame} from '../web/renderer.mjs';
import {cueSheet,layouts,skillCuts} from '../web/score.mjs';
import {mixSound} from '../web/mix.mjs';
import {soundBank} from '../lib/game-audio.mjs';
import {renderCard} from '../lib/card.mjs';
import {parseCard} from '../web/card.mjs';
import {entries} from '../lib/export.mjs';
import {getSimulation} from '../mcp/preview.mjs';
import {godotSkillFixtures} from './fixtures.mjs';

test('ten complete skills with stable ids, localizable names, distinct impacts and sound',()=>{
  assert.equal(new Set(skillIds).size,10);
  const names=new Set(),impacts=new Set(),blocks=new Set(),voices=new Set();
  for(const id of skillIds) {
    const p=skillSample(id),cues=gameCues(p),resolved=timeline(p.layers);
    assert.deepEqual(parseProject(serializeProject(p)),p);
    assert.ok(projectFeatures(p).some(f=>f.key==='skill'));
    assert.equal(p.effectId,id);
    names.add(p.name);
    assert.equal(castStatus(p),'hit');
    assert.deepEqual(cues.map(c=>c.id),signals);
    assert.deepEqual(cues.map(c=>c.loop),[true,false,false,false,false,false]);
    assert.equal(cues.at(-1).end,p.duration);
    assert.ok(resolved.every(l=>!continuous(l)));
    const sound=cueSheet(p);
    voices.add(sound.map(c=>c.kind).join(' '));
    for(const {start,end,id:signal} of cues) {
      const layers=resolved.filter(l=>l.delay>=start-1e-6&&l.delay<end-1e-6);
      assert.ok(layers.length>=2,id+' '+signal);
      assert.ok(layers.every(l=>l.delay+l.life<=end+1e-6));
      assert.ok(sound.some(c=>Math.abs(c.start-start)<.00001),id+' '+signal);
      if(signal==='hit') impacts.add(layers.map(l=>l.motion).join(' '));
      if(signal==='guard') blocks.add(layers.map(l=>l.motion).join(' '));
    }
  }
  for(const set of [names,impacts,blocks,voices]) assert.equal(set.size,10);
  for(const id of ['','__proto__','constructor','unknown']) assert.throws(()=>skillSample(id));
});

test('skill templates round-trip in all four languages and share one portable shader plan',()=>{
  const last=language();
  try {
    for(const lang of Object.keys(catalogs)) {
      setLanguage(lang);
      const batch=skillIds.map(skillSample);
      for(const p of batch) {
        assert.equal(p.name,catalogs[lang]['skill.name.'+p.effectId]);
        assert.deepEqual(parseProject(serializeProject(p)),p);
      }
      assert.ok(shaderPlan(batch).programs.length<=32);
    }
  } finally {setLanguage(last);}
  const clips=skillIds.map(skillSample);
  for(const engine of ['unreal','unity','godot']) assert.ok(entries(clips,engine).size>10);
});

test('the Godot skill probe leaves the shader budget to the ten playable clips',()=>{
  const clips=godotSkillFixtures();
  const controls=clips.filter(p=>!p.skill);
  assert.equal(controls.length,3);
  assert.deepEqual(clips.slice(1,-2).map(p=>p.effectId),skillIds);
  assert.equal(shaderPlan(controls).programs.length,0);
  assert.ok(entries(clips,'godot').size>clips.length);
});

test('a skill can wait for a late collision, cannot impact twice and keeps the release power',()=>{
  const p=skillSample('thunder-lance');
  for(const key of ['hit','cancel','release','?',null]) assert.equal(signalSkill(p,null,key),null);
  const start=signalSkill(p,null,'charge');
  assert.equal(start.cue.loop,true);
  assert.equal(start.power,0);
  assert.equal(signalSkill(p,start,'charge'),null);
  for(const invalid of [-1,NaN,Infinity,'1']) assert.equal(signalSkill(p,start,'release',invalid),null);
  assert.equal(signalSkill(p,start,'cancel',p.skill.seconds).power,1);
  for(const hold of [0,.5,1,1.75]) {
    const launch=signalSkill(p,start,'release',p.skill.seconds*hold);
    assert.equal(launch.power,Math.min(hold,1));
    assert.equal(signalSkill(p,launch,'charge'),null);
    assert.equal(signalSkill(p,launch,'release'),null);
    for(const outcome of [...contacts,'cancel']) {
      const finish=signalSkill(p,launch,outcome,60);
      assert.equal(finish.cue.id,outcome);
      assert.equal(finish.intensity,launch.intensity);
      assert.equal(finish.radius,launch.radius);
      assert.equal(finish.volume,launch.volume);
      assert.equal(signalSkill(p,finish,'hit'),null);
      assert.equal(signalSkill(p,finish,'charge').power,0);
    }
  }
});

test('links require existing compatible cues and bounded controls',()=>{
  const p=skillSample('tide-bell'),s=defaultSkill();
  s.routes.guard='ground';
  const next=validate(bindSkill(p,s));
  const shot=signalSkill(next,signalSkill(next,null,'charge'),'release',2);
  assert.equal(signalSkill(next,shot,'guard').cue.id,'ground');
  assert.equal(p.skill.routes.guard,'guard');
  for(const changes of [{intensity:3},{radius:0},{seconds:9},{volume:-.1},
    {routes:{...s.routes,cancel:'missing'}},{routes:{...s.routes,release:'charge'}},
    {routes:{...s.routes,charge:'release'}},{routes:{...s.routes,hit:'a";'}}])
    assert.throws(()=>validate(bindSkill(p,{...s,...changes})));
  const plain=validate(bindSkill(p,null));
  assert.equal(signalSkill(plain,null,'charge'),null);
  assert.throws(()=>validate({...next,markers:p.markers.slice(1)}));
});

test('PNG saves routes and visual AI edits cannot silently unbind them',async()=>{
  const p=skillSample('lotus-bloom');
  const view={time:1.02,yaw:.47,pitch:.26,zoom:1,ortho:false};
  const card=parseCard(await renderCard(p,view));
  assert.deepEqual(card,{project:p,view});
  const {currentProject}=JSON.parse(requestText('make it red',p));
  assert.equal(currentProject.skill,undefined);
  assert.equal(currentProject.markers,undefined);
  const candidate=bindSkill(p,null);
  delete candidate.markers;
  candidate.layers[1].color='#ff1010';
  const edited=mergeEdit(p,candidate);
  assert.equal(edited.layers[1].color,'#ff1010');
  assert.deepEqual(edited.markers,p.markers);
  assert.deepEqual(edited.skill,p.skill);
});

test('ground contact constrains ballistic spray and varies the secondary reaction by skill',()=>{
  const actions=new Set();
  for(const id of skillIds) {
    const p=skillSample(id);
    const ground=gameCues(p).find(c=>c.id==='ground');
    const layers=timeline(p.layers).filter(l=>l.delay>=ground.start-1e-6&&l.delay<ground.end-1e-6);
    assert.ok(layers.length>=4);
    for(const l of layers) {
      if(l.motion!=='burst'&&l.motion!=='nova') continue;
      assert.equal(l.physics?.ground,true,id);
      assert.equal(l.physics.floorZ,0,id);
    }
    actions.add(layers.map(l=>[l.motion,l.shape,l.turns].join('/')).join(' '));
  }
  assert.equal(actions.size,10);
});

// Check the hero pose from each side, including looking along the shot.
// Check late frames too when the ground plane or a vertical stream of
// water can otherwise disappear after the brighter contact has faded.
test('each skill phase and its ground afterglow stay visible from six directions',async()=>{
  const q=Math.PI/2;
  const views=[[0,0],[q,0],[2*q,0],[-q,0],[0,q],[0,-q]];
  const core=await getSimulation(skillSample(skillIds[0]));
  function check(p,m,fraction,w=112,h=66) {
    const at=m.start+(m.end-m.start)*fraction;
    const light=views.map(([yaw,pitch])=>{
      const cam=camera({yaw,pitch,zoom:1.08,ortho:false},p,w,h);
      const data=core.frame(p.seed,at,cam);
      const pixels=referenceFrame(data,cam,h,w,core);
      let sum=0;
      for(const v of pixels) if(v>40) sum+=v-40;
      return sum;
    });
    assert.ok(Math.min(...light)>400&&Math.min(...light)>.2*Math.max(...light),
      [p.effectId,m.id,fraction,...light].join(' '));
  }
  for(const id of skillIds) {
    const p=skillSample(id);
    core.set(p);
    for(const [i,m] of gameCues(p).entries()) {
      check(p,m,[.54,.52,.23,.28,.24,.29][i]);
      if(m.id==='ground'||(id==='tide-bell'&&m.id==='hit')) {
        for(const fraction of [.56,.71]) check(p,m,fraction,134,88);
      }
    }
  }
});

// Inspect real PCM. Independent regions must be safe to start cold.
// Avoid snapshotting a particular encoder or comparing compressed bytes.
test('all 60 skill regions have sound, peak headroom and silent edges',()=>{
  const bank=soundBank();
  for(const id of skillIds) {
    const p=skillSample(id);
    const {channels,rate}=mixSound(p,bank);
    for(const {start,end,id:cue} of gameCues(p)) {
      const a=Math.round(start*rate),b=Math.round(end*rate);
      for(const out of channels) {
        let peak=0;
        for(let i=a;i<b;i++) peak=Math.max(peak,Math.abs(out[i]));
        assert.ok(peak>.01&&peak<.8,id+' '+cue+' '+peak);
        assert.ok(Math.abs(out[a])<1e-6&&Math.abs(out[b-1])<1e-6,id+' '+cue+' edge');
      }
    }
  }
});

test('a silent guard has no attack, reverb or LFE from a different branch',()=>{
  const p=skillSample('thunder-lance'),bank=soundBank();
  const [,,hit,guard]=gameCues(p);
  const layers=timeline(p.layers);
  p.layers.forEach((l,i)=>{if(layers[i].delay>=guard.start-1e-6) l.sfx={voice:'silent'};});
  const {rate,channels}=mixSound(p,bank,{layout:layouts[2]});
  for(const channel of channels)
    assert.ok(!channel.subarray(Math.round(guard.start*rate)).some(Boolean));
  const overlap=structuredClone(p);
  overlap.markers[2].cue.end=guard.start+.1;
  assert.ok(!skillCuts(overlap).includes(guard.start));
  assert.ok(!skillCuts(overlap).includes(guard.start+.1));
  assert.ok(skillCuts(overlap).includes(hit.start));
  delete p.skill;
  assert.deepEqual(skillCuts(p),[]);
});
