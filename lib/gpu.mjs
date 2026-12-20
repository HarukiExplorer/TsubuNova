import {tr} from '../web/i18n.mjs';
// Optional offscreen renderer for Node. Browser preview needs no npm module.
import {readFileSync} from 'node:fs';
import {createSolver} from '../web/volume.mjs';
const source=name=>readFileSync(new URL('../web/'+name+'.wgsl',import.meta.url),'utf8');
export async function gpuRenderer(dawn) {
  const {create,globals}=dawn??await import('webgpu');
  Object.assign(globalThis,globals);
  const gpu=create([]),adapter=await gpu.requestAdapter({powerPreference:'high-performance'});
  if(!adapter) throw Error(tr('render.noGpu'));
  const device=await adapter.requestDevice(),queue=device.queue;
  const solver=await createSolver(device,source('gas'));
  const module=device.createShaderModule({code:source('rays')});
  const info=await module.getCompilationInfo();
  if(info.messages.some(m=>m.type==='error')) throw Error(info.messages.map(m=>m.lineNum+' '+m.message).join('\n'));
  const pipeline=await device.createComputePipelineAsync({layout:'auto',compute:{module,entryPoint:'march'}});
  const {GPUBufferUsage:U,GPUTextureUsage,GPUMapMode}=globals;
  const buffer=(size,usage)=>device.createBuffer({size,usage});
  const texture=(n,format)=>device.createTexture({size:[n,n,n],dimension:'3d',format,usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST});
  const linear=address=>device.createSampler({minFilter:'linear',magFilter:'linear',addressModeU:address,addressModeV:address,addressModeW:address});
  const uniform=buffer(96,U.UNIFORM|U.COPY_DST),noise=texture(32,'r8unorm');
  const clamp=linear('clamp-to-edge'),repeat=linear('repeat');
  let state;
  function release() {
    if(!state) return;
    for(const resource of [state.plume,state.depth,state.out,state.staging]) resource.destroy();
    state=null;
  }
  function allocate(n,w,h,core) {
    release();
    const plume=texture(n,'rgba8unorm'),depth=buffer(w*h*4,U.STORAGE|U.COPY_DST);
    const out=buffer(w*h*16,U.STORAGE|U.COPY_SRC),staging=buffer(w*h*16,U.COPY_DST|U.MAP_READ);
    const api=core.native;
    queue.writeTexture({texture:noise},new Uint8Array(api.memory.buffer,api.volumeNoise(),32**3),
      {bytesPerRow:32,rowsPerImage:32},[32,32,32]);
    const group=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),
      entries:[{buffer:uniform},plume.createView(),noise.createView(),clamp,repeat,{buffer:depth},{buffer:out}]
        .map((resource,binding)=>({binding,resource}))});
    state={group,plume,depth,out,staging,w,h,n,far:new Float32Array(w*h).fill(-1e8)};
  }
  return {
    // Keep the native instance alive until its outstanding maps have completed.
    gpu,solver,
    dispose() {release();uniform.destroy();noise.destroy();solver.dispose();device.destroy();},
    async integrate(cam,core,w,h,{pixels,mask,depth}) {
      const f=cam.field??await solver.solve(cam);
      const {n,uniforms:u}=f;
      if(state?.n!==n||state.w!==w||state.h!==h) allocate(n,w,h,core);
      const {group,plume,out,staging,far}=state;
      queue.writeBuffer(uniform,0,Float32Array.of(...cam.right,cam.span,...cam.up,cam.focus,...cam.eye,cam.perspective,
        ...f.lower,f.cell,w,h,n,0,u[14],u[15],u[6],u[7]));
      queue.writeBuffer(state.depth,0,depth??far);
      queue.writeTexture({texture:plume},f.bytes,{bytesPerRow:n*4,rowsPerImage:n},[n,n,n]);
      const encoder=device.createCommandEncoder(),pass=encoder.beginComputePass();
      pass.setPipeline(pipeline);pass.setBindGroup(0,group);
      pass.dispatchWorkgroups(Math.ceil(w/8),Math.ceil(h/8));pass.end();
      encoder.copyBufferToBuffer(out,0,staging,0,staging.size);
      queue.submit([encoder.finish()]);
      await staging.mapAsync(GPUMapMode.READ);
      try {
        const rgba=new Float32Array(staging.getMappedRange());
        for(let j=0;j<mask.length;j++) {
          const a=rgba[j*4+3];
          if(!a) continue;
          for(let k=0;k<3;k++) pixels[j*3+k]=pixels[j*3+k]*(1-a)+rgba[j*4+k];
          mask[j]+=a*(1-mask[j]);
        }
      } finally {staging.unmap();}
    }
  };
}
