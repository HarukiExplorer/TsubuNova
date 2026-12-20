import {unit,projectPoint,routeFor,worldControls} from './manipulation.mjs';
import {layerSpace,plus,times} from './pose.mjs';
import {pathPoint} from './timing.mjs';

const colors=['#ff7977','#61ecb1','#75bcff'];
const gold='#ffb468',white='#fff3ce',guide='#b1c3da8a';
const labels=['A','1','2','B'];
const tau=Math.PI*2;
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);

// Draw outside the render surface. These guides never enter a capture.
export function drawGizmo(canvas,{cam,w,h,layer,center,mode,point,range,targets},place) {
  const ratio=Math.min(devicePixelRatio||1,2);
  const width=Math.round(w*ratio),height=Math.round(h*ratio);
  if(canvas.width!==width||canvas.height!==height) {canvas.width=width;canvas.height=height;}
  const ctx=canvas.getContext('2d');
  ctx.setTransform(ratio,0,0,ratio,0,0);ctx.clearRect(0,0,w,h);
  const screen=p=>projectPoint(cam,w,h,p);
  const space=layerSpace(layer);
  const origin=screen(center);
  const radius=Math.max(45,Math.min(84,Math.min(w,h)*.17));
  function line(points,color,weight=1,dash=[]) {
    ctx.beginPath();ctx.strokeStyle=color;ctx.lineWidth=weight;ctx.setLineDash(dash);
    let open=false;
    for(const p of points) {
      if(!p) {open=false;continue;}
      if(open) ctx.lineTo(p[0],p[1]);else ctx.moveTo(p[0],p[1]);
      open=true;
    }
    ctx.stroke();ctx.setLineDash([]);
  }
  function ring(at,color,weight,dashed) {
    line(Array.from({length:81},(_,i)=>screen(at(i*tau/80))),color,weight,dashed);
  }
  // Show the authored emitter radius and signed height, not a simulation bound.
  if(range&&layer.motion!=='beam') {
    const radius=layer.radius||layer.size;
    const height=layer.height;
    const circle=z=>ring(t=>space.world([radius*Math.cos(t),radius*Math.sin(t),z]),guide,1,[4,4]);
    circle(0);
    if(Math.abs(height)>1e-5) {
      circle(height);
      for(const side of [1,-1]) line([screen(space.world([side*radius,0,0])),screen(space.world([side*radius,0,height]))],guide,1,[4,4]);
    }
  }
  for(const target of targets) {
    const p=screen(target);
    if(!p) continue;
    ctx.strokeStyle=white;ctx.lineWidth=1;ctx.beginPath();ctx.arc(p[0],p[1],4,0,tau);ctx.stroke();
  }
  const spots=[];
  function knob(id,p,text,color,meta={}) {
    if(!p||p[0]<8||p[1]<8||p[0]>w-8||p[1]>h-8) return;
    spots.push(p);place(id,p,text,color,meta);
  }
  if(mode==='path') {
    const controls=worldControls(layer).map(screen);
    const t=routeFor(layer);
    const pts=Array.from({length:65},(_,i)=>screen(space.world(pathPoint(t,i/64))));
    line(pts,'#080b14b0',4);line(pts,gold,1.7);
    line(controls.slice(0,2),white,1,[4,4]);line(controls.slice(2),white,1,[4,4]);
    for(const k of [point,0,3,1,2]) {
      const p=controls[k];
      if(!p||spots.some(a=>distance(a,p)<20)) continue;
      knob('point'+k,p,labels[k],k===point?gold:white,{point:k});
    }
  }
  if(!origin) return false;
  if(mode!=='path') knob('center',origin,mode==='scale'?'×':'',white);
  if(mode==='scale') {
    const tip=[origin[0]+radius*.72,origin[1]-radius*.72];
    line([origin,tip],gold,2);
    knob('size',tip,'↗',gold);
  } else for(let k=0;k<3;k++) {
    const color=colors[k],axis=unit(k);
    const d=origin[2]*radius;
    const candidate=(v,i)=>({p:screen(v),i});
    let choices;
    if(mode==='rotate') {
      const a=times(unit((k+1)%3),d),b=times(unit((k+2)%3),d);
      const at=u=>plus(center,plus(times(a,Math.cos(u)),times(b,Math.sin(u))));
      ring(at,color,1.5);
      choices=Array.from({length:12},(_,i)=>candidate(at((i*5+k)*tau/12),i));
    } else {
      choices=[1,-1].map(s=>candidate(plus(center,times(axis,s*d)),s));
    }
    const valid=choices.filter(({p})=>p&&distance(p,origin)>21&&p[0]>12&&p[1]>12&&p[0]<w-12&&p[1]<h-12);
    const best=valid.find(({p})=>spots.every(q=>distance(p,q)>26));
    if(!best) continue;
    if(mode!=='rotate') {
      line([origin,best.p],'#0b0c14ae',4);
      line([origin,best.p],color,2);
    }
    knob('axis'+k,best.p,'XYZ'[k],color,{axis:k});
  }
  return origin[0]>=0&&origin[0]<=w&&origin[1]>=0&&origin[1]<=h;
}
