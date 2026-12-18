import {instancePass} from './instances.mjs';
import {readTexture} from './texture.mjs';
import {readMesh} from './geometry.mjs';
import {tr} from './i18n.mjs';
import {shaderPlan,shaderKey,browserShader,interpreter} from './shader.mjs';
import {optics} from './optics.mjs';
import {volumePass} from './march.mjs';
import {volumetric,integrate,portableField,browserSolver} from './volume.mjs';
import {phase,curve,timeline,keyArgs,travelValues} from './timing.mjs';
import {lightValues} from './lighting.mjs';
import {colliderData} from './colliders.mjs';
import {forceValues} from './forces.mjs';
import {fields,maxQuads,lodFraction} from './project.mjs';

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

export function createKernel(module) {
  const order=createDrawOrder();
  const {exports:core}=new WebAssembly.Instance(module,{env:{tsubunovaSin:Math.sin,tsubunovaCos:Math.cos}});
  const data = new Float32Array(core.memory.buffer,core.buffer());
  let programs=[],shaders=[],materials=[],lod,compact=false;
  return {
    native:core,
    lodCount:distance=>core.lodCount(lodFraction(lod,distance)),
    shade:core.shade,
    memory:new Float32Array(core.memory.buffer),
    set(project,plan=shaderPlan([project])) {
      lod=project.lod;
      programs=plan.programs;
      shaders=programs.map(p=>interpreter(p,core));
      materials=[];
      core.clearLayers();
      for(const [index,l] of timeline(project.layers).entries()) {
        if(l.enabled&&l.motion==='volume'&&l.shader) materials.push({index,l,run:interpreter(plan.materials.get(l.shader),core)});
        core.addLayer(...fields(l,plan.slots.get(shaderKey(l)),project.look));
        if(l.travel) core.setTravel(...travelValues(l.travel));
        if(l.texture) {
          const pixels=readTexture(l.texture);
          const offset=core.setTexture();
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
    frame(seed,time,cam,instances) {
      const {right,up}=cam;
      illuminate(cam,time);
      cam.programs=programs;cam.shaders=shaders;
      const packed=!!(compact&&!cam.draw&&instances?.());
      const n = core.frame(seed,time,...right,...up,lodFraction(lod,cam.distance),packed?1:0);
      cam.batches=packed&&core.batchCount()?new Int32Array(core.memory.buffer,core.batches(),core.batchCount()*2):null;
      const out=data.subarray(0,n*10);
      cam.gas=new Float32Array(core.memory.buffer,core.gasBuffer(),core.gasCount()*12);
      for(const material of materials) applyMaterial(material,core,cam.gas,time);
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
  for(let j=start;j<end;j+=12) {
    const rgba=run((gas[j]-ox)/l.size,gas[j+1]/l.size,t,1,
      gas[j+4],gas[j+5],gas[j+6],(gas[j+2]-oz)/l.size,gas[j+11],gas[j+7]);
    for(let k=0;k<3;k++) gas[j+4+k]=Math.min(2,rgba[k]);
    gas[j+7]*=rgba[3];
  }
}
function illuminate(cam,time) {
  const smooth=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x);};
  cam.lens=[0,0,0];
  for(const l of cam.layers||[]) {
    const t=phase(l,time);
    if(!l.enabled||t<0||t>=1||l.motion!=='horizon') continue;
    const k=smooth(t*6)*(1-smooth((t-.745)/.255));
    const z=l.offset-cam.focus,den=cam.span-z*cam.eye[2]*cam.perspective;
    if(den>0) cam.lens=[0,z*cam.up[2]/den,l.radius*curve(l.keys,'scale',(time-(l.delay??0))/l.life)*k/den];
  }
}

export function camera({yaw,pitch,zoom,ortho},p,w,h) {
  const c = Math.cos(yaw), s = Math.sin(yaw), a = Math.cos(pitch), b = Math.sin(pitch);
  const right=[c,s,0], up=[s*b,-c*b,a], eye=[-s*a,c*a,b];
  const span = p.span / zoom * Math.max(1,h/w*.93);
  return {right,up,eye,span,focus:p.focus,perspective:ortho?0:.64/zoom,layers:timeline(p.layers),look:p.look,detailScale:p.layers.find(l=>l.enabled&&l.motion==='volume')?.size*.7,
    cinematic:p.layers.some(l=>l.enabled&&['horizon','fireball','infall','ice','shader','rock','volume','debris'].includes(l.motion))};
}

const vertex = `#version 300 es
precision highp float;
layout(location=0) in vec3 pos;
layout(location=1) in vec2 uv;
layout(location=2) in vec3 rgb;
layout(location=3) in vec2 info;
uniform vec3 right, up, eye;
uniform float span, focus, aspect, perspective;
out vec2 tex;
out vec3 color;
flat out vec2 props;
void main(){
  vec3 p=pos-vec3(0,0,focus);
  float w=1.-dot(p,eye)*perspective/span;
  float depth=perspective>0. ? .94*w-.12 : -dot(p,eye)*.0001;
  gl_Position=vec4(2.*vec2(dot(p,right)/aspect,dot(p,up))/span,depth,w);
  tex=uv; color=rgb; props=info;
}`;
const fragment = `#version 300 es
precision highp float;
in vec2 tex;
in vec3 color;
flat in vec2 props;
uniform vec3 eye;
out vec4 result;
${optics}
void main(){
  if(props.y>=8.) {
    result=fxSurface(tex.x,tex.y,props.y,props.x,color.r,color.g,color.b,abs(dot(eye,vec3(-.2471,-.1224,.9612))));
    return;
  }
  vec2 q=abs(tex);
  float style=mod(props.y,4.);
  bool streak=props.y>3.5;
  float r=streak?q.x:length(q);
  float energy=exp2(-9.*r*r);
  if(style>2.5) energy=1.-smoothstep(.55,.95,1.6*q.x+q.y);
  else if(style>1.5) energy=exp2(-5.*r*r)*(1.-smoothstep(.65,1.,r));
  else if(style>.5) energy=exp2(-42.*r*r)+.6*exp2(-62.*min(q.x,q.y))*(1.-smoothstep(0.,1.,length(q)));
  else energy+=.7*exp2(-55.*r*r);
  if(streak) energy*=(1.-q.y)*smoothstep(0.,.055,q.y);
  result=vec4(color*energy*props.x,0.);
}`;
const screen = `#version 300 es
out vec2 uv;
void main(){
  uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
  gl_Position=vec4(uv*2.-1.,0.,1.);
}`;
const post = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D scene;
uniform float aspect,span,focus,perspective;
uniform vec3 right,up,eye;
uniform bool grid,cinematic;
uniform vec3 lens,grade;
out vec4 result;
float lines(vec2 p) {
  vec2 f=abs(fract(p-.5)-.5)/max(fwidth(p),vec2(.0001));
  return 1.-min(1.,min(f.x,f.y));
}
void main(){
  vec2 t=(uv-.5)*vec2(aspect,1.);
  vec2 dxy=t-lens.xy;
  float a=lens.z*lens.z;
  t-=dxy*min(.83,a/max(.00001,dot(dxy,dxy)))*(1.-smoothstep(1.7,4.,length(dxy)/max(.00001,lens.z)));
  vec3 ray=right*t.x+up*t.y;
  vec3 bg=mix(vec3(.067,.073,.089),vec3(.022,.025,.033),smoothstep(0.,.82,length(t)));
  if(grid){
    float dy=eye.z-ray.z*perspective;
    float d=(focus+ray.z*span)/max(.0001,dy);
    vec2 ground=ray.xy*(span+d*perspective)-eye.xy*d;
    float fade=exp(-3.2*dot(ground,ground)/(span*span))*smoothstep(.0,.18,dy);
    float pattern=.105*lines(ground/25.)+.08*lines(ground/100.);
    bg+=vec3(.70,.76,.9)*pattern*fade*step(.0,span+d*perspective);
  }
  vec4 sample0=textureLod(scene,uv,0.);
  vec3 base=sample0.rgb;
  vec3 glow=.33*textureLod(scene,uv,1.5).rgb+.48*textureLod(scene,uv,3.0).rgb+
            .68*textureLod(scene,uv,4.5).rgb+.62*textureLod(scene,uv,6.).rgb;
  vec3 c=(base+glow*(cinematic ? .38 : .80)*grade.y)*grade.x;
  vec3 excess=max(c-.36,vec3(0.));
  if(cinematic||grade.z!=1.) c=min(c,vec3(.36))+.64*excess/(.64+excess);
  c+=2.3*(grade.z-1.)*c*(1.-c)*(c-.38);
  result=vec4(bg*(1.-sample0.a)+c,1.);
}`;
function program(gl,vs,fs) {
  const p = gl.createProgram();
  for(const [kind,src] of [[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]) {
    const shader=gl.createShader(kind);
    gl.shaderSource(shader,src);
    gl.compileShader(shader);
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) {
      const error=gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);gl.deleteProgram(p);throw Error(error);
    }
    gl.attachShader(p,shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(p);
  if(!gl.getProgramParameter(p,gl.LINK_STATUS)) {
    const error=gl.getProgramInfoLog(p);gl.deleteProgram(p);throw Error(error);
  }
  const loc = key=>gl.getUniformLocation(p,key);
  const uniforms = Object.fromEntries(['up','eye','right','focus','span','aspect','perspective','grid','cinematic','lens','grade'].map(key=>[key,loc(key)]));
  const use=(cam,aspect,grid)=>{
    gl.useProgram(p);
    for(const k of ['up','right','eye']) gl.uniform3fv(uniforms[k],cam[k]);
    for(const k of ['focus','span','perspective']) gl.uniform1f(uniforms[k],cam[k]);
    gl.uniform1f(uniforms.aspect,aspect);
    if(uniforms.grid) {
      gl.uniform1i(uniforms.grid,grid?1:0);
      gl.uniform1i(uniforms.cinematic,cam.cinematic?1:0);
      gl.uniform3fv(uniforms.lens,cam.lens);
      gl.uniform3f(uniforms.grade,2**(cam.look?.exposure??0),cam.look?.bloom??1,cam.look?.contrast??1);
    }
  };
  use.program=p;
  use.release=()=>gl.deleteProgram(p);
  return use;
}

// Convolve tiny light sources with a pixel footprint. Conserve total light as the
// profile widens, matching the end points shared by consecutive ribbon quads.
function filterLights(data,cam,h) {
  if(!cam.cinematic) return;
  const pixel=cam.span/h;
  function widen(i,j,k) {
    for(let a=0;a<3;++a) {
      const dx=(data[j+a]-data[i+a])*(k-1)*.5;
      data[i+a]-=dx; data[j+a]+=dx;
    }
  }
  function scale(i) {
    const dx=data[i+10]-data[i],dy=data[i+11]-data[i+1],dz=data[i+12]-data[i+2];
    const w2=.25*(dx*dx+dy*dy+dz*dz);
    return Math.sqrt(1+2.56*pixel*pixel/Math.max(1e-9,w2));
  }
  for(let i=0;i<data.length;i+=40) {
    const kind=data[i+9];
    if(kind>=8 || data[i+8]===0) continue;
    const k=scale(i);
    if(kind>=4) {
      const end=scale(i+20);
      widen(i,i+10,k);widen(i+20,i+30,end);
      for(let j=i;j<i+40;j+=10) data[j+8]*=2/(k+end);
    } else {
      widen(i,i+20,k);widen(i+10,i+30,k);
      for(let j=i;j<i+40;j+=10) data[j+8]/=k*k;
    }
  }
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
  render.sample=(seed,time,cam)=>core.frame(seed,time,cam,canInstance);
  let compute,solver,cache;
  render.field=async(cam,revision)=>{
    if(!volumetric(cam)) return cam.batches?'WebGL 2 · '+tr('render.instances'):'';
    if(cache?.revision===revision&&cache.time===cam.time) {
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
      cache={revision,time:cam.time,field:cam.field};
    }
    return cam.field.backend+' · '+cam.field.n+'³';
  };
  render.prepare=project=>{
    const {programs}=shaderPlan([project]);
    if(draw&&!gl.isContextLost()) draw.prepare(programs);
  };
  return render;
}
function hardware(canvas,gl,core) {
  const base=program(gl,vertex,fragment), composite=program(gl,screen,post);
  const variants=new Map();
  const capacity=Math.max(0,gl.getParameter(gl.MAX_FRAGMENT_UNIFORM_VECTORS)-16);
  let current,active;
  function prepare(programs=[]) {
    if(!programs.length) return base;
    // A simulation retains its immutable shader plan between frames.
    if(current===programs) return active;
    const {source,values}=browserShader(fragment,programs,capacity);
    let shader=variants.get(source);
    if(!shader) {
      shader=program(gl,vertex,source);
      if(values) shader.params=gl.getUniformLocation(shader.program,'novaValues[0]');
      if(variants.size>=3) {
        const first=variants.keys().next().value;
        variants.get(first).release();variants.delete(first);
      }
      variants.set(source,shader);
    }
    if(shader.params) {
      gl.useProgram(shader.program);
      gl.uniform4fv(shader.params,values);
    }
    active=shader;current=programs;
    return shader;
  }
  const vertices=gl.createBuffer(),elements=gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER,vertices);
  for(const [slot,n,offset] of [[0,3,0],[1,2,12],[2,3,20],[3,2,32]]) {
    gl.enableVertexAttribArray(slot);
    gl.vertexAttribPointer(slot,n,gl.FLOAT,false,40,offset);
  }
  const indices=new Uint32Array(maxQuads*6);
  for(let i=0;i<indices.length/6;i++) {
    const a=i*4;
    indices.set([a,a+1,a+2,a,a+2,a+3],i*6);
  }
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,elements);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW);
  const depth=gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D,depth);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
  const march=volumePass(gl,screen,program,core);
  const scene=gl.createTexture(), frame=gl.createFramebuffer();
  gl.bindTexture(gl.TEXTURE_2D,scene);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.bindFramebuffer(gl.FRAMEBUFFER,frame);
  gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,scene,0);
  let width,height,instanced;
  const halfFloat=!!gl.getExtension('EXT_color_buffer_float');
  const draw=(data,cam,w,h,grid)=>{
    const particles=prepare(cam.programs);
    gl.bindFramebuffer(gl.FRAMEBUFFER,frame);
    if(w!==width || h!==height) {
      canvas.width=width=w; canvas.height=height=h;
      gl.viewport(0,0,w,h);
      gl.bindTexture(gl.TEXTURE_2D,depth);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.DEPTH_COMPONENT24,w,h,0,gl.DEPTH_COMPONENT,gl.UNSIGNED_INT,null);
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,depth,0);
      gl.bindTexture(gl.TEXTURE_2D,scene);
      gl.texImage2D(gl.TEXTURE_2D,0,halfFloat?gl.RGBA16F:gl.RGBA8,w,h,0,gl.RGBA,halfFloat?gl.HALF_FLOAT:gl.UNSIGNED_BYTE,null);
    }
    gl.depthMask(true);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    particles(cam,w/h,grid);
    const batch=(begin,end)=>{
      if(end>begin) gl.drawElements(gl.TRIANGLES,(end-begin)*6,gl.UNSIGNED_INT,begin*24);
    };
    if(data.length) gl.bufferData(gl.ARRAY_BUFFER,data,gl.STREAM_DRAW);
    const rocks=cam.rockQuads??0;
    if(rocks) {
      gl.enable(gl.DEPTH_TEST);batch(0,rocks);gl.depthMask(false);
    }
    if(cam.batches) instanced(cam.batches,cam,w,h,particles);
    else if(cam.field) {
      batch(rocks,cam.underQuads);
      gl.disable(gl.DEPTH_TEST);
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,null,0);
      march(cam,w/h,depth);
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,depth,0);
      if(rocks) gl.enable(gl.DEPTH_TEST);
      particles(cam,w/h,grid);batch(cam.underQuads,data.length/40);
    } else batch(rocks,data.length/40);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    gl.generateMipmap(gl.TEXTURE_2D);
    composite(cam,w/h,grid);
    gl.drawArrays(gl.TRIANGLES,0,3);
  };
  draw.instances=()=>{
    if(instanced===undefined) {
      try {instanced=instancePass(gl,program,fragment,vertices,elements);}
      catch(e) {
        gl.bindVertexArray(null);
        instanced=null;
        console.warn('Using the expanded particle buffer',e.message);
      }
    }
    return !!instanced;
  };
  draw.prepare=prepare;
  return draw;
}

function smooth(a,b,x) {
  const t=Math.min(1,Math.max(0,(x-a)/(b-a)));
  return t*t*(3-2*t);
}
// Counterpart of web/renderer.mjs's fragment shader. This renderer has no
// window, GPU or browser dependency. Pixels are sampled at their centers.
function light(u,v,kind) {
  const x=Math.abs(u),y=Math.abs(v),trail=kind>=4;
  const d=x*x+(trail?0:y*y);
  let e;
  switch(kind%4) {
    case 3:e=1-smooth(.55,.95,1.6*x+y);break;
    case 2:e=2**(-5*d)*(1-smooth(.65,1,Math.sqrt(d)));break;
    case 1:e=2**(-42*d)+.6*2**(-62*Math.min(x,y))*(1-smooth(0,1,Math.sqrt(x*x+y*y)));break;
    default:e=2**(-9*d)+.7*2**(-55*d);
  }
  return trail?e*(1-y)*smooth(0,.055,y):e;
}
function* raster(data,cam,n,width,core) {
  const draw=cam.draw;
  const peak=cam.cinematic?6:1;
  const pixels=new Float32Array(width*n*3);
  const mask=new Float32Array(width*n);
  const depth=cam.rockQuads?new Float32Array(width*n).fill(-Infinity):null;
  // Bound cost even if every layer consists of screen-filling billboards.
  let budget=48_000_000, shaderBudget=1_400_000_000;
  function project(i) {
    const x=data[i],y=data[i+1],z=data[i+2]-cam.focus;
    const dot=a=>x*a[0]+y*a[1]+z*a[2];
    const den=cam.span-dot(cam.eye)*cam.perspective;
    if(den<.01) return null;
    const k=n/den;
    return {localZ:k*data[i+5],green:k*data[i+6],blue:k*data[i+7],z:k*dot(cam.eye),x:width/2+k*dot(cam.right),y:n/2-k*dot(cam.up),u:k*data[i+3],v:k*data[i+4],k};
  }
  function triangle(a,b,c,i,excludeDiagonal) {
    const x0=Math.max(0,Math.floor(Math.min(a.x,b.x,c.x)));
    const x1=Math.min(width,Math.ceil(Math.max(a.x,b.x,c.x)));
    const y0=Math.max(0,Math.floor(Math.min(a.y,b.y,c.y)));
    const y1=Math.min(n,Math.ceil(Math.max(a.y,b.y,c.y)));
    const bx=b.x-a.x,by=b.y-a.y,cx=c.x-a.x,cy=c.y-a.y;
    const det=bx*cy-by*cx;
    if(x1<=x0||y1<=y0||Math.abs(det)<1e-8) return;
    budget-=(x1-x0)*(y1-y0);
    const slot=data[i+9]>=48?-1:Math.floor(data[i+9]+.01)-16;
    const rock=slot>=0&&cam.programs[slot].rock;
    const image=slot>=0&&cam.programs[slot].texture;
    // Budget actual fragment invocations. Thin triangles near a silhouette
    // have large bounding boxes but often cover only a handful of pixels.
    const cost=slot>=0?cam.programs[slot].cost:0;
    if(budget<0) throw Error(tr('render.overdraw'));
    for(let y=y0;y<y1;y++) for(let x=x0;x<x1;x++) {
      const dx=x+.5-a.x,dy=y+.5-a.y;
      const wb=(dx*cy-dy*cx)/det,wc=(dy*bx-dx*by)/det,wa=1-wb-wc;
      if(wb<0||wc<0||wa<0||(excludeDiagonal&&wc===0)) continue;
      const k=1/(wa*a.k+wb*b.k+wc*c.k);
      const u=k*(wa*a.u+wb*b.u+wc*c.u),v=k*(wa*a.v+wb*b.v+wc*c.v),kind=data[i+9];
      
      const j=(y*width+x)*3;
      if(draw) {draw.counts[draw.indices[i/40]]++;draw.pixels[j/3]++;}
      if(depth) {
        const z=k*(a.z*wa+b.z*wb+c.z*wc);
        if(z<=depth[j/3]) continue;
        if((kind>=60&&kind<61)||rock) depth[j/3]=z;
      }
      if(kind>=8) {
        if((shaderBudget-=cost)<0) throw Error(tr('render.shaderBudget'));
        const channel=slot>=0?k*(a.localZ*wa+b.localZ*wb+c.localZ*wc):data[i+5];
        const green=image?k*(a.green*wa+b.green*wb+c.green*wc):data[i+6];
        const blue=image?k*(a.blue*wa+b.blue*wb+c.blue*wc):data[i+7];
        const pixels4=slot>=0 ? cam.shaders[slot](u,v,(kind-16-slot)/.875,data[i+8],channel,green,blue) : core.memory;
        const off=slot>=0 ? 0 : core.shade(u,v,kind,data[i+8],data[i+5],data[i+6],data[i+7])>>>2;
        const pass=1-pixels4[off+3];
        mask[j/3]=1-pass*(1-mask[j/3]);
        for(let c=0;c<3;c++) pixels[j+c]=Math.min(peak,pass*pixels[j+c]+pixels4[off+c]);
      } else {
        const e=data[i+8]*light(u,v,kind);
        for(let c=0;c<3;c++) pixels[j+c]=Math.min(peak,pixels[j+c]+e*data[i+5+c]);
      }
    }
  }
  for(let i=0;i<=data.length;i+=40) {
    if(i===cam.underQuads*40&&volumetric(cam)) yield {pixels,mask,depth};
    if(i===data.length||!data[i+8]) continue;
    const a=project(i),b=project(i+10),c=project(i+20),d=project(i+30);
    if(!a||!b||!c||!d) continue;
    if(data[i+9]>=61) {
      // Camera-facing gas parcels are axis-aligned after projection. Rasterize
      // one circular footprint instead of scanning two full bounding boxes.
      const midX=(a.x+c.x)*.5,midY=(a.y+c.y)*.5,rx=midX-a.x,ry=a.y-midY;
      if(rx<1e-6||ry<1e-6) continue;
      const y0=Math.max(0,Math.floor(c.y)),y1=Math.min(n,Math.ceil(a.y));
      for(let y=y0;y<y1;y++) {
        const v=(midY-y-.5)/ry;
        if(Math.abs(v)>=1) continue;
        const extent=rx*Math.sqrt(1-v*v);
        const x0=Math.max(0,Math.floor(midX-extent)),x1=Math.min(width,Math.ceil(midX+extent));
        if(x0>=x1) continue;
        budget-=x1-x0;
        if(budget<0) throw Error(tr('render.overdraw3d'));
        for(let x=x0;x<x1;x++) {
          const u=(x+.5-midX)/rx,j=(y*width+x)*3;
          if(draw) {draw.counts[draw.indices[i/40]]++;draw.pixels[j/3]++;}
          if(depth&&a.z/a.k<=depth[j/3]) continue;
          const off=core.shade(u,v,data[i+9],data[i+8],data[i+5],data[i+6],data[i+7])>>>2;
          const pass=1-core.memory[off+3];
          mask[j/3]=1-pass*(1-mask[j/3]);
          for(let k=0;k<3;k++) pixels[j+k]=Math.min(peak,pass*pixels[j+k]+core.memory[off+k]);
        }
      }
    } else {
      triangle(a,b,c,i,false);triangle(a,c,d,i,true);
    }
  }
  return {pixels,mask};
}
function composite({pixels:base,mask},n,width,cam,core,rgba) {
  const cutout=rgba==='cutout';
  const lit=base.slice();
  let prior=base,pw=width,ph=n;
  for(const [index,gain] of [.12,.14,.38,.27,.27,.49].entries()) {
    const w=pw>>1,h=ph>>1,small=new Float32Array(w*h*3);
    if(cutout&&Math.min(w,h)<6) break;
    // Odd sprite dimensions must not shift the center of successive bloom
    // levels toward the lower right or spread light over the entire cell.
    if(cutout&&((pw&1)||(ph&1))) {
      for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
        const u=(x+.5)*pw/w-.5,v=(y+.5)*ph/h-.5;
        const ix=Math.floor(u),iy=Math.floor(v),fx=u-ix,fy=v-iy;
        for(let c=0;c<3;c++) {
          const a=(iy*pw+ix)*3+c,b=a+3*pw;
          small[(y*w+x)*3+c]=(1-fy)*((1-fx)*prior[a]+fx*prior[a+3])+fy*((1-fx)*prior[b]+fx*prior[b+3]);
        }
      }
    } else for(let y=0;y<h;y++) for(let x=0;x<w;x++) for(let c=0;c<3;c++) {
      const j=(y*pw*2+x*2)*3+c;
      small[(y*w+x)*3+c]=.25*(prior[j]+prior[j+3]+prior[j+pw*3]+prior[j+pw*3+3]);
    }
    if(w<1||h<1) break;
    const weight=(cam.cinematic?gain*.46:gain)*(cam.look?.bloom??1);
    for(let y=0;y<n;y++) {
      const v=Math.max(0,Math.min(h-1,(y+.5)*h/n-.5)),iy=Math.floor(v),fy=v-iy;
      for(let x=0;x<width;x++) {
        const u=Math.max(0,Math.min(w-1,(x+.5)*w/width-.5)),ix=Math.floor(u),fx=u-ix;
        const j=(iy*w+ix)*3,dx=ix===w-1?0:3,dy=iy===h-1?0:w*3;
        for(let c=0;c<3;c++) {
          const a=j+c,b=a+dy;
          lit[(y*width+x)*3+c]+=weight*((1-fy)*((1-fx)*small[a]+fx*small[a+dx])+fy*((1-fx)*small[b]+fx*small[b+dx]));
        }
      }
    }
    prior=small;pw=w;ph=h;
  }
  const gain=2**(cam.look?.exposure??0),contrast=cam.look?.contrast??1;
  const bytes=rgba?new Uint8ClampedArray(n*width*4):new Uint8Array(n*(width*3+1));
  for(let y=0;y<n;y++) for(let x=0;x<width;x++) {
    const p=y*width+x,j=p*3;
    if(rgba) bytes[p*4+3]=255;
    const dx=(x-width/2)/n,dy=y/n-.5;
    const bg=cutout?0:1-.65*smooth(0,.82,Math.sqrt(dx*dx+dy*dy));
    for(let c=0;c<3;c++){
      const back=[17,19,23][c]*bg/255;
      const x=lit[j+c]*gain;
      let v=(cam.cinematic||cam.look)&&x>.36?.36+.64*(x-.36)/(x+.28):x;
      if(contrast!==1) v+=2.3*(contrast-1)*v*(1-v)*(v-.38);
      bytes[rgba?p*4+c:j+y+c+1]=Math.min(255,Math.round(255*(back*(1-mask[p])+v)));
    }
    if(cutout) {
      // Convert filmic RGB over black into straight-alpha PNG colors. Pure
      // additive sparks carry coverage too, while opaque dark cores stay dark.
      const k=4*p,a=Math.max(bytes[k],bytes[k+1],bytes[k+2],Math.round(255*mask[p]));
      const edge=Math.min(x,y,width-1-x,n-1-y)/Math.min(width,n);
      bytes[k+3]=Math.round(a*smooth(0,.074,edge));
      if(!bytes[k+3]) bytes[k]=bytes[k+1]=bytes[k+2]=0;
      else if(a<255) for(let c=0;c<3;c++) bytes[k+c]=Math.round(255*bytes[k+c]/a);
    }
  }
  return bytes;
}

// Suspend after the opaque and ground passes for the depth-clipped plume.
// Both paths draw the same foreground in the same order after integration.
function startRaster(frame,cam,height,width,core) {
  if(cam.cinematic) frame=frame.slice();
  filterLights(frame,cam,height);
  return raster(frame,cam,height,width,core);
}
export function referenceFrame(frame,cam,height,width,core,rgba=false) {
  const iter=startRaster(frame,cam,height,width,core);
  let step=iter.next();
  if(!step.done) {
    const {pixels,mask,depth}=step.value;
    integrate(cam,core,width,height,pixels,mask,depth);
    step=iter.next();
  }
  return composite(step.value,height,width,cam,core,rgba);
}
async function captureHDR(frame,cam,height,width,core,gpu) {
  const iter=startRaster(frame,cam,height,width,core);
  let step=iter.next();
  if(!step.done) {
    if(gpu) await gpu.integrate(cam,core,width,height,step.value);
    else integrate(cam,core,width,height,step.value.pixels,step.value.mask,step.value.depth);
    step=iter.next();
  }
  return step.value;
}
export async function captureFrame(frame,cam,height,width,core,gpu,rgba=false) {
  const pass=await captureHDR(frame,cam,height,width,core,gpu);
  return composite(pass,height,width,cam,core,rgba);
}
// Reduce scene-linear radiance and coverage before the display transform.
// This preserves dark occluders and avoids colored fringes on transparent sprites.
function resolve2x(pass,width,height) {
  const pixels=new Float32Array(3*width*height),mask=new Float32Array(width*height);
  for(let y=0;y<height;y++) for(let x=0;x<width;x++) {
    const a=4*y*width+2*x,b=a+2*width,j=y*width+x;
    mask[j]=(pass.mask[a]+pass.mask[a+1]+pass.mask[b]+pass.mask[b+1])*.25;
    for(let c=0;c<3;c++) {
      const u=a*3+c,v=b*3+c,p=pass.pixels;
      pixels[3*j+c]=(p[u]+p[u+3]+p[v]+p[v+3])*.25;
    }
  }
  return {pixels,mask};
}
// Average light and opacity inside the shutter window before bloom and tone
// mapping. Shared by offline movies and fixed-view spritesheet captures.
export async function expose(core,width,height,samples,draw,gpu,rgba=true,scale=1) {
  let sum,cam;
  for(let i=0;i<samples;i++) {
    const shot=draw((i+.5)/samples-.5);
    cam=shot.cam;
    const raw=await captureHDR(shot.frame,cam,height*scale,width*scale,core,gpu);
    const pass=scale===2?resolve2x(raw,width,height):raw;
    if(!sum) {sum=pass;continue;}
    for(const key of ['mask','pixels']) {
      const src=pass[key],dst=sum[key];
      for(let j=0;j<src.length;j++) dst[j]+=src[j];
    }
  }
  if(samples>1) for(const a of [sum.pixels,sum.mask]) {
    for(let j=0;j<a.length;j++) a[j]/=samples;
  }
  return composite(sum,height,width,cam,core,rgba);
}
