import assert from 'node:assert/strict';
import test from 'node:test';
import {fixtures} from '../scripts/benchmark.mjs';
import {compareLevels} from '../lib/detail-comparison.mjs';

// Stable resource ceilings and minimum six-view energy ratios. Leave a small
// margin for CPU differences in reference rendering. Never gate on wall time.
const bounds={
  //          Low particles, quads, peak screens, Δ, min angle retention, raw smoke bytes
  vortex:     [650, 6000,1.45,.69,.62,0],
  storm:      [135,10000, .40,.56,.80,0],
  smoke:      [180,  320, .60,.73,.76,5*1024*1024],
  bloom:      [290,10000,1.85,.11,.82,0]
};
for(const [name,project] of Object.entries(fixtures())) {
  test('Five-level visual and draw budgets for '+name,async()=>{
    const {meta:{rows}}=await compareLevels(project,{image:false});
    const [particles,quads,screens,delta,minimum,bytes]=bounds[name];
    const low=rows.at(-1);
    assert.equal(rows[0].changedFraction,0);
    assert.equal(low.id,'low');
    assert.ok(low.particles<=particles&&low.quads<=quads&&low.cacheBytes<=bytes);
    assert.ok(low.screens>0&&low.screens<=screens&&low.screens<rows[0].screens);
    for(const row of rows) {
      assert.ok(row.retention>=minimum&&row.retention<=1,JSON.stringify(row));
      assert.ok(Number.isFinite(row.changedFraction)&&row.changedFraction<=delta,JSON.stringify(row));
      if(row.id!=='cinematic') assert.ok(row.changedFraction>0&&row.screens<=rows[0].screens);
    }
  });
}
