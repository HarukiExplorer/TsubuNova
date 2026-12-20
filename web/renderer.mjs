import {readTexture} from './texture.mjs';
import {readMesh} from './geometry.mjs';
import {tr} from './i18n.mjs';
import {shaderPlan,shaderKey,interpreter} from './shader.mjs';
import {volumetric,portableField,browserSolver} from './volume.mjs';
import {poseValues,layerSpace} from './pose.mjs';
import {castLayout} from './cast.mjs';
import {phase,curve,timeline,keyArgs,travelValues} from './timing.mjs';
import {lightValues} from './lighting.mjs';
import {colliderData} from './colliders.mjs';
import {forceValues} from './forces.mjs';
import {fields,lodFraction} from './project.mjs';
import {filterLights} from './light-filter.mjs';
import {hardware} from './webgl-renderer.mjs';
import {referenceFrame} from './software-renderer.mjs';
export {referenceFrame,captureFrame,expose} from './software-renderer.mjs';

export async function kernel(bytes) {
  return createKernel(await WebAssembly.compile(bytes));
}
// Both the WASM stream and the sorted view are borrowed until this kernel's
// next frame. Each preview (including comparison A) owns a separate kernel.
function createDrawOrder() {
  let sorted=new Float32Array(0),groups=new Uint8Array(0);
  const cursor=new Uint32Array(3);
  return (out,cam,volume,programs)=>{
    if(sorted.length<out.length) {
      sorted=new Float32Array(out.length);
      groups=new Uint8Array(out.length/40);
    }
    const count=out.length/40,ids=cam.draw?.indices;
    // Performance reports keep their own per-frame attribution.
    if(ids) cam.draw.indices=new Uint8Array(ids.length);
    let rocks=0,under=0,over=0;
    for(let q=0;q<count;q++) {
      const kind=out[q*40+9];
      if(volume&&kind>=61) {groups[q]=3;continue;}
      const solid=(kind>=60&&kind<61)||(kind>=16&&kind<48&&programs[Math.floor(kind)-16]?.rock);
      if(solid) {groups[q]=0;rocks++;}
      else if(volume&&!(kind>=11&&kind<12)) {groups[q]=2;over++;}
      else {groups[q]=1;under++;}
    }
    cursor[0]=0;
    cursor[1]=cam.rockQuads=rocks;
    cursor[2]=cam.underQuads=rocks+under;
    // Copy contiguous runs in emission order. This preserves blending and
    // avoids constructing a typed array view for each individual quad.
    for(let q=0;q<count;) {
      const group=groups[q],start=q++;
      while(q<count&&groups[q]===group) q++;
      if(group===3) continue;
      const dst=cursor[group];
      sorted.set(out.subarray(start*40,q*40),dst*40);
      if(ids) cam.draw.indices.set(ids.subarray(start,q),dst);
      cursor[group]+=q-start;
    }
    return sorted.subarray(0,(rocks+under+over)*40);
  };
}

function placementArgs({radius=1,intensity=1,target,center=[0,0,0]},focus,layout) {
  const point=target??[0,0,0];
  if(!Number.isFinite(radius)||radius<.01||radius>100||!Number.isFinite(intensity)||intensity<0||intensity>16||
     ![point,center].every(v=>Array.isArray(v)&&v.length===3&&[v[0],v[1],v[2]].every(n=>Number.isFinite(n)&&Math.abs(n)<=100000)))
    throw Error('Invalid preview placement');
  return [radius,intensity,focus,target?1:0,...point,...center,layout?.core??-1,layout?.anchors??0,layout?.trails??0];
}

function placeGas(gas,[scale,,focus,aim,x,y,z,cx,cy,cz]) {
  // Radius and weight already reflect the transformed preview vertices.
  // Evaluate 3D materials in the authored space, then move density samples.
  for(let j=0;j<gas.length;j+=12) {
    gas[j]=gas[j]*scale+x-cx;
    gas[j+1]=gas[j+1]*scale+y-cy;
    gas[j+2]=(gas[j+2]-focus)*scale+(aim?z:focus)-cz;
    for(let k=8;k<=10;k++) gas[j+k]*=scale;
  }
}

export function createKernel(module) {
  const order=createDrawOrder();
  const {exports:core}=new WebAssembly.Instance(module,{env:{tsubunovaSin:Math.sin,tsubunovaCos:Math.cos}});
  // Run static initializers once. Without an explicit entry, wasm-ld can
  // insert calls before every export, resetting fields between setters.
  core.__wasm_call_ctors();
  const data = new Float32Array(core.memory.buffer,core.buffer());
  let programs=[],shaders=[],materials=[],lod,compact=false,focus=0,layout;
  return {
    native:core,
    lodCount:distance=>core.lodCount(lodFraction(lod,distance)),
    shade:core.shade,
    memory:new Float32Array(core.memory.buffer),
    set(project,plan=shaderPlan([project])) {
      lod=project.lod;
      focus=project.focus;
      layout=castLayout(project);
      programs=plan.programs;
      shaders=programs.map(p=>interpreter(p,core));
      materials=[];
      core.clearLayers();
      for(const [index,l] of timeline(project.layers).entries()) {
        if(l.enabled&&l.motion==='volume'&&l.shader) materials.push({index,l,run:interpreter(plan.materials.get(l.shader),core)});
        core.addLayer(...fields(l,plan.slots.get(shaderKey(l)),project.look));
        if(l.travel) core.setTravel(...travelValues(l.travel));
        if(l.pose) core.setPose(...poseValues(l.pose));
        if(l.texture) {
          const pixels=readTexture(l.texture);
          const {tiles=0,u=0,v=0,ripple=0,mirror=false}=l.flow??{};
          const offset=core.setTexture(tiles,u,v,ripple,+mirror);
          if(!offset) throw Error(tr('tex.count'));
          new Uint8Array(core.memory.buffer,offset,pixels.length).set(pixels);
        }
        if(l.mesh) {
          const {points,faces,xyz,ids}=readMesh(l.mesh);
          const offset=core.setMesh(points,faces);
          if(!offset) throw Error(tr('model.limit'));
          new Float32Array(core.memory.buffer,offset,xyz.length).set(xyz);
          new Int32Array(core.memory.buffer,offset+2048*3*4,ids.length).set(ids);
        }
        if(project.look?.rig&&['rock','debris'].includes(l.motion)) core.setLights(...lightValues(project.look.rig));
        if(l.physics) {
          core.setForces(...forceValues(l.physics));
          if(l.physics.collider) {
            const data=colliderData(l.physics.collider);
            const offset=core.setCollider(data.length);
            if(!offset) throw Error(tr('collider.budget'));
            new Float32Array(core.memory.buffer,offset,data.length).set(data);
          }
        }
        for(const k of l.keys??[]) core.addKey(...keyArgs(k));
      }
      compact=!!core.canInstance?.();
    },
    frame(seed,time,cam,instances,clip=false) {
      const {right,up}=cam;
      const placement=cam.placement?placementArgs(cam.placement,focus,layout):[];
      illuminate(cam,time,placement);
      cam.programs=programs;cam.shaders=shaders;
      const packed=!!(compact&&!cam.draw&&instances?.());
      const n = core.frame(seed,time,...right,...up,lodFraction(lod,cam.distance),packed?1:0,
        ...(cam.eye??[0,0,0]),packed&&clip?cam.span:0,cam.focus,cam.perspective,cam.aspect,cam.span/cam.height,...placement);
      cam.batches=packed&&core.batchCount()?new Int32Array(core.memory.buffer,core.batches(),core.batchCount()*2):null;
      const out=data.subarray(0,n*10);
      cam.gas=new Float32Array(core.memory.buffer,core.gasBuffer(),core.gasCount()*12);
      for(const material of materials) applyMaterial(material,core,cam.gas,time);
      if(placement.length&&cam.gas.length) placeGas(cam.gas,placement);
      cam.seed=seed;cam.time=time;cam.field=null;
      cam.rockQuads=0;cam.underQuads=0;
      const volume=volumetric(cam);
      if(!volume&&!cam.layers?.some(l=>l.enabled&&['rock','debris'].includes(l.motion))) return out;
      return order(out,cam,volume,programs);
    }
  };
}

// Evaluate before scatter so browser, portable previews and cached runtime
// volumes all receive the same particle colors and optical weights.
function applyMaterial({index,l,run},core,gas,time) {
  const start=index?core.gasEnd(index-1)*12:0,end=core.gasEnd(index)*12;
  if(start===end) return;
  const t=Math.max(0,Math.min(1,phase(l,time))),d=1-t;
  const ox=d*l.radius,oz=d*l.height+l.offset-.5*l.gravity*l.life*l.life*t*d;
  const space=l.pose?layerSpace(l):null;
  for(let j=start;j<end;j+=12) {
    let x=gas[j],y=gas[j+1],z=gas[j+2];
    if(space) {
      [x,y,z]=space.local([x,y,z]);
      z+=l.offset;
    }
    const rgba=run((x-ox)/l.size,y/l.size,t,1,
      gas[j+4],gas[j+5],gas[j+6],(z-oz)/l.size,gas[j+11],gas[j+7]);
    for(let k=0;k<3;k++) gas[j+4+k]=Math.min(2,rgba[k]);
    gas[j+7]*=rgba[3];
  }
}
function illuminate(cam,time,placement) {
  const smooth=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x);};
  cam.lens=[0,0,0];
  for(const l of cam.layers||[]) {
    const t=phase(l,time);
    if(!l.enabled||t<0||t>=1||l.motion!=='horizon') continue;
    const k=smooth(t*6)*(1-smooth((t-.745)/.255));
    const [scale=1,,focus=0,aim,x=0,y=0,z=0,cx=0,cy=0,cz=0]=placement;
    const center=[x-cx,y-cy,(l.offset-focus)*scale+(aim?z:focus)-cz-cam.focus];
    const dot=axis=>axis[0]*center[0]+axis[1]*center[1]+axis[2]*center[2];
    const den=cam.span-dot(cam.eye)*cam.perspective;
    if(den>0) cam.lens=[dot(cam.right)/den,dot(cam.up)/den,
      l.radius*scale*curve(l.keys,'scale',(time-(l.delay??0))/l.life)*k/den];
  }
}

export function camera({yaw,pitch,zoom,ortho},p,w,h) {
  const c = Math.cos(yaw), s = Math.sin(yaw), a = Math.cos(pitch), b = Math.sin(pitch);
  const right=[c,s,0], up=[s*b,-c*b,a], eye=[-s*a,c*a,b];
  const span = p.span / zoom * Math.max(1,h/w*.93);
  return {right,up,eye,span,aspect:w/h,height:h,focus:p.focus,perspective:ortho?0:.64/zoom,layers:timeline(p.layers),look:p.look,detailScale:p.layers.find(l=>l.enabled&&l.motion==='volume')?.size*.7,
    cinematic:p.layers.some(l=>l.enabled&&['horizon','fireball','infall','gather','ice','shader','rock','volume','debris','beam'].includes(l.motion))};
}

export function createRenderer(canvas,core,{full=false}={}) {
  // A separate render surface lets us switch to the same CPU renderer as MCP
  // without invalidating pointer handlers if a GPU context is lost.
  const surface=typeof document==='undefined'?new OffscreenCanvas(1,1):document.createElement('canvas');
  const ctx=canvas.getContext('2d',{alpha:false});
  const gl=surface.getContext('webgl2',{alpha:false,depth:false,antialias:false,powerPreference:'high-performance'});
  let draw;
  try {if(gl) draw=hardware(surface,gl,core);} catch(e) {console.warn('WebGL initialization failed',e.message);}
  const render=(data,cam,w,h,grid)=>{
    if(volumetric(cam)&&!cam.field) cam.field=portableField(cam,core);
    if(draw&&!gl.isContextLost()) {
      if(!cam.batches) filterLights(data,cam,h);
      draw(data,cam,w,h,grid);
      if(canvas.width!==w||canvas.height!==h) { canvas.width=w;canvas.height=h; }
      ctx.drawImage(surface,0,0);
      return;
    }
    // A GPU can disappear between sampling the frame and drawing it.
    if(cam.batches) data=core.frame(cam.seed,cam.time,cam);
    // Bound the CPU fallback even on ultra-wide or high-DPI monitors.
    const scale=full?1:Math.min(1,400/Math.max(w,h));
    w=Math.max(64,Math.round(w*scale));h=Math.max(64,Math.round(h*scale));
    if(canvas.width!==w||canvas.height!==h) { canvas.width=w;canvas.height=h; }
    const rgb=referenceFrame(data,cam,h,w,core,true);
    ctx.putImageData(new ImageData(rgb,w,h),0,0);
  };
  const canInstance=()=>draw&&!gl.isContextLost()&&draw.instances();
  render.sample=(seed,time,cam)=>core.frame(seed,time,cam,canInstance,!!cam.clip);
  let compute,solver,cache;
  render.field=async(cam,revision)=>{
    if(!volumetric(cam)) return cam.batches?'WebGL 2 · '+tr('render.instances'):'';
    if(cache?.revision===revision&&cache.time===cam.time&&cache.quality===cam.look.quality) {
      cam.field=cache.field;
    } else {
      if(draw&&!gl.isContextLost()) {
        try {
          compute??=browserSolver();
          solver=await compute;
          if(solver) cam.field=await solver.solve(cam);
        } catch(e) {
          solver?.dispose();compute=Promise.resolve(null);
          console.warn('WebGPU unavailable. Using the portable volume renderer.',e.message);
        }
      }
      cam.field??=portableField(cam,core);
      cache={revision,time:cam.time,quality:cam.look.quality,field:cam.field};
    }
    return cam.field.backend+' · '+cam.field.n+'³';
  };
  render.prepare=project=>{
    const {programs}=shaderPlan([project]);
    if(draw&&!gl.isContextLost()) draw.prepare(programs);
  };
  return render;
}
