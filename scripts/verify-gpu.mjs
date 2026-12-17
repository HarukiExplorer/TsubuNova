// Optional hardware check: npm install --no-save --ignore-scripts webgpu@0.6.2
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {camera,kernel,captureFrame,referenceFrame} from '../web/renderer.mjs';
import {gpuRenderer} from '../lib/gpu.mjs';
import {spatialFixture} from '../test/fixtures.mjs';
import {rigs} from '../web/lighting.mjs';
import {volumeStarter} from '../web/shader.mjs';

export async function verifyGPU(dawn) {
  const core=await kernel(readFileSync(new URL('../web/tsubunova.wasm',import.meta.url)));
  const gpu=await gpuRenderer(dawn);
  const p=spatialFixture();
  p.layers[0].shader=volumeStarter;
  const w=320,h=180;
  try {
    for(const [n,t,yaw,ortho] of [[32,2.15,0,true],[64,3.24,2.21,false],[128,4.26,.46,false],[128,2.21,.46,false]]) {
      if(n===64) p.look.rig=rigs.amber;
      if(n===128) p.look.rig=t>3?rigs.moon:{azimuth:172,elevation:28,fill:.4,key:1.3,point:2.3,x:-12,y:58,z:63,pulse:1.6};
      core.set(p);
      const cam=camera({yaw,pitch:.27,zoom:1,ortho},p,w,h);
      const data=core.frame(p.seed,t,cam);
      const field=cam.field=await gpu.solver.solve(cam,n);
      assert.equal(field.bytes.length,n**3*4);
      assert.ok(field.bytes.some(v=>v>0));
      if(n===64) {
        const ref={...cam,look:{...cam.look,rig:{...cam.look.rig,warmth:0,softness:0}}};
        const neutral=await gpu.solver.solve(ref,n);
        assert.notDeepEqual(neutral.bytes,field.bytes);
        for(let i=3;i<field.bytes.length;i+=4) assert.equal(neutral.bytes[i],field.bytes[i]);
      }
      const a=await captureFrame(data,cam,h,w,core,gpu);
      const b=referenceFrame(data,cam,h,w,core);
      let max=0,sum=0;
      for(let i=0;i<a.length;i++){
        const error=Math.abs(a[i]-b[i]);max=Math.max(max,error);sum+=error;
      }
      console.log(n+'³ at '+t+'s: GPU vs CPU ray march, MAE '+(sum/a.length).toFixed(5)+', max '+max+' / 255');
      assert.ok(sum/a.length<.8&&max<32);
    }
  } finally {gpu.dispose();}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)) await verifyGPU();
