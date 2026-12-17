import test from 'node:test';
import assert from 'node:assert/strict';
import {composeParts,localPart} from '../web/parts.mjs';
import {extractPart,importPart,readParts,rotateHue,shelfKey,writeParts} from '../web/part-reuse.mjs';
import {parseProject,serializeProject,validate} from '../web/project.mjs';
import {timeline} from '../web/timing.mjs';

const compose=(...ids)=>composeParts(ids.map(id=>({id})),{grouped:true});
const change=(base,replaceIndex,id)=>composeParts([{id}],{base,replaceIndex,grouped:true});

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
