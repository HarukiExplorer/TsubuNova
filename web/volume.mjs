import {tr} from './i18n.mjs';
import {volumeLights} from './lighting.mjs';
export const resolutions={low:32,medium:64,high:128};
export const volumetric=cam=>cam.look&&!!resolutions[cam.look.quality]&&cam.gas?.length>0;

// Compact optical kernels are rebuilt from the same simulation instant for
// every view. Fit the domain to the plume in world space, never to the camera.
export function gasDomain(cam,n) {
  const a=cam.gas,lo=[Infinity,Infinity,Infinity],hi=lo.map(v=>-v);
  let hot=0,sum=0,radius=0,cubic=0;
  const lamp=[0,0,0];
  for(let j=0;j<a.length;j+=12) {
    const r=a[j+3],opacity=a[j+7],t=a[j+11];
    const w=t*t*t*t*opacity*r*r;
    cubic+=r*r*r;
    hot+=w;sum+=opacity*r*r;radius+=opacity*r*r*r;
    for(let i=0;i<3;i++) {
      lo[i]=Math.min(lo[i],a[j+i]-r);
      hi[i]=Math.max(hi[i],a[j+i]+r);
      lamp[i]+=a[j+i]*w;
    }
  }
  // Avoid billions of contended atomics for a pathological stack of
  // coincident large sources. Keep at most ~32M interior samples per frame.
  const span=Math.max(1,...hi.map((x,i)=>x-lo[i]),2*(n-3)*Math.cbrt(cubic/32_000_000))*(n/(n-3));
  const lower=lo.map((x,i)=>(hi[i]+x-span)*.5);
  const center=lamp.map((x,i)=>hot>0?x/hot:lower[i]+span*.5);
  const power=Math.min(2.2,4.3*hot/Math.max(.0001,sum));
  const {light,shadow,turbulence}=cam.look;
  const cell=span/n,detail=1/Math.max(1.5,cam.detailScale??radius/Math.max(.000001,sum));
  const uniforms=Float32Array.of(...lower,cell,n,a.length/12,cam.time,turbulence,
    ...center,power,light,shadow,detail,(cam.seed%413)*.034,...volumeLights(cam.look.rig,cam.time));
  return {n,lower,cell,span,center,power,uniforms};
}
export async function createSolver(device,src) {
  const module=device.createShaderModule({label:'TsubuNova smoke & light',code:src});
  const info=await module.getCompilationInfo();
  const errors=info.messages.filter(m=>m.type==='error');
  if(errors.length) throw Error(errors.map(m=>m.lineNum+' '+m.message).join('\n'));
  const bind=device.createBindGroupLayout({entries:Array.from({length:9},(_,binding)=>({
    binding,visibility:GPUShaderStage.COMPUTE,buffer:{type:binding===0?'uniform':binding===1?'read-only-storage':'storage'}
  }))});
  const layout=device.createPipelineLayout({bindGroupLayouts:[bind]});
  const stages=['scatter','normalizeGrid','pressure','transport','lighting'];
  const pipelines=Object.fromEntries(await Promise.all(stages.map(async entryPoint=>[entryPoint,
    await device.createComputePipelineAsync({layout,compute:{module,entryPoint}})])));
  let state,working=false,lost=false;
  device.lost.then(()=>{lost=true;});
  const usage=GPUBufferUsage;
  function release() {
    if(!state) return;
    for(const buffer of [...state.buffers,state.read]) buffer.destroy();
    state=null;
  }
  function allocate(n) {
    release();
    const count=n*n*n;
    // 128^3 needs 160 MiB of working buffers, exclusively allocated on demand.
    if(count*32>device.limits.maxStorageBufferBindingSize) throw Error(tr('render.lower'));
    const buf=(size,flags=usage.STORAGE)=>device.createBuffer({size,usage:flags});
    const buffers=[buf(112,usage.UNIFORM|usage.COPY_DST),buf(8192*48,usage.STORAGE|usage.COPY_DST),
      buf(count*32,usage.STORAGE|usage.COPY_DST),buf(count*16),buf(count*16),
      buf(count*4),buf(count*4),buf(count*16),buf(count*4,usage.STORAGE|usage.COPY_SRC)];
    const group=swap=>device.createBindGroup({layout:bind,entries:buffers.map((buffer,binding)=>({
      binding,resource:{buffer:swap&&(binding===5||binding===6)?buffers[11-binding]:buffer}
    }))});
    state={n,buffers,groups:[group(false),group(true)],read:buf(count*4,usage.MAP_READ|usage.COPY_DST)};
  }
  return {
    dispose:release,
    async solve(cam,n=resolutions[cam.look.quality]) {
      if(lost||working||![32,64,128].includes(n)) throw Error(tr('render.start'));
      if(!cam.gas?.length) return;
      const domain=gasDomain(cam,n);
      working=true;
      device.pushErrorScope('validation');
      device.pushErrorScope('out-of-memory');
      try {
        if(state?.n!==n) allocate(n);
        const {buffers,groups,read}=state;
        device.queue.writeBuffer(buffers[0],0,domain.uniforms);
        device.queue.writeBuffer(buffers[1],0,cam.gas);
        const encoder=device.createCommandEncoder();
        encoder.clearBuffer(buffers[2]);
        const pass=encoder.beginComputePass();
        function run(name,slot=0) {
          pass.setPipeline(pipelines[name]);pass.setBindGroup(0,groups[slot]);
          if(name==='scatter') pass.dispatchWorkgroups(cam.gas.length/12);
          else pass.dispatchWorkgroups(n/4,n/4,n/4);
        }
        run('scatter');
        run('normalizeGrid');
        // An even number of Jacobi iterations leaves pressure in buffer 5.
        for(let i=0;i<(n>=64?8:4);i++) run('pressure',i%2);
        run('transport');run('lighting');pass.end();
        encoder.copyBufferToBuffer(buffers[8],0,read,0,read.size);
        device.queue.submit([encoder.finish()]);
        await read.mapAsync(GPUMapMode.READ);
        try {return {...domain,bytes:new Uint8Array(read.getMappedRange().slice(0)),backend:'WebGPU'};}
        finally {read.unmap();}
      } finally {
        working=false;
        const oom=await device.popErrorScope(),error=await device.popErrorScope();
        if(oom||error) {release();throw Error((oom||error).message);}
      }
    }
  };
}
export async function browserSolver() {
  if(!navigator.gpu) throw Error(tr('render.webgpu'));
  const adapter=await navigator.gpu.requestAdapter({powerPreference:'high-performance'});
  if(!adapter) throw Error(tr('render.adapter'));
  const device=await adapter.requestDevice();
  const res=await fetch('/gas.wgsl');
  if(!res.ok) throw Error(tr('render.fluid'));
  return createSolver(device,await res.text());
}

// Portable 32^3 PIC update. The field is borrowed until the next build on
// this core. A GPU field can be consumed by the same CPU ray integrator.
export function portableField(cam,core,n=core.native.volumeSize()) {
  const api=core.native;
  if(n!==api.volumeSize()) throw Error(tr('render.resolution'));
  const domain=gasDomain(cam,n);
  core.memory.set(domain.uniforms,api.volumeSettings()/4);
  api.solveVolume();
  return {...domain,bytes:new Uint8Array(api.memory.buffer,api.volumeField(),4*n**3),backend:'Wasm'};
}
export function integrate(cam,core,w,h,pixels,mask,depth) {
  if(!volumetric(cam)) return;
  if(w>4096) throw Error(tr('render.width'));
  const api=core.native,field=cam.field??portableField(cam,core);
  if(field.backend!=='Wasm') {
    core.memory.set(field.uniforms,api.volumeSettings()/4);
    new Uint8Array(api.memory.buffer,api.volumeField(),field.bytes.length).set(field.bytes);
  }
  api.volumeNoise();
  const row=new Float32Array(api.memory.buffer,api.volumeDepth(),w);
  if(!depth) row.fill(-1e8);
  for(let y=0;y<h;y++) {
    if(depth) row.set(depth.subarray(w*y,w*y+w));
    let k=api.rayRow(w,h,y,...cam.right,...cam.up,...cam.eye,cam.span,cam.focus,cam.perspective)>>>2;
    for(let x=0,i=w*y;x<w;x++,i++,k+=4) {
      const a=core.memory[k+3];
      if(!a) continue;
      for(let c=0;c<3;c++) pixels[3*i+c]=pixels[3*i+c]*(1-a)+core.memory[k+c];
      mask[i]+=a*(1-mask[i]);
    }
  }
}
