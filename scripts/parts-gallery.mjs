// Bake the catalog from the same 3D simulation as the browser and MCP.
import {writeFileSync} from 'node:fs';
import {png,getSimulation} from '../mcp/preview.mjs';
import {camera,referenceFrame} from '../web/renderer.mjs';
import {composeParts,parts} from '../web/parts.mjs';

const width=224,height=144,cols=4,rows=Math.ceil(parts.length/cols);
const stride=1+width*cols*3;
const pixels=Buffer.alloc(stride*rows*height);
for(const [i,{id,at}] of parts.entries()) {
  const p=composeParts([{id}]);
  const cam=camera({yaw:.48,pitch:.32,zoom:1.1,ortho:false},p,width,height);
  const core=await getSimulation(p);
  core.set(p);
  const scanlines=referenceFrame(core.frame(p.seed,at,cam),cam,height,width,core);
  for(let j=0;j<height;j++) {
    const start=j*(width*3+1)+1;
    const offset=(Math.floor(i/cols)*height+j)*stride+1+i%cols*width*3;
    pixels.set(scanlines.subarray(start,start+width*3),offset);
  }
}
writeFileSync(new URL('../web/parts.png',import.meta.url),png(cols*width,rows*height,pixels));
console.log('Rendered',parts.length,'parts.');
