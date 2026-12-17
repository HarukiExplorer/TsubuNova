// Camera-independent PIC reconstruction. Each frame starts from the timed
// particle solver, so arbitrary seeks and backwards scrubs need no GPU history.
struct Settings {
  lower:vec4f,       // world min corner, cm per voxel
  dim:vec4f,         // N, parcel count, seconds, turbulence
  lamp:vec4f,        // hot centroid, power
  optics:vec4f,      // light gain, self shadow, detail scale, source seed
  sun:vec4f,         // shadow march vector, directional gain
  localLamp:vec4f,   // effect-space position and animated intensity
  rig:vec4f,         // ambient fill, inverse point range, warmth, softness (-1 without rig)
}
struct Parcel {
  center:vec4f,      // world xyz, kernel radius
  tint:vec4f,        // rgb, optical weight
  drift:vec4f,       // cm/s, thermal energy
}
struct Deposit {
  d:atomic<i32>, r:atomic<i32>, g:atomic<i32>, b:atomic<i32>,
  x:atomic<i32>, y:atomic<i32>, z:atomic<i32>, h:atomic<i32>
}
@group(0) @binding(0) var<uniform> p:Settings;
@group(0) @binding(1) var<storage,read> sources:array<Parcel>;
@group(0) @binding(2) var<storage,read_write> accum:array<Deposit>;
@group(0) @binding(3) var<storage,read_write> flow:array<vec4f>;
@group(0) @binding(4) var<storage,read_write> color:array<vec4f>;
@group(0) @binding(5) var<storage,read_write> last:array<f32>;
@group(0) @binding(6) var<storage,read_write> next:array<f32>;
@group(0) @binding(7) var<storage,read_write> cloud:array<vec4f>;
@group(0) @binding(8) var<storage,read_write> packed:array<u32>;

fn addr(v:vec3i) -> u32 {
  let n=i32(p.dim.x);
  let q=clamp(v,vec3i(0),vec3i(n-1));
  return u32(q.x+n*(q.y+n*q.z));
}
fn point(q:vec3i) -> vec3f {return p.lower.xyz+(vec3f(q)+.5)*p.lower.w;}
fn hash3(q:vec3i) -> f32 {
  var h=dot(vec3u(q),vec3u(0x3b59f89du,0x5c534313u,0x7b3b37efu));
  h=(h^(h>>16u))*0x7feb352du;
  h=(h^(h>>15u))*0x846ca68bu;
  return f32(h^(h>>16u))*(1./4294967296.);
}
fn noise(x:vec3f) -> f32 {
  let q=vec3i(floor(x));let f=fract(x);let a=f*f*(3.-2.*f);
  return mix(
    mix(mix(hash3(q),hash3(q+vec3i(1,0,0)),a.x),mix(hash3(q+vec3i(0,1,0)),hash3(q+vec3i(1,1,0)),a.x),a.y),
    mix(mix(hash3(q+vec3i(0,0,1)),hash3(q+vec3i(1,0,1)),a.x),mix(hash3(q+vec3i(0,1,1)),hash3(q+vec3i(1,1,1)),a.x),a.y),a.z);
}

// A workgroup shares a compact, isotropic parcel. Integer accumulation avoids
// order-dependent floating-point reductions and keeps thin wisps reproducible.
@compute @workgroup_size(4,4,4)
fn scatter(@builtin(workgroup_id) group:vec3u,@builtin(local_invocation_id) lane:vec3u) {
  let a=sources[group.x];
  let c=(a.center.xyz-p.lower.xyz)/p.lower.w-.5;
  let r=max(1.55,a.center.w/p.lower.w);
  let hi=min(vec3i(ceil(c+r)),vec3i(i32(p.dim.x)-1));
  let lo=max(vec3i(floor(c-r)),vec3i(0))+vec3i(lane);
  let gain=min(3.,a.tint.w*.89/r)*32768.;
  let v=clamp(a.drift.xyz*.012/p.lower.w,vec3f(-2.),vec3f(2.));
  for(var z=lo.z;z<=hi.z;z+=4) {
    for(var y=lo.y;y<=hi.y;y+=4) {
      for(var x=lo.x;x<=hi.x;x+=4) {
        let q=vec3i(x,y,z);
        let d=(vec3f(q)-c)/r;
        let m=max(0.,1.-dot(d,d));
        let w=gain*m*m*m;
        if(w<1.) {continue;}
        let j=addr(q);
        atomicAdd(&accum[j].d,i32(w));
        atomicAdd(&accum[j].r,i32(w*a.tint.r));
        atomicAdd(&accum[j].g,i32(w*a.tint.g));
        atomicAdd(&accum[j].b,i32(w*a.tint.b));
        atomicAdd(&accum[j].x,i32(w*v.x));
        atomicAdd(&accum[j].y,i32(w*v.y));
        atomicAdd(&accum[j].z,i32(w*v.z));
        atomicAdd(&accum[j].h,i32(w*a.drift.w));
      }
    }
  }
}
@compute @workgroup_size(4,4,4)
fn normalizeGrid(@builtin(global_invocation_id) id:vec3u) {
  let q=vec3i(id);let j=addr(q);
  let d=f32(atomicLoad(&accum[j].d));
  last[j]=0.;
  if(d==0.) {flow[j]=vec4f(0);color[j]=vec4f(0);return;}
  let v=vec3f(vec3i(atomicLoad(&accum[j].x),atomicLoad(&accum[j].y),atomicLoad(&accum[j].z)))/d;
  let heat=f32(atomicLoad(&accum[j].h))/d;
  let rgb=vec3f(vec3i(atomicLoad(&accum[j].r),atomicLoad(&accum[j].g),atomicLoad(&accum[j].b)))/d;
  let t=p.dim.z;
  let s=point(q)*p.optics.z;
  let curl=sin(s.yzx*1.31+t*vec3f(-2.3,1.7,2.1))+cos(s.zxy*1.81+t*vec3f(1.3,-2.7,-1.1));
  let lift=vec3f(0,0,.47*heat-.065);
  flow[j]=vec4f(v+(.26*p.dim.w*curl+lift)*(p.dim.x/64.),d/32768.);
  color[j]=vec4f(rgb,heat);
}
const X=vec3i(1,0,0);
const Y=vec3i(0,1,0);
const Z=vec3i(0,0,1);

@compute @workgroup_size(4,4,4)
fn pressure(@builtin(global_invocation_id) id:vec3u) {
  let q=vec3i(id);let j=addr(q);
  let a=addr(q-X);let b=addr(q+X);let c=addr(q-Y);let d=addr(q+Y);let e=addr(q-Z);let f=addr(q+Z);
  let div=.5*(flow[b].x-flow[a].x+flow[d].y-flow[c].y+flow[f].z-flow[e].z);
  next[j]=(last[a]+last[b]+last[c]+last[d]+last[e]+last[f]-div)/6.;
}
@compute @workgroup_size(4,4,4)
fn transport(@builtin(global_invocation_id) id:vec3u) {
  let q=vec3i(id);let j=addr(q);
  if(flow[j].w<.0001){cloud[j]=vec4f(0);return;}
  let grad=vec3f(last[addr(q+X)]-last[addr(q-X)],last[addr(q+Y)]-last[addr(q-Y)],last[addr(q+Z)]-last[addr(q-Z)]);
  let projected=flow[j].xyz-.5*grad;
  let src=vec3f(q)-projected;
  let lo=vec3i(floor(src));let f=fract(src);
  var d=0.;var ink=vec4f(0);
  for(var k=0;k<8;k++) {
    let o=vec3i(k&1,(k>>1)&1,(k>>2)&1);
    let m=select(1.-f,f,o==vec3i(1));let a=addr(lo+o);
    let w=m.x*m.y*m.z*flow[a].w;
    ink+=w*color[a];d+=w;
  }
  d=mix(flow[j].w,d,.78);
  ink=mix(flow[j].w*color[j],ink,.78)/max(.00001,d);
  let t=p.dim.z;
  let domain=(point(q)-projected*p.lower.w*.7)*p.optics.z+vec3f(p.optics.w,-t*.25,-1.32*t);
  let fold=noise(domain*.67+3.2);
  let a=noise(domain+fold*1.67);
  let b=noise(domain*2.18-a*1.23+2.77);
  let c=noise(domain*4.74+b*1.11);
  let detail=(.51*a+.31*b+.18*c-.5)*p.dim.w;
  let heat=clamp(ink.w*(.985+1.39*detail),0.,1.);
  let ember=smoothstep(.155,.78,heat);
  let fire=ember*ember;
  let hot=smoothstep(.61,1.,heat);
  let rgb=ink.rgb*vec3f(.26*ember+fire*2.67,fire*(.52+1.66*hot),fire*(.13+1.23*hot*hot));
  let soot=(vec3f(.063,.068,.079)+.065*ink.rgb)*(.81+.48*b)*(1.-.8*fire);
  let density=max(0.,d*(1.+3.48*detail));
  cloud[j]=vec4f(rgb+soot,density);
}

// Sample optical depth and color from the same eight cells as the Wasm solver.
fn shadowTap(q:vec3i,offset:vec3f,soft:f32) -> vec4f {
  let nearest=cloud[addr(q+vec3i(round(offset)))];
  if(soft<=0.){return nearest;}
  let lo=q+vec3i(floor(offset));let f=fract(offset);
  let lower=mix(mix(cloud[addr(lo)],cloud[addr(lo+X)],f.x),
                mix(cloud[addr(lo+Y)],cloud[addr(lo+Y+X)],f.x),f.y);
  let upper=mix(mix(cloud[addr(lo+Z)],cloud[addr(lo+Z+X)],f.x),
                mix(cloud[addr(lo+Z+Y)],cloud[addr(lo+Z+Y+X)],f.x),f.y);
  return mix(nearest,mix(lower,upper,f.z),soft);
}
@compute @workgroup_size(4,4,4)
fn lighting(@builtin(global_invocation_id) id:vec3u) {
  let q=vec3i(id);let j=addr(q);let a=cloud[j];
  if(a.a<.00005){packed[j]=0u;return;}
  let ray=p.lamp.xyz-point(q);let dist=length(ray)+.001;
  let dir=ray/dist;
  let stride=min(2.7,dist/(6.*p.lower.w));
  let soft=max(0.,p.rig.w);
  let sunStep=select(vec3f(.43,-.46,.78)*1.68,p.sun.xyz,p.rig.w>=0.);
  var sun=0.;var tau=0.;var halo=vec3f(0);
  for(var step=1;step<=6;step++) {
    let x=f32(step);
    sun+=shadowTap(q,sunStep*x,soft).a*1.68;
    let g=shadowTap(q,dir*x*stride,soft);
    tau+=g.a*stride;
    halo+=g.rgb*(g.a/(1.+g.a))*exp(-tau*.55*p.optics.y);
  }
  let e=1./(1.+pow(dist*p.optics.z*.48,2.));
  let key=p.lamp.w*p.optics.x*e*exp(-tau*.53*p.optics.y);
  let transmission=exp(-sun*.78*p.optics.y);
  let bounce=soft*.25*p.sun.w*(1.-transmission)*sqrt(transmission);
  let diffuse=.29*p.rig.x+.93*p.sun.w*transmission+bounce;
  let selfLit=smoothstep(.05,.72,a.r);
  var lit=a.rgb*mix(diffuse,1.,selfLit)+
          (vec3f(1.,.39,.134)*key+.32*halo*p.optics.x)*(1.-selfLit);
  if(p.localLamp.w>0.) {
    let rayToLamp=p.localLamp.xyz-point(q);
    let gain=clamp(1.-dot(rayToLamp,rayToLamp)*p.rig.y*p.rig.y,0.,1.);
    if(gain>0.) {
      let d=length(rayToLamp)+.001;
      let ds=min(3.,d/(6.*p.lower.w));
      let march=rayToLamp*(ds/d);
      var optical=0.;
      for(var i=1;i<=6;i++) {
        optical+=shadowTap(q,march*f32(i),soft).a*ds;
      }
      lit+=vec3f(.98,.72,.48)*(p.localLamp.w*gain*gain*exp(-optical*.53*p.optics.y)*(1.-selfLit));
    }
  }
  let cool=max(0.,-p.rig.z)*(1.-selfLit);
  let warm=max(0.,p.rig.z)*(1.-selfLit);
  lit*=vec3f(1.)+vec3f(-.69,-.18,1.52)*cool+vec3f(.62,-.31,-.75)*warm;
  let opacity=1.-exp(-min(a.a,7.));
  // Square root packing preserves low-opacity wisps. RGB decodes up to 4.
  packed[j]=pack4x8unorm(sqrt(vec4f(lit*.25,opacity)));
}
