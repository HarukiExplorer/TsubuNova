import test from 'node:test';
import assert from 'node:assert/strict';
import {composeParts,parts} from '../web/parts.mjs';
import {timeline,continuous} from '../web/timing.mjs';
import {presets} from '../web/presets.mjs';
import {serializeProject,validate} from '../web/project.mjs';
import {variations,themes,variationTime} from '../web/variations.mjs';

test('Nine repeatable variations change only the requested fields and never overwrite the source',()=>{
  const p=composeParts([{id:'lantern-jelly'}],{grouped:true});
  const previous=serializeProject(p);
  const options={seed:0,amount:.8,change:['palette'],indices:[1]};
  const a=variations(p,options);
  assert.equal(a.length,9);
  assert.equal(new Set(a.map(x=>x.project.layers[1].color)).size,9);
  assert.deepEqual(variations(p,options),a);
  assert.notDeepEqual(variations(p,{...options,seed:129}),a);
  for(const [i,entry] of a.entries()) {
    assert.ok(entry.changed);
    assert.equal(entry.slot,i);
    assert.equal(entry.id,themes[i][0]);
    const target=structuredClone(p);
    const {color,endColor}=entry.project.layers[1];
    Object.assign(target.layers[1],{color,endColor});
    assert.deepEqual(entry.project,target);
  }
  assert.equal(previous,serializeProject(p));
});

test('Locked descendants, including linked motion, keep their original effective values',()=>{
  const p=composeParts([{id:'stardust'},{id:'stardust'},{id:'stardust'}]);
  p.duration=5;
  const [child,parent,grandparent]=p.layers;
  Object.assign(grandparent,{motion:'rock',count:1,life:1,trail:0,delay:0});
  Object.assign(parent,{motion:'volume',event:'follow',trigger:2,trail:0,delay:0});
  Object.assign(child,{motion:'volume',event:'follow',trigger:1,trail:0,delay:0,locked:true});
  const original=timeline(p.layers);
  for(const {project} of variations(p)) {
    const next=timeline(project.layers);
    assert.deepEqual(next[0],original[0]);
    assert.deepEqual(project.layers[0],child);
    assert.equal(project.layers[2].size,grandparent.size);
    assert.equal(next[1].life,original[1].life);
    assert.notEqual(project.layers[1].color,parent.color);
  }
  assert.throws(()=>variations(p,{indices:[0]}));
  delete child.locked;
  child.event='end';
  for(const {project} of variations(p,{indices:[1,2]})) assert.deepEqual(timeline(project.layers)[0],timeline(p.layers)[0]);
});

test('A stopped burst reopens on a visible moment, preserves a valid playhead and fits the clip',()=>{
  const p=composeParts([{id:'stardust'}]);
  p.duration=4;
  Object.assign(p.layers[0],{motion:'burst',delay:3.4,life:.6});
  assert.equal(variationTime(p,3.8),3.8);
  for(const t of [0,2.5,4,undefined]) {
    const mark=variationTime(p,t);
    assert.ok(3.4<mark&&mark<4);
  }
  const candidates=variations(p,{change:['timing']});
  assert.ok(candidates.some(v=>v.changed));
  assert.ok(candidates.some(v=>!v.changed));
  for(const {project} of candidates) assert.ok(project.layers[0].life<=.6);
  p.layers[0].motion='orbit';
  assert.ok(variations(p,{change:['timing']}).every(v=>!v.changed));
});

test('Bad parameters and empty selections never fall back to editing the whole project',()=>{
  for(const args of [{change:[]},{change:['speed']},{change:['motion','motion']},{seed:1.5},{seed:-1},{seed:1000000},
    {amount:1.1},{amount:NaN},{amount:0},{indices:null},{indices:[0,0]},{indices:[-1]},{indices:[36]},{indices:[]}]) {
    assert.throws(()=>variations(presets[0],args));
  }
  const p=structuredClone(presets[0]);
  p.layers.forEach(l=>{l.locked=true;});
  assert.throws(()=>variations(p));
});

test('All shipped combinations and presets preserve layer counts, particle budgets and loop periods',()=>{
  const combos=parts.filter(p=>p.recipe).map(({id})=>composeParts([{id}]));
  for(const p of [...presets,...combos]) {
    for(const {project,error} of variations(p,{seed:999999,amount:1})) {
      assert.ok(project,error);
      validate(project);
      assert.equal(project.seed,p.seed);
      assert.equal(project.layers.length,p.layers.length);
      assert.equal(project.duration,p.duration);
      project.layers.forEach((l,i)=>{
        assert.equal(l.count,p.layers[i].count);
        if(continuous(l)) assert.equal(l.life,p.layers[i].life);
      });
    }
  }
});
