// WebGL2 composites the WebGPU / portable 3D light field into the HDR scene.
// The opaque depth attachment is sampled only after it has been detached.
const march=`#version 300 es
precision highp float;
precision highp sampler3D;
in vec2 uv;
out vec4 result;
uniform sampler3D plume,detail;
uniform highp sampler2D stone;
uniform vec3 eye,right,up,lower;
uniform vec4 domain,pattern;
uniform float span,focus,perspective,aspect;
float turb(vec3 q) {return texture(detail,(q+.5)/32.).r-.5;}
void main() {
  vec2 xy=(uv-.5)*vec2(aspect,1.);
  vec3 side=right*xy.x+up*xy.y;
  vec3 ray=side*perspective-eye;
  vec3 origin=(vec3(0,0,focus)+side*span-lower)/domain.x;
  vec3 safe=mix(ray,vec3(.0000001),lessThan(abs(ray),vec3(.0000001)));
  vec3 lo=(.5-origin)/safe,hi=(domain.y-.501-origin)/safe;
  vec3 a=min(lo,hi),b=max(lo,hi);
  float start=max(a.x,max(a.y,a.z)),end=min(b.x,min(b.y,b.z));
  if(perspective>0.) start=max(start,-.938*span/(perspective*domain.x));
  float depth=texture(stone,uv).r;
  if(depth<1.) {
    float z=depth*2.-1.;
    float along=perspective>0.?span*(.12/max(.000001,.94-z)-1.)/perspective:z*10000.;
    end=min(end,along/domain.x);
  }
  if(start>=end) discard;
  float ds=.76/length(ray);
  vec3 q=origin+ray*(start+.5*ds);
  vec4 lit=vec4(0);
  for(int i=0;i<300;++i) {
    if(start+(.5+float(i))*ds>=end||lit.a>.996) break;
    vec4 s=texture(plume,q/domain.y);
    if(s.a>.0078) {
      vec3 pos=(lower+q*domain.x)*pattern.x;
      vec3 f=pos*3.7+vec3(pattern.y,-.73*pattern.z,-2.25*pattern.z);
      float m=turb(f);
      float b=turb(f.yzx*2.39+m*1.27);
      float c=turb(f.zxy*5.73+b*.83);
      float r=(1.26*m+1.12*b+.64*c)*pattern.w;
      vec3 warp=vec3(m+b,b-c,c+m)*pattern.w*.19/(pattern.x*domain.x);
      s=texture(plume,(q+warp)/domain.y);
      float d=clamp(.85+1.38*r,.0,2.3);
      float alpha=clamp(.76*s.a*s.a*d,0.,1.)*(1.-lit.a);
      float heat=smoothstep(.24,.66,s.r);
      float l=clamp(1.+r*(.82+heat*.45),.1,2.35);
      vec3 v=4.*s.rgb*s.rgb*l;
      v.gb*=1.+heat*.54*r;
      lit+=vec4(v,1.)*alpha;
    }
    q+=ds*ray;
  }
  result=lit;
}`;

export function volumePass(gl,screen,program,core) {
  const shader=program(gl,screen,march);
  const loc=k=>gl.getUniformLocation(shader.program,k);
  const lower=loc('lower'),domain=loc('domain'),pattern=loc('pattern');
  const plume=gl.createTexture(),detail=gl.createTexture();
  gl.useProgram(shader.program);
  gl.uniform1i(loc('plume'),1);gl.uniform1i(loc('detail'),2);gl.uniform1i(loc('stone'),3);
  for(const [unit,tex] of [[1,plume],[2,detail]]) {
    gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_3D,tex);
    gl.texParameteri(gl.TEXTURE_3D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_3D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    for(const wrap of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T,gl.TEXTURE_WRAP_R])
      gl.texParameteri(gl.TEXTURE_3D,wrap,unit===1?gl.CLAMP_TO_EDGE:gl.REPEAT);
  }
  const api=core.native;
  gl.texImage3D(gl.TEXTURE_3D,0,gl.R8,32,32,32,0,gl.RED,gl.UNSIGNED_BYTE,
    new Uint8Array(api.memory.buffer,api.volumeNoise(),32**3));
  gl.activeTexture(gl.TEXTURE0);
  let previous;
  return (cam,aspect,depth)=>{
    shader(cam,aspect,false);
    const f=cam.field,u=f.uniforms;
    gl.activeTexture(gl.TEXTURE1);
    if(previous!==f) {
      if(previous?.n===f.n) gl.texSubImage3D(gl.TEXTURE_3D,0,0,0,0,f.n,f.n,f.n,gl.RGBA,gl.UNSIGNED_BYTE,f.bytes);
      else gl.texImage3D(gl.TEXTURE_3D,0,gl.RGBA8,f.n,f.n,f.n,0,gl.RGBA,gl.UNSIGNED_BYTE,f.bytes);
      previous=f;
    }
    gl.activeTexture(gl.TEXTURE3);gl.bindTexture(gl.TEXTURE_2D,depth);
    gl.uniform3fv(lower,f.lower);gl.uniform4f(domain,f.cell,f.n,0,0);
    gl.uniform4f(pattern,u[14],u[15],u[6],u[7]);
    gl.drawArrays(gl.TRIANGLES,0,3);
    gl.bindTexture(gl.TEXTURE_2D,null);gl.activeTexture(gl.TEXTURE0);
  };
}
