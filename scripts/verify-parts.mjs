import {writeFileSync,mkdirSync} from 'node:fs';
import {camera,referenceFrame} from '../web/renderer.mjs';
import {getSimulation} from '../mcp/preview.mjs';
import {directions,metrics,checkAngles,inspect} from '../lib/quality.mjs';
import {composeParts,parts} from '../web/parts.mjs';

// Compare directions at the exact catalog time, then use the editor's
// independent time sampling to catch problems at other moments.
const rows=[],failures=[],n=136;
for(const {id,at,recipe} of parts) {
  const p=composeParts([{id}]);
  const core=await getSimulation(p);
  core.set(p);
  const views=directions.map(({direction,yaw,pitch})=>{
    const cam=camera({yaw:yaw*Math.PI/180,pitch:pitch*Math.PI/180,zoom:1,ortho:false},p,n,n);
    const frame=core.frame(p.seed,at,cam);
    return {direction,...metrics(referenceFrame(frame,cam,n,n,core,true),n,n)};
  }).sort((a,b)=>a.energy-b.energy);
  // An arrangement can lose a layer midway through an otherwise valid loop.
  // Inspect its transitions with the same thresholds as Check quality.
  const review=recipe?(await inspect(p)).meta:null;
  const {retention,warnings}=review?{...review.summary,warnings:review.warnings}:await checkAngles(p);
  const ratio=views[0].energy/views.at(-1).energy;
  rows.push({id,at,ratio,views,retention,warnings,...(review?{summary:review.summary}:{})});
  if(!(ratio>=.12)||views.some(v=>!(v.coverage>.001))||warnings.length) failures.push(id);
}
mkdirSync('.build',{recursive:true});
writeFileSync('.build/part-views.json',JSON.stringify(rows,null,2)+'\n');
console.log(parts.length,'parts,',parts.length*directions.length,'principal views plus sampled time checks');
console.log(rows.filter(row=>row.summary).length,'combinations checked for jumps, loop seams and framing');
console.log('Lowest directional energy ratio at the catalog time:',Math.min(...rows.map(r=>r.ratio)).toFixed(3));
if(failures.length) throw Error('Inspect .build/part-views.json for '+failures.join(', '));
