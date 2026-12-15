// Offscreen version of march.mjs, using linear depth from the reference
// geometry pass. Premultiplied HDR output is composited before tone mapping.
struct Params {
  x:vec4f, y:vec4f, eye:vec4f, lower:vec4f, size:vec4f, pattern:vec4f
}
@group(0) @binding(0) var<uniform> p:Params;
@group(0) @binding(1) var plume:texture_3d<f32>;
@group(0) @binding(2) var detail:texture_3d<f32>;
@group(0) @binding(3) var clampSample:sampler;
@group(0) @binding(4) var repeatSample:sampler;
@group(0) @binding(5) var<storage,read> depth:array<f32>;
@group(0) @binding(6) var<storage,read_write> output:array<vec4f>;
fn noise(q:vec3f)->f32 {return textureSampleLevel(detail,repeatSample,(q+.5)/32.,0).r-.5;}
@compute @workgroup_size(8,8)
fn march(@builtin(global_invocation_id) id:vec3u) {
  if(id.x>=u32(p.size.x)||id.y>=u32(p.size.y)){return;}
  let k=id.x+id.y*u32(p.size.x);
  output[k]=vec4f(0.);
  let xy=(vec2f(id.xy)+.5-.5*p.size.xy)/p.size.y;
  let side=p.x.xyz*xy.x-p.y.xyz*xy.y;
  let ray=side*p.eye.w-p.eye.xyz;
  let origin=(vec3f(0,0,p.y.w)+side*p.x.w-p.lower.xyz)/p.lower.w;
  let safe=select(ray,vec3f(1.e-7),abs(ray)<vec3f(1.e-7));
  let lo=(.5-origin)/safe;
  let hi=(p.size.z-.501-origin)/safe;
  let a=min(lo,hi);let b=max(lo,hi);
  var t=max(a.x,max(a.y,a.z));
  if(p.eye.w>0.) {t=max(t,-.938*p.x.w/(p.eye.w*p.lower.w));}
  let end=min(-depth[k]/p.lower.w,min(b.x,min(b.y,b.z)));
  if(t>=end){return;}
  let ds=.76/length(ray);
  t+=.5*ds;
  var q=origin+ray*t;
  var v=vec4f(0.);
  for(var i=0;i<300;i++) {
    if(t>=end||v.a>.996) {break;}
    var s=textureSampleLevel(plume,clampSample,q/p.size.z,0.);
    if(s.a>.0078) {
      let pos=(p.lower.xyz+q*p.lower.w)*p.pattern.x;
      let f=pos*3.7+vec3f(p.pattern.y,-.73*p.pattern.z,-2.25*p.pattern.z);
      let m=noise(f);
      let n=noise(f.yzx*2.39+m*1.27);
      let c=noise(f.zxy*5.73+n*.83);
      let r=(1.26*m+1.12*n+.64*c)*p.pattern.w;
      let warp=vec3f(m+n,n-c,c+m)*p.pattern.w*.19/(p.pattern.x*p.lower.w);
      s=textureSampleLevel(plume,clampSample,(q+warp)/p.size.z,0.);
      let d=clamp(.85+1.38*r,0.,2.3);
      let alpha=clamp(.76*s.a*s.a*d,0.,1.)*(1.-v.a);
      let heat=smoothstep(.24,.66,s.r);
      let l=clamp(1.+r*(.82+heat*.45),.1,2.35);
      let g=1.+heat*.54*r;
      let rgb=4.*s.rgb*s.rgb*l*vec3f(1.,g,g);
      v+=vec4f(rgb,1.)*alpha;
    }
    q+=ds*ray;t+=ds;
  }
  output[k]=v;
}
