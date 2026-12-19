// Deterministic draw estimates and visual deltas, plus local Wasm timings.
// Run from a checkout. No graphics driver, game engine or external service.
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {compareLevels} from '../lib/detail-comparison.mjs';
import {version} from '../lib/version.mjs';
import {getSimulation} from '../mcp/preview.mjs';
import {buildShot} from '../web/action.mjs';
import {detailLevels} from '../web/detail.mjs';
import {composeParts} from '../web/parts.mjs';
import {presets} from '../web/presets.mjs';
import {parseProject} from '../web/project.mjs';
import {camera} from '../web/renderer.mjs';

export function fixtures() {
  return {
    vortex:presets[0],
    storm:buildShot({element:'storm'}).project,
    smoke:composeParts([{id:'smoke-column'}]),
    bloom:parseProject(readFileSync(new URL('../examples/AstralBloom.tsubunova.json',import.meta.url),'utf8'))
  };
}

const samples=60;
async function simulate(p,times) {
  const core=await getSimulation(p);
  const cam=camera({yaw:26*Math.PI/180,pitch:15*Math.PI/180,zoom:1,ortho:false},p,192,108);
  core.set(p);
  const ms=[];
  for(let i=0;i<samples+12;i++) {
    const time=times[i%times.length],start=performance.now();
    core.frame(p.seed,time,cam);
    if(i>=12) ms.push(performance.now()-start);
  }
  ms.sort((a,b)=>a-b);
  const at=quantile=>+ms[Math.ceil(quantile*samples)-1].toFixed(4);
  return {p50ms:at(.5),p95ms:at(.95)};
}

async function benchmark(json) {
  const rows=[];
  for(const [effect,p] of Object.entries(fixtures())) {
    const {meta}=await compareLevels(p,{image:false});
    for(const {slot,project} of detailLevels(p)) {
      const {id,particles,quads,screens,cacheBytes,changedFraction,retention,over}=meta.rows[slot];
      rows.push({effect,id,particles,quads,screens,cacheBytes,changedFraction,retention,
        over:over.join(','),...await simulate(project,meta.times)});
    }
  }
  if(json) console.log(JSON.stringify({version,node:process.version,platform:process.platform,arch:process.arch,samples,rows},null,2));
  else {
    console.log('Local Wasm simulation only, 12 warm-ups then 60 samples. Rendering and GPU work are excluded.');
    console.table(rows);
  }
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url) {
  const args=process.argv.slice(2);
  if(args.length>1||args.length&&args[0]!=='--json') throw Error('Usage: node scripts/benchmark.mjs [--json]');
  await benchmark(args[0]==='--json');
}
