import {tr} from './i18n.mjs';
import {volumetric,integrate} from './volume.mjs';
import {filterLights} from './light-filter.mjs';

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
  const fade=cam.look?.contactFade??0;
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
      let visibility=1;
      if(depth) {
        const z=k*(a.z*wa+b.z*wb+c.z*wc);
        if(z<=depth[j/3]) continue;
        if((kind>=60&&kind<61)||rock) depth[j/3]=z;
        else if(kind<8&&fade>0) visibility=smooth(0,fade,z-depth[j/3]);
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
        const e=data[i+8]*light(u,v,kind)*visibility;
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
          const visibility=fade>0&&depth?smooth(0,fade,a.z/a.k-depth[j/3]):1;
          const pass=1-core.memory[off+3]*visibility;
          mask[j/3]=1-pass*(1-mask[j/3]);
          for(let k=0;k<3;k++) pixels[j+k]=Math.min(peak,pass*pixels[j+k]+core.memory[off+k]*visibility);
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
  const preserve=cam.look?.highlightColor??0;
  const bytes=rgba?new Uint8ClampedArray(n*width*4):new Uint8Array(n*(width*3+1));
  for(let y=0;y<n;y++) for(let x=0;x<width;x++) {
    const p=y*width+x,j=p*3;
    if(rgba) bytes[p*4+3]=255;
    const dx=(x-width/2)/n,dy=y/n-.5;
    const bg=cutout?0:1-.65*smooth(0,.82,Math.sqrt(dx*dx+dy*dy));
    // Apply the shoulder to the maximum channel so bright effects can keep
    // their hue. Zero preserves the original independent channel curve.
    const top=preserve?gain*Math.max(lit[j],lit[j+1],lit[j+2]):0;
    const scale=top>.36?(.36+.64*(top-.36)/(top+.28))/top:1;
    for(let c=0;c<3;c++){
      const back=[17,19,23][c]*bg/255;
      const x=lit[j+c]*gain;
      let v=(cam.cinematic||cam.look)&&x>.36?.36+.64*(x-.36)/(x+.28):x;
      if(preserve) v+=(x*scale-v)*preserve;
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
