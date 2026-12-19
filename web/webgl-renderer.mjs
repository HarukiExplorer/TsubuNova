import {instancePass} from './instances.mjs';
import {browserShader} from './shader.mjs';
import {optics} from './optics.mjs';
import {volumePass} from './march.mjs';
import {maxQuads} from './project.mjs';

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
uniform highp sampler2D solidDepth;
uniform float contactFade,span,perspective;
float along(float depth) {
  float z=2.*depth-1.;
  return perspective>0.?span*(.12/max(.000001,.94-z)-1.)/perspective:z*10000.;
}
out vec4 result;
${optics}
void main(){
  float visibility=1.;
  if(contactFade>0.) {
    float solid=texelFetch(solidDepth,ivec2(gl_FragCoord.xy),0).r;
    if(solid<1.) {
      float gap=along(solid)-along(gl_FragCoord.z);
      if(gap<=0.) discard;
      if(props.y<8.||props.y>=61.) visibility=smoothstep(0.,contactFade,gap);
    }
  }
  if(props.y>=8.) {
    result=visibility*fxSurface(tex.x,tex.y,props.y,props.x,color.r,color.g,color.b,abs(dot(eye,vec3(-.2471,-.1224,.9612))));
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
  result=vec4(color*energy*props.x*visibility,0.);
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
uniform float highlightColor;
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
  vec3 original=c;
  if(cinematic||grade.z!=1.||highlightColor>0.) c=min(c,vec3(.36))+.64*excess/(.64+excess);
  if(highlightColor>0.) {
    float top=max(original.r,max(original.g,original.b));
    float scale=top>.36?(.36+.64*(top-.36)/(top+.28))/top:1.;
    c=mix(c,original*scale,highlightColor);
  }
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
  const uniforms = Object.fromEntries(['up','eye','right','focus','span','aspect','perspective','grid','cinematic','lens','grade','highlightColor','solidDepth','contactFade'].map(key=>[key,loc(key)]));
  const use=(cam,aspect,grid)=>{
    gl.useProgram(p);
    for(const k of ['up','right','eye']) gl.uniform3fv(uniforms[k],cam[k]);
    for(const k of ['focus','span','perspective']) gl.uniform1f(uniforms[k],cam[k]);
    gl.uniform1f(uniforms.aspect,aspect);
    if(uniforms.contactFade) {
      gl.uniform1i(uniforms.solidDepth,3);
      gl.uniform1f(uniforms.contactFade,0);
    }
    if(uniforms.grid) {
      gl.uniform1i(uniforms.grid,grid?1:0);
      gl.uniform1i(uniforms.cinematic,cam.cinematic?1:0);
      gl.uniform3fv(uniforms.lens,cam.lens);
      gl.uniform1f(uniforms.highlightColor,cam.look?.highlightColor??0);
      gl.uniform3f(uniforms.grade,2**(cam.look?.exposure??0),cam.look?.bloom??1,cam.look?.contrast??1);
    }
  };
  use.fade=value=>gl.uniform1f(uniforms.contactFade,value);
  use.program=p;
  use.release=()=>gl.deleteProgram(p);
  return use;
}

export function hardware(canvas,gl,core) {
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
    // Detach the opaque depth texture only while sampling it. Other surfaces
    // still obey the depth test in the fragment shader, including after smoke.
    function transparent(begin,end) {
      const fade=cam.look?.contactFade;
      if(!rocks||!fade||end<=begin) {batch(begin,end);return;}
      gl.disable(gl.DEPTH_TEST);
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,null,0);
      gl.activeTexture(gl.TEXTURE3);gl.bindTexture(gl.TEXTURE_2D,depth);
      particles.fade(fade);batch(begin,end);particles.fade(0);
      gl.bindTexture(gl.TEXTURE_2D,null);gl.activeTexture(gl.TEXTURE0);
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,depth,0);
      gl.enable(gl.DEPTH_TEST);
    }
    if(cam.batches) instanced(cam.batches,cam,w,h,particles);
    else if(cam.field) {
      transparent(rocks,cam.underQuads);
      gl.disable(gl.DEPTH_TEST);
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,null,0);
      march(cam,w/h,depth);
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,depth,0);
      if(rocks) gl.enable(gl.DEPTH_TEST);
      particles(cam,w/h,grid);transparent(cam.underQuads,data.length/40);
    } else transparent(rocks,data.length/40);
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
