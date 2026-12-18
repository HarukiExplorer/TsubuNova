// Bake the catalog from the same 3D simulation as the browser and MCP.
import {writeFileSync} from 'node:fs';
import {png,getSimulation} from '../mcp/preview.mjs';
import {camera,referenceFrame} from '../web/renderer.mjs';
import {composeParts,parts,partAtlas} from '../web/parts.mjs';
import {materialNames,materialStudy} from '../web/materials.mjs';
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
