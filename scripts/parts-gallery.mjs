// Bake the catalog from the same 3D simulation as the browser and MCP.
import {writeFileSync} from 'node:fs';
import {png,getSimulation} from '../mcp/preview.mjs';
import {camera,referenceFrame} from '../web/renderer.mjs';
import {composeParts,parts,partAtlas} from '../web/parts.mjs';
import {materialNames,materialStudy} from '../web/materials.mjs';
import {skillIds,skillSample} from '../web/skill-samples.mjs';
import {studyIds,studyInfo,factoryProject} from '../web/impact-studies.mjs';
import {presets} from '../web/presets.mjs';

async function bake(file,items,width,height,cols) {
  const rows=Math.ceil(items.length/cols),stride=1+width*cols*3;
  const pixels=Buffer.alloc(stride*rows*height);
  for(const [i,{project:p,at,yaw,pitch,zoom=1.1}] of items.entries()) {
    const cam=camera({yaw,pitch,zoom,ortho:false},p,width,height);
    const core=await getSimulation(p);
    core.set(p);
    const scanlines=referenceFrame(core.frame(p.seed,at,cam),cam,height,width,core);
    for(let j=0;j<height;j++) {
      const start=j*(width*3+1)+1;
      const offset=(Math.floor(i/cols)*height+j)*stride+1+i%cols*width*3;
      pixels.set(scanlines.subarray(start,start+width*3),offset);
    }
  }
  // PNG Sub stores each RGB byte relative to the pixel on its left.
  // Work backwards so each source pixel is still unfiltered when read.
  for(let row=0;row<pixels.length;row+=stride) {
    for(let i=row+stride-1;i>=row+4;i--) pixels[i]-=pixels[i-3];
    pixels[row]=1;
  }
  // Spend extra compression time only when baking the static atlas.
  const atlas=png(cols*width,rows*height,pixels,false,null,9);
  writeFileSync(new URL('../web/'+file,import.meta.url),atlas);
  console.log('Rendered',items.length,'tiles for',file);
}

if(process.argv.includes('--impacts-only')||!process.argv.some(arg=>['--materials-only','--skills-only'].includes(arg))) {
  await bake('impacts.png',studyIds.map(id=>{
    const project=factoryProject(id);
    const {branch,portrait:{fraction,yaw,pitch,span,focus}}=studyInfo(id);
    const shot=project.markers.find(m=>m.cue.id===branch);
    return {project:{...project,focus},yaw,pitch,zoom:project.span/span,at:shot.time+(shot.cue.end-shot.time)*fraction};
  }),288,200,5);
}
if(process.argv.includes('--impacts-only')) process.exit(0);

// Fraction into the hit, view angles and vertical span in cm. Pick a
// different moment for each silhouette, including the delayed third wave.
const portraits={
  'thunder-lance':[.17,.45,.34,316,43],
  'rime-arrow':[.33,.4,.29,302,9],
  'flare-seed':[.39,.58,.33,263],
  'gale-crescent':[.265,.7,.48,280],
  'tide-bell':[.37,.42,.26,284,-11],
  'prism-rail':[.19,.53,.32,281],
  'lotus-bloom':[.385,.45,.63,240],
  'fault-hammer':[.37,-.45,.42,272],
  'echo-ring':[.44,.77,.32,273],
  'night-rift':[.235,.44,.25,322]
};
if(!process.argv.includes('--materials-only')) await bake('skills.png',skillIds.map(id=>{
  const project=skillSample(id),[fraction,yaw,pitch,span,focus=0]=portraits[id];
  const hit=project.markers.find(m=>m.cue.id==='hit');
  return {project:{...project,focus},yaw,pitch,zoom:project.span/span,at:hit.time+(hit.cue.end-hit.time)*fraction};
}),288,200,5);
if(process.argv.includes('--skills-only')) process.exit(0);

const materials=['shader','rock'].flatMap(mode=>materialNames.map(id=>({
  project:materialStudy(id,mode),yaw:.46,pitch:.28,at:.81,zoom:.95
})));
await bake('materials.png',materials,176,176,materialNames.length);
if(!process.argv.includes('--materials-only')) {
  // Bake once to avoid preparing six shader programs and reading back the
  // WebGL canvas six times on the editor's critical startup path.
  await bake('presets.png',presets.map(project=>({
    project,yaw:.46,pitch:project.name==='Void Gate'?.55:.28,at:project.name==='Frost Nova'?1.04:.61
  })),270,250,1);

  await bake('parts.png',parts.map(({id,at})=>({
    project:composeParts([{id}]),at,yaw:.48,pitch:.32
  })),partAtlas.width,partAtlas.height,partAtlas.columns);
}
