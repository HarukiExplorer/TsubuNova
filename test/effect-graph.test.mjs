import test from 'node:test';
import assert from 'node:assert/strict';
import {timeline,removeLayers} from '../web/timing.mjs';
import {parseProject,serializeProject,validate} from '../web/project.mjs';
import {flowLayout,editLink} from '../web/effect-graph.mjs';
import {score} from '../web/score.mjs';
import {library,unityLibrary} from '../lib/export.mjs';
import {forceFixture,spatialFixture} from './fixtures.mjs';

test('A fractional cue follows the parent lifetime through a chain, score and runtime exports',()=>{
  const p=forceFixture();
  p.layers[0].sfx={voice:'steel'};
  const chain=editLink(editLink(p,0,{parent:1,event:'cue',cueAt:.75,delay:.15}),1,{parent:2,event:'start',delay:.03});
  assert.equal(p.layers[0].trigger,undefined);
  assert.deepEqual(parseProject(serializeProject(chain)),chain);
  let layers=timeline(chain.layers);
  assert.equal(layers[0].delay,2.44);
  chain.layers[1].life=2;
  layers=timeline(chain.layers);
  assert.equal(layers[0].delay,1.84);
  assert.equal(score(chain,{},0).find(c=>c.index===0).start,1.84);
  const flat={...chain,layers:layers.map(({trigger,event,cueAt,...l})=>l)};
  assert.equal(library([chain]),library([flat]));
  assert.equal(unityLibrary([chain]),unityLibrary([flat]));
  const unlinked=editLink(chain,0,{parent:-1});
  assert.deepEqual(unlinked.layers[0],flat.layers[0]);
  const removed=removeLayers(chain.layers,[1]);
  assert.deepEqual(removed[0],flat.layers[0]);
  assert.ok(!('cueAt' in editLink(chain,0,{event:'end'}).layers[0]));
});
test('Graph keeps disabled and locked nodes, forward links and deterministic branch positions',()=>{
  const p=forceFixture();
  p.layers[2].enabled=false;
  p.layers[2].locked=true;
  const q=editLink(editLink(p,0,{parent:2,event:'start'}),1,{parent:2});
  const layout=flowLayout(q);
  assert.equal(layout.columns,2);assert.equal(layout.rows,2);
  assert.equal(layout.nodes[2].row,.5);
  assert.deepEqual(layout.edges,[
    {parent:2,child:0,event:'start',delay:0},{parent:2,child:1,event:'end',delay:0}
  ]);
  assert.equal(layout.nodes[2].enabled,false);
  assert.equal(layout.nodes[2].locked,true);
  assert.equal(q.layers[1].event,'end');
  assert.equal(layout.nodes[0].start,.16);
  assert.deepEqual(flowLayout(q),layout);
  const fan={...p,layers:Array.from({length:24},(_,i)=>({...p.layers[0],trigger:i===23?-1:23}))};
  const {nodes}=flowLayout(validate(fan));
  assert.equal(new Set(nodes.map(n=>n.row+'_'+n.col)).size,24);
  assert.equal(flowLayout({...fan,layers:fan.layers.map((l,i)=>({...l,trigger:i-1}))}).columns,24);
});
test('Cycles, incompatible follows, invalid cues and changes to locked dependents are rejected',()=>{
  const p=editLink(forceFixture(),1,{parent:0});
  const original=serializeProject(p);
  assert.throws(()=>editLink(p,0,{parent:1}),/cycle/);
  assert.throws(()=>editLink(p,1,{parent:1}));
  assert.throws(()=>editLink(p,0,{parent:22}));
  assert.throws(()=>editLink(p,1,{event:'follow'}));
  for(const cueAt of [-.01,1.1,Infinity,NaN,'1']) assert.throws(()=>editLink(p,1,{event:'cue',cueAt}));
  for(const patch of [{event:'cue'},{event:'end',cueAt:.5},{event:'cue',cueAt:.5,trigger:-1}])
    assert.throws(()=>validate({...p,layers:[p.layers[0],{...p.layers[1],...patch}]}));
  assert.equal(serializeProject(p),original);
  p.layers[1].locked=true;
  assert.throws(()=>editLink(p,1,{parent:-1}));
  assert.throws(()=>editLink(p,0,{delay:.7}));
  p.layers[1].locked=false;p.layers[0].delay=30;
  assert.throws(()=>editLink(p,1,{parent:-1}));
});
test('Follow inherits motion while unlinking freezes the resolved path and preserves authored progress',()=>{
  const p=spatialFixture();
  const detached=editLink(p,0,{parent:-1});
  assert.equal(detached.layers[0].life,p.layers[1].life);
  assert.equal(detached.layers[0].keys.filter(k=>k.channel==='progress').length,3);
  assert.throws(()=>editLink(detached,0,{parent:1,event:'follow'}));
  const q=editLink(editLink(p,0,{event:'start'}),0,{event:'follow'});
  assert.deepEqual(timeline(q.layers)[0],timeline(p.layers)[0]);
});
