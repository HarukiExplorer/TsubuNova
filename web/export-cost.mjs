import {gasCost,detailStats} from './detail.mjs';
import {shaderPlan} from './shader.mjs';
import {validate} from './project.mjs';
import {tr} from './i18n.mjs';

export const bakeLimit=192*1024*1024;

// PixiJS 3D binds a surface table per effect. Preserve the per-project
// compiler limits and count distinct material keys across the whole ZIP.
export const pixi3dProgramLimit=256;
export function pixi3dShaderPlans(projects) {
  const keys=new Set(),batches=[];
  let shaderSlots=0,first=1;
  const range=last=>first===last?String(last):first+'–'+last;
  const plans=projects.map((project,index)=>{
    const plan=shaderPlan([project]);
    shaderSlots=Math.max(shaderSlots,plan.programs.length);
    for(const {key} of plan.programs) keys.add(key);
    if(keys.size>pixi3dProgramLimit) {
      // Keep each effect intact. Suggest contiguous, one-based input ranges.
      batches.push(range(index));
      first=index+1;
      keys.clear();
      for(const {key} of plan.programs) keys.add(key);
    }
    return plan;
  });
  if(batches.length) {
    batches.push(range(projects.length));
    throw Error(tr('shader.pixi3dBatch',{n:pixi3dProgramLimit,ranges:batches.join(' / ')}));
  }
  return {plans,stats:{shaderSlots,shaderPrograms:keys.size,shaderProgramLimit:pixi3dProgramLimit}};
}

// Count the geometry of the heaviest individual clip separately from work
// for a whole archive. Raw voxel data is never a prediction of ZIP size.
export function exportCosts(projects,engine) {
  if(!Array.isArray(projects)||!projects.length||projects.length>64) throw Error(tr('render.projects'));
  const live=engine==='pixi3d';
  let quads=0,particles=0,rawBytes=0,frames=0,meshes=0;
  const clips=projects.map((project,index)=>{
    validate(project);
    if(!project.layers.some(l=>l.enabled)) throw Error(tr('render.visible'));
    const stats=detailStats(project),gas=live?null:gasCost(project);
    if(live) stats.cacheBytes=0;
    const rocks=live?0:project.layers.filter(l=>l.enabled&&l.motion==='rock').length;
    rawBytes+=stats.cacheBytes;
    quads=Math.max(stats.quads,quads);particles=Math.max(stats.particles,particles);
    frames+=gas?.frames??0;meshes+=rocks;
    return {index,...stats,frames:gas?.frames??0,meshes:rocks};
  });
  const shaders=live?pixi3dShaderPlans(projects).stats:{shaderSlots:shaderPlan(projects).programs.length};
  return {clips,peakParticles:particles,peakQuads:quads,meshes,...shaders,
    volumeFrames:frames,rawVolumeBytes:rawBytes,compressedLimit:live?0:bakeLimit};
}
