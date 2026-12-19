import test from 'node:test';
import assert from 'node:assert/strict';
import {composeParts,listParts,localPart} from '../web/parts.mjs';
import {readFileSync,readdirSync} from 'node:fs';
import {cueSheet} from '../web/score.mjs';
import {branchIndices,extractSelection,extractPart,importPart,readParts,rotateHue,shelfKey,writeParts} from '../web/part-reuse.mjs';
import {parseProject,serializeProject,validate} from '../web/project.mjs';
import {timeline} from '../web/timing.mjs';

const compose=(...ids)=>composeParts(ids.map(id=>({id})),{grouped:true});
const change=(base,replaceIndex,id)=>composeParts([{id}],{base,replaceIndex,grouped:true});

const relay=()=>parseProject(readFileSync(new URL('../examples/PulseRelay.tsubunova.json',import.meta.url),'utf8'));
test('Graph extraction keeps relative lightning and sound timing without touching the original',()=>{
  const p=relay(),before=serializeProject(p);
  assert.deepEqual(branchIndices(p,1),[1,4]);
  assert.deepEqual(branchIndices(p,4),[4]);
  const {project:q,indices,start}=extractSelection(p,[4,1],'Storm');
  assert.deepEqual(indices,[1,4]);
  assert.equal(start,.75);
  assert.deepEqual(timeline(q.layers).map(l=>l.delay),[0,.18]);
  assert.deepEqual(cueSheet(q).map(c=>[c.kind,c.start]),[['glass',0],['electric',.18]]);
  assert.equal(q.layers[1].trigger,0);
  assert.equal(q.layers[0].trigger,undefined);
  assert.equal(q.layers[0].cueAt,undefined);
  const custom=new Map([['storm',localPart('storm',q)]]);
  const applied=composeParts([{id:'storm',start:.5}],{custom,base:compose('stardust')});
  assert.deepEqual(timeline(applied.layers).slice(-2).map(l=>l.delay),[.5,.68]);
  assert.equal(applied.layers.at(-1).trigger,1);
  assert.equal(serializeProject(p),before);
  assert.deepEqual(parseProject(serializeProject(q)),q);
});
test('Multiple roots, leading audio, cue links, hidden layers and forward references survive extraction',()=>{
  const p=relay();
  p.layers[4].locked=true;
  p.layers[1].sfx.delay=-.15;
  const {project:q}=extractSelection(p,[4,2,1]);
  assert.deepEqual(timeline(q.layers).map(l=>l.delay),[.15,.4,.33]);
  assert.equal(cueSheet(q)[0].start,0);
  assert.equal(q.layers[2].locked,true);
  p.layers[6].enabled=false;
  const tail=extractSelection(p,[3,6]).project;
  assert.equal(tail.layers[1].enabled,false);
  assert.equal(tail.layers[1].cueAt,p.layers[6].cueAt);
  const forward=compose('stardust','stardust','stardust');
  Object.assign(forward.layers[0],{trigger:2,event:'end'});
  assert.deepEqual(branchIndices(forward,2),[0,2]);
  assert.equal(extractSelection(forward,[0,2]).project.layers[0].trigger,1);
  for(const a of [[1,1],[99],[-1],['1'],[]]) assert.throws(()=>extractSelection(p,a));
  assert.throws(()=>branchIndices(p,9));
});
test('A follower can leave its parent with inherited movement baked into editable fields',()=>{
  const p=compose('mist-trail');
  p.layers[0].keys=[0,1].map(at=>({at,value:at,channel:'progress',ease:'smooth'}));
  const layer=extractSelection(p,[1]).project.layers[0];
  assert.equal(layer.trigger,undefined);
  assert.deepEqual(layer.keys,p.layers[0].keys);
  assert.equal(layer.radius,p.layers[0].radius);
  assert.equal(layer.life,p.layers[0].life);
  assert.equal(layer.obstacle,undefined);
});

test('Every shipped branch can be saved and recomposed without shifting its internal timeline',()=>{
  const folder=new URL('../examples/',import.meta.url);
  const examples=readdirSync(folder).filter(f=>f.endsWith('.tsubunova.json'))
    .map(f=>parseProject(readFileSync(new URL(f,folder),'utf8')));
  const library=listParts().map(part=>composeParts([{id:part.id}],{name:part.name}));
  for(const p of [...examples,...library]) {
    const timing=timeline(p.layers);
    for(const i of p.layers.keys()) {
      const {project,indices,start}=extractSelection(p,branchIndices(p,i));
      const custom=new Map([['copy',localPart('copy',project)]]);
      const result=composeParts([{id:'copy'}],{custom,grouped:true});
      timeline(result.layers).forEach((l,j)=>{
        assert.ok(Math.abs((timing[indices[j]].delay??0)-(l.delay??0)-start)<1e-6,p.name);
        assert.deepEqual(l.sfx,p.layers[indices[j]].sfx);
      });
    }
  }
});

test('Replace uses the complete named group, preserving links on both sides and the original',()=>{
  const p=compose('jelly-bell','mist-trail','arc-pulse');
  const saved=serializeProject(p);
  const next=change(p,2,'stardust');
  assert.equal(serializeProject(p),saved);
  assert.deepEqual(next.layers[0],p.layers[0]);
  assert.equal(next.layers[1].group,'Stardust');
  assert.equal(next.layers[3].trigger,2);
  assert.deepEqual(next.layers.slice(2),p.layers.slice(4).map(l=>l.trigger>=0?{...l,trigger:l.trigger-2}:l));
  const back=change(next,1,'mist-trail');
  assert.deepEqual(back,p);
  const whole=change(compose('arc-pulse'),0,'mist-trail');
  assert.equal(whole.layers.length,3);
  assert.equal(whole.layers[1].trigger,0);
  assert.deepEqual(parseProject(serializeProject(whole)),whole);
});

test('Non-contiguous selection remaps references in either direction without dropping metadata',()=>{
  const p=compose('stardust','stardust','stardust','stardust');
  const [a,b,c,d]=p.layers;
  c.group=a.group; d.group=b.group;
  a.trigger=2; a.event='start'; b.trigger=3; b.event='end'; d.locked=true;
  const q=extractPart(p,2,'The pair');
  assert.equal(q.layers[0].trigger,1);
  const next=change(p,2,'mist-trail');
  assert.equal(next.layers[1].trigger,0);
  assert.equal(next.layers[3].trigger,4);
  assert.equal(next.layers[4].locked,true);
  assert.equal(timeline(next.layers)[3].delay,timeline(p.layers)[1].delay);
  assert.throws(()=>change(p,1,'stardust'));
  assert.throws(()=>change(p,4,'stardust'));
  assert.throws(()=>change(p,-1,'stardust'));
  assert.throws(()=>composeParts([{id:'mist-trail'}],{replaceIndex:0}));
});

test('Replacements reject cross-group links and locked members before committing',()=>{
  const p=compose('arc-pulse','stardust');
  p.layers.at(-1).trigger=0;
  p.layers.at(-1).event='end';
  assert.throws(()=>change(p,0,'stardust'));
  assert.throws(()=>change(p,2,'stardust'));
  assert.throws(()=>extractPart(p,2));
  assert.equal(extractPart(p,0).layers.length,2);
  delete p.layers.at(-1).trigger;
  p.layers[1].locked=true;
  assert.throws(()=>change(p,0,'stardust'));
});

test('A saved group can move between projects, take transforms and remain independent',()=>{
  const original=compose('stardust','mist-trail');
  original.layers[1].color='#ff0000';
  original.layers[1].delay=.4;
  original.layers[2].delay=.2;
  const p=extractPart(original,2,'Ink');
  const base=compose('jelly-bell');
  base.focus+=20;
  const custom=new Map([['ink',localPart('ink',p)]]);
  const next=composeParts([{id:'ink',start:.5,speed:2,hue:120,lift:-5},{id:'ink'}],{base,custom,grouped:true});
  assert.equal(next.layers[1].offset,p.layers[0].offset+15);
  assert.equal(next.layers[1].group,'Ink');
  assert.equal(next.layers[1].color,'#00ff00');
  assert.equal(next.layers[1].life,p.layers[0].life/2);
  assert.equal(timeline(next.layers)[2].delay,.8);
  assert.equal(next.layers[2].trigger,1);
  assert.equal(next.layers[4].group,'Ink 2');
  assert.equal(next.layers[4].color,'#ff0000');
  assert.equal(next.layers[5].trigger,4);
  assert.equal(original.layers[1].color,'#ff0000');
  assert.equal(rotateHue('#ff0000',-120),'#0000ff');
  assert.equal(rotateHue('#888888',60),'#888888');
  for(const item of [{hue:181},{speed:0},{speed:Infinity}]) assert.throws(()=>composeParts([{id:'ink',...item}],{custom}));
  assert.throws(()=>composeParts([{id:'ink',lift:150}],{base:{...base,focus:500},custom}));
});

test('The part shelf validates imports, capacity, and concurrent changes',async()=>{
  const id='mine-00000000-0000-4000-8000-000000000001';
  const project=compose('jelly-bell');
  const storage=new Map();
  const target={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)};
  const raw=writeParts(target,null,[{id,project}]);
  assert.deepEqual(readParts(storage.get(shelfKey)),[{id,project}]);
  assert.throws(()=>writeParts(target,null,[]));
  assert.equal(storage.get(shelfKey),raw);
  assert.throws(()=>readParts(JSON.stringify([{id,project},{id,project}])));
  assert.throws(()=>readParts(JSON.stringify([{id:'constructor',project}])));
  assert.throws(()=>readParts(JSON.stringify(Array(25).fill({id,project}))));
  assert.throws(()=>readParts(JSON.stringify([{id,project:{...project,path:'not a project field'}}])));
  assert.deepEqual(await importPart(new Blob([serializeProject(project)])),validate(project));
  await assert.rejects(importPart(new Blob(['x'.repeat(65537)])));
  await assert.rejects(importPart(new Blob(['{"name":"x"}'])));
  assert.deepEqual(readParts(writeParts(target,raw,[])),[]);
});
