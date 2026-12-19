import {gasCost,detailStats} from './detail.mjs';
import {shaderPlan} from './shader.mjs';
import {validate} from './project.mjs';
import {tr} from './i18n.mjs';

export const bakeLimit=192*1024*1024;

// Count the geometry of the heaviest individual clip separately from work
// for a whole archive. Raw voxel data is never a prediction of ZIP size.
export function exportCosts(projects) {
  if(!Array.isArray(projects)||!projects.length||projects.length>64) throw Error(tr('render.projects'));
  let quads=0,particles=0,rawBytes=0,frames=0,meshes=0;
  const clips=projects.map((project,index)=>{
    validate(project);
    if(!project.layers.some(l=>l.enabled)) throw Error(tr('render.visible'));
    const stats=detailStats(project),gas=gasCost(project);
    const rocks=project.layers.filter(l=>l.enabled&&l.motion==='rock').length;
    rawBytes+=stats.cacheBytes;
    quads=Math.max(stats.quads,quads);particles=Math.max(stats.particles,particles);
    frames+=gas?.frames??0;meshes+=rocks;
    return {index,...stats,frames:gas?.frames??0,meshes:rocks};
  });
  const {programs}=shaderPlan(projects);
  return {clips,peakParticles:particles,peakQuads:quads,meshes,shaderSlots:programs.length,
    volumeFrames:frames,rawVolumeBytes:rawBytes,compressedLimit:bakeLimit};
}
