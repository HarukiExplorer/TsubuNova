// TsubuNova keeps the simulation in C++. WebGL expands a compact sprite
// or ribbon record into two triangles, including the subpixel light filter.
// The two layouts match InstanceMode and emit in core/preview.cpp.
const instances=`#version 300 es
precision highp float;
layout(location=0) in vec3 head;
layout(location=1) in vec2 rangeUV;
layout(location=2) in vec3 edge;
layout(location=3) in vec2 info;
layout(location=4) in vec3 tail;
layout(location=5) in vec2 rg;
layout(location=6) in vec3 tip;
layout(location=7) in vec2 blue;
uniform vec3 right, up, eye;
uniform float span, focus, aspect, perspective, footprint;
uniform bool ribbon;
out vec2 tex;
out vec3 color;
flat out vec2 props;
float spread(vec3 d) {
  return sqrt(1.+footprint/max(1.e-9,.25*dot(d,d)));
}
void main() {
  bool last=gl_VertexID>=2;
  bool positive=gl_VertexID==1||gl_VertexID==2;
  float x=positive?1.:-1.;
  vec3 p;
  props=info;
  if(ribbon) {
    vec3 a=last?tail:head, b=last?tip:edge;
    p=positive?b:a;
    tex=vec2(x,last?rangeUV.y:rangeUV.x);
    color=vec3(rg,blue.x);
    if(footprint>0.&&info.y<8.) {
      float k=spread(edge-head), m=spread(tip-tail);
      p+=(b-a)*(x*.5*((last?m:k)-1.));
      props.x*=2./(k+m);
    }
  } else {
    tex=vec2(x,last?1.:-1.);
    color=edge;
    float r=rangeUV.x;
    float k2=1.+footprint/max(1.e-9,r*r);
    p=head+(right*x+up*tex.y)*(r*sqrt(k2));
    props.x/=k2;
  }
  p.z-=focus;
  float w=1.-dot(p,eye)*perspective/span;
  float depth=perspective>0. ? .94*w-.12 : -dot(p,eye)*.0001;
  gl_Position=vec4(2.*vec2(dot(p,right)/aspect,dot(p,up))/span,depth,w);
}`;

export function instancePass(gl,program,fragment,vertices,indices) {
  const shader=program(gl,instances,fragment);
  const ribbon=gl.getUniformLocation(shader.program,'ribbon');
  const footprint=gl.getUniformLocation(shader.program,'footprint');
  const modes=[0,1,2].map(mode=>{
    const vao=gl.createVertexArray();
    if(!vao) throw Error('WebGL vertex array unavailable');
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,indices);
    const slots=mode===2?8:4;
    for(let i=0;i<slots;i++) {
      gl.enableVertexAttribArray(i);
      if(mode) gl.vertexAttribDivisor(i,1);
    }
    return vao;
  });
  gl.bindVertexArray(null);
  return (batch,cam,w,h,regular)=>{
    gl.bindBuffer(gl.ARRAY_BUFFER,vertices);
    let first=0;
    for(let j=0;j<batch.length;j+=2) {
      const mode=batch[j],end=batch[j+1],stride=mode===2?80:40;
      gl.bindVertexArray(modes[mode]);
      for(let i=0;i<(mode===2?8:4);i++) {
        const offset=first*40+Math.floor(i/2)*20+(i%2)*12;
        gl.vertexAttribPointer(i,i%2?2:3,gl.FLOAT,false,stride,offset);
      }
      if(mode) {
        shader(cam,w/h,false);
        gl.uniform1i(ribbon,mode===2?1:0);
        gl.uniform1f(footprint,cam.cinematic?2.56*(cam.span/h)**2:0);
        gl.drawElementsInstanced(gl.TRIANGLES,6,gl.UNSIGNED_INT,0,(end-first)/mode);
      } else {
        regular(cam,w/h,false);
        gl.drawElements(gl.TRIANGLES,(end-first)/4*6,gl.UNSIGNED_INT,0);
      }
      first=end;
    }
    gl.bindVertexArray(null);
  };
}
