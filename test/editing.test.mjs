import {editProject} from '../web/edit-commands.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {generate} from '../lib/ai.mjs';
import {tune} from '../lib/quality.mjs';
import {makeLayer} from '../web/presets.mjs';
import {validate,serializeProject,parseProject} from '../web/project.mjs';
import {snapshots} from '../web/projects.mjs';
import {timeline} from '../web/timing.mjs';
import {listParts,composeParts} from '../web/parts.mjs';
import {protectLocked,groupParts,lockLayers,moveKeys,shiftLayers,setGroup,resizeLayer,soloPreview,editTargets,mergeEdit} from '../web/editing.mjs';

const base=()=>validate({version:1,name:'Edit',seed:42,span:200,focus:55,duration:6,loop:false,
  layers:[{delay:.2},{delay:.4,trigger:0,event:'end'},{delay:0,trigger:1,event:'start'},{delay:1}].map((fields,i)=>
    makeLayer('L'+i,'burst','#ffaa33','#dd2200',{life:1,count:50,...fields}))});

test('Moving roots once preserves nested timing, spacing and group bounds',()=>{
  const p=base(),q=shiftLayers(p,[2,0,3],.2);
  assert.deepEqual(timeline(q.layers).map(l=>l.delay),[.4,1.8,1.8,1.2]);
  assert.deepEqual(shiftLayers(q,[0,3],-10).layers.map(l=>l.delay),[0,.4,0,.8]);
  assert.deepEqual(shiftLayers(q,[0,3],50).layers.map(l=>l.delay),[29.2,.4,0,30]);
  assert.equal(timeline(resizeLayer(q,0,2).layers)[2].delay,2.8);
  assert.deepEqual(p,base());
  for(const ids of [[],[1,1],[99],[-1],['0']]) assert.throws(()=>shiftLayers(p,ids,1));
  assert.throws(()=>shiftLayers(p,[0],NaN));
});
test('A locked descendant blocks indirect moves but permits unrelated changes and unlocks',()=>{
  const p=lockLayers(base(),[2],true);
  assert.throws(()=>shiftLayers(p,[0],.1),/L2/);
  assert.throws(()=>resizeLayer(p,0,.5),/L2/);
  assert.equal(resizeLayer(p,1,.5).layers[1].life,.5);
  assert.ok(shiftLayers(p,[3],1));
  assert.ok(protectLocked(p,lockLayers(p,[2],false)));
  const q=structuredClone(p);
  q.layers[2].event='cue';q.layers[2].cueAt=.25;
  assert.throws(()=>resizeLayer(q,1,1.1),/L2/);
  const earlier=lockLayers(base(),[3],true);
  assert.ok(protectLocked(earlier,{...earlier,layers:earlier.layers.slice(2)},[0,1]));
  assert.deepEqual(timeline(p.layers).map(l=>l.delay),[.2,1.6,1.6,1]);
});

test('A track diamond moves coincident keys and stops short of the next key',()=>{
  const p=base();
  p.layers[0].keys=['scale','glow'].flatMap(channel=>[.2,.8].map(at=>({channel,at,value:1,ease:'smooth'})));
  const q=moveKeys(p,0,.2,.15);
  assert.deepEqual(q.layers[0].keys.map(k=>k.at),[.35,.8,.35,.8]);
  assert.deepEqual(moveKeys(q,0,.35,2).layers[0].keys.map(k=>k.at),[.7999,.8,.7999,.8]);
  p.layers[1].keys=[0,1].map(at=>({channel:'progress',at,value:at,ease:'linear'}));
  assert.throws(()=>moveKeys(p,1,0,.2));
});
test('All recipes expand to persistent distinct named groups and reload',()=>{
  const catalog=listParts();
  for(const {recipe} of catalog.filter(item=>item.recipe)) {
    const p=composeParts(recipe);
    const groups=recipe.map(item=>({name:'Part',count:catalog.find(p=>p.id===item.id).layers}));
    const q=groupParts(p,0,groups);
    assert.equal(new Set(q.layers.map(l=>l.group)).size,recipe.length);
    assert.deepEqual(parseProject(serializeProject(q)),q);
    assert.ok(!p.layers.some(l=>l.group));
  }
});
test('Solo is transient, locked data survives tuning, AI and explicit edits',()=>{
  const p=lockLayers(setGroup(base(),[0,1],'A'),[1],true);
  assert.deepEqual(editTargets(p,'group',1),[0]);
  assert.deepEqual(editTargets(p),[0,2,3]);
  assert.throws(()=>editTargets(p,'layer',1));
  assert.throws(()=>shiftLayers(p,[0,1],1));
  assert.throws(()=>resizeLayer(p,1,.2));
  assert.throws(()=>setGroup(p,[1,2],'B'));
  assert.ok(soloPreview(p,[1]).layers.every((l,i)=>l.enabled===(i===1)));
  assert.ok(p.layers.every(l=>l.enabled));
  const report={warnings:[{code:'white'}]};
  const next=tune(p,report,53);
  assert.deepEqual(next.layers[1],p.layers[1]);
  assert.equal(next.layers[0].count,1);
  assert.throws(()=>tune(p,report,52));
  assert.deepEqual(mergeEdit(p,base()),p);
});
test('Only selected fields survive a provider response, including iterative review',async()=>{
  const p=setGroup(base(),[1,3],'Test'),candidate=base();
  candidate.duration=8;
  candidate.layers.forEach(l=>l.glow=.4);
  const req={prompt:'less glow',project:p,targets:[3]};
  const expected=structuredClone(p);
  expected.layers[3].glow=.4;
  const response=async(_url,{body})=>{
    const input=JSON.parse(JSON.parse(body).input);
    assert.deepEqual(input.editableLayerIndices,[3]);
    return Response.json({output_text:serializeProject(candidate)});
  };
  assert.deepEqual(await generate(req,'test-token',response),expected);
  const reply=async()=>Response.json({output_text:JSON.stringify({finish:true,diagnosis:'ok',project:candidate})});
  const out=await generate(req,'test-token',reply,'openai',undefined,{meta:{},image:'AA=='});
  assert.deepEqual(out.project,expected);
  assert.throws(()=>mergeEdit(p,shiftLayers(candidate,[0],.1),[0]),/outside/);
  assert.throws(()=>mergeEdit(p,{...candidate,layers:candidate.layers.map((l,i)=>({...l,name:'L'+(3-i)}))},[3]),/original order/);
  await assert.rejects(generate({...req,targets:[100]},'test-token',response),/indices/);
  await assert.rejects(generate({...req,project:lockLayers(p,[3],true)},'test-token',response),/Unlock/);
});
test('Full-project responses preserve locally authored transforms and sound',()=>{
  const p=base();
  p.layers[0].motion='shader';
  p.layers[0].count=1;
  p.layers[0].trail=0;
  p.layers[0].shader='return vec4(red,green,blue,0);';
  p.layers[0].tessellation='compact';
  p.layers[0].pose={x:12,y:-8,z:30,rx:0,ry:15,rz:45,scale:1.2};
  p.layers[0].sfx={voice:'steel',gain:-3};
  const candidate=validate(structuredClone(p));
  assert.deepEqual(mergeEdit(null,candidate),candidate);
  const replaced=mergeEdit(base(),candidate);
  assert.deepEqual(replaced.layers[0].pose,candidate.layers[0].pose);
  assert.deepEqual(replaced.layers[0].sfx,candidate.layers[0].sfx);
  assert.equal(replaced.layers[0].tessellation,'compact');
  // Explicit scoped edits still shield hand-authored fields from a provider reply.
  const scoped=base();
  scoped.layers[1].pose={x:5,y:0,z:0,rx:0,ry:0,rz:0,scale:1};
  const reply=structuredClone(scoped);
  reply.layers[1].pose={x:99,y:0,z:0,rx:0,ry:0,rz:0,scale:1};
  assert.deepEqual(mergeEdit(scoped,reply,[1]).layers[1].pose,scoped.layers[1].pose);
});
test('Snapshots are immutable, bounded, isolated from credentials and tolerant of bad entries',()=>{
  const map=new Map([['other','unrelated']]);
  const store=snapshots({get length(){return map.size;},key:i=>[...map.keys()][i],
    setItem:(k,v)=>map.set(k,v),getItem:k=>map.get(k),removeItem:k=>map.delete(k)});
  const p=base(),key=store.save('v1',p);
  p.name='changed';
  assert.equal(store.list()[0].project.name,'Edit');
  assert.throws(()=>store.save('private',{...p,key:'secret'}));
  assert.throws(()=>store.remove('other'));
  map.set(key,'{');
  assert.equal(store.list()[0].project,undefined);
  store.remove(key);
  for(let i=0;i<32;i++) store.save('v'+i,p);
  assert.throws(()=>store.save('more',p));
  assert.equal(store.list().length,32);
  assert.equal(map.get('other'),'unrelated');
});

test('Batch edits use original indices, roll back on failures and retain unrelated links',()=>{
  const p=base(),before=serializeProject(p);
  const next=editProject(p,{changes:[{index:1,motion:'volume',count:606}],remove:[0]});
  assert.equal(next.layers[0].count,606);
  assert.equal(next.layers[0].motion,'volume');
  assert.equal(next.layers[0].delay,timeline(p.layers)[1].delay);
  assert.equal(next.layers[1].trigger,0);
  for(const invalid of [{remove:[0,0]},{changes:[{index:-1}]},{settings:{layers:p.layers}},
    {changes:[{index:1,count:1}],remove:[1]},
    {settings:{duration:2},changes:[{index:2,life:2},{index:3,life:-2}]}])
    assert.throws(()=>editProject(p,invalid));
  assert.equal(serializeProject(p),before);
  const locked=lockLayers(p,[2],true);
  assert.throws(()=>editProject(locked,{changes:[{index:0,delay:1}]}));
  assert.throws(()=>editProject(locked,{changes:[{index:2,locked:false,life:2}]}));
  assert.ok(!editProject(locked,{changes:[{index:2,locked:false}]}).layers[2].locked);
});
