import assert from 'node:assert/strict';
import test from 'node:test';
import {once} from 'node:events';
import {server} from '../server.mjs';
import {composeParts,parts} from '../web/parts.mjs';
import {detailLevels,detailStats} from '../web/detail.mjs';
import {serializeProject,validate} from '../web/project.mjs';
import {presets} from '../web/presets.mjs';
import {timeline} from '../web/timing.mjs';
import {differenceCounts} from '../lib/quality.mjs';
import {compareLevels} from '../lib/detail-comparison.mjs';
import {buildShot} from '../web/action.mjs';
import {modelFixtures,textureFixture} from './fixtures.mjs';

test('Five deterministic detail levels preserve timing, layer slots and audio across the catalog',()=>{
  const projects=[...presets,...modelFixtures(),textureFixture(),buildShot().project,
    ...parts.map(({id})=>composeParts([{id}]))];
  for(const p of projects) {
    const original=serializeProject(p),rows=detailLevels(p);
    assert.deepEqual(rows.map(x=>x.id),['cinematic','ultra','high','medium','low']);
    assert.equal(serializeProject(rows[0].project),original);
    let previous=p;
    const cues=layers=>timeline(layers).map(l=>[l.name,l.delay,l.life,l.trigger,l.event,l.keys,l.travel,l.sfx,l.mesh,l.texture]);
    for(const {project:q,stats} of rows) {
      assert.equal(q.seed,p.seed);assert.equal(q.duration,p.duration);
      assert.deepEqual(q.audio,p.audio);
      assert.deepEqual(cues(q.layers),cues(p.layers));
      assert.ok(q.layers.every((l,i)=>l.count>0&&l.count<=previous.layers[i].count));
      assert.ok(stats.quads<=detailStats(previous).quads);
      assert.ok(stats.cacheBytes<=detailStats(previous).cacheBytes);
      validate(q);previous=q;
    }
    assert.equal(serializeProject(p),original);
  }
});

test('Pinned layers win over soft targets and fixed costs are reported',()=>{
  const p=composeParts([{id:'smoke-column'}]);
  p.look.quality='high';
  p.layers.forEach(l=>{l.locked=true;});
  const low=detailLevels(p).at(-1);
  assert.deepEqual(low.project,p);
  assert.ok(low.over.includes('gas'));
  const unlocked=structuredClone(p);
  unlocked.layers.forEach(l=>{l.locked=false;});
  const levels=detailLevels(unlocked);
  assert.equal(levels.at(-1).stats.grid,32);
  assert.ok(levels.at(-1).stats.cacheBytes<low.stats.cacheBytes);
  const alt=structuredClone(presets[0]);
  alt.layers[0].enabled=false;
  alt.layers[1].locked=true;
  for(const {project:q} of detailLevels(alt)) assert.deepEqual(q.layers.slice(0,2),alt.layers.slice(0,2));
  assert.deepEqual(detailLevels(alt),detailLevels(alt));
});

test('The difference metric excludes empty areas and the report matches the editor',async t=>{
  const before=new Uint8Array(16*4),after=before.slice();
  // One visible pixel out of sixteen on a dark backdrop.
  for(let x=0;x<16;x++) {before.set([12,13,15,255],x*4);after.set([12,13,15,255],x*4);}
  after[0]=255;
  assert.deepEqual(differenceCounts(before,after,16,1),{visible:1,changed:1});
  const p=presets[0],full=await compareLevels(p);
  const {rows,time,times,directions,layout,...common}=full.meta;
  assert.equal(rows.length,5);
  assert.equal(layout.columns,6);assert.equal(layout.rows,5);
  assert.equal(rows[0].changedFraction,0);
  assert.ok(rows[4].changedFraction>0&&rows[4].changedFraction<=1);
  assert.ok(rows[4].particles<rows[0].particles);
  assert.equal(times.length,6);assert.equal(directions.length,6);
  const app=server({},{}).listen(0,'127.0.0.1');await once(app,'listening');t.after(()=>app.close());
  const origin='http://127.0.0.1:'+app.address().port;
  const result=await fetch(origin+'/api/detail-levels',{method:'POST',headers:{origin,'content-type':'application/json'},
    body:JSON.stringify(p)});
  assert.deepEqual(await result.json(),{rows,time,times,directions,...common});
  const abort=new AbortController();abort.abort();
  await assert.rejects(()=>compareLevels(p,{signal:abort.signal}),{name:'AbortError'});
});
