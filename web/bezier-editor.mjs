import {tr} from './i18n.mjs';

const limit=v=>Math.min(100,Math.max(0,Math.round(v)));

export function bezierEditor(root,update,record) {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=248;
  canvas.setAttribute('aria-label',tr('curve.bezier'));
  const ctx=canvas.getContext('2d'),fields=document.createElement('div');
  const inputs=['X1','Y1','X2','Y2'].map((axis,i)=>{
    const label=document.createElement('label');
    const input=document.createElement('input');
    input.type='number';input.min=0;input.max=100;input.step=1;
    input.onchange=()=>{
      if(!Number.isFinite(input.valueAsNumber)) {input.value=points[i];return;}
      const next=[...points];next[i]=limit(input.valueAsNumber);
      update(next,true);
    };
    label.textContent=axis+' %';label.append(input);fields.append(label);
    return input;
  });
  root.append(canvas,fields);
  let points,drag;
  const px=n=>24+n*2,py=n=>224-n*2;
  function paint(values) {
    root.hidden=!values;
    if(!values) return;
    points=values;
    inputs.forEach((input,i)=>{input.value=values[i];});
    const [x1,y1,x2,y2]=points;
    ctx.clearRect(0,0,248,248);
    ctx.strokeStyle='#353944';ctx.lineWidth=2;ctx.beginPath();
    for(let i=0;i<=100;i+=25) {
      ctx.moveTo(px(i),py(0));ctx.lineTo(px(i),py(100));
      ctx.moveTo(px(0),py(i));ctx.lineTo(px(100),py(i));
    }
    ctx.stroke();
    ctx.strokeStyle='#ffb077';ctx.lineWidth=5;ctx.beginPath();
    ctx.moveTo(px(0),py(0));
    ctx.bezierCurveTo(px(x1),py(y1),px(x2),py(y2),px(100),py(100));
    ctx.stroke();
    for(const [x,y,t,tint] of [[x1,y1,0,'#ff9d71'],[x2,y2,100,'#8ed8fe']]) {
      ctx.strokeStyle=tint;ctx.fillStyle=tint;ctx.lineWidth=3;
      ctx.beginPath();ctx.moveTo(px(t),py(t));ctx.lineTo(px(x),py(y));ctx.stroke();
      ctx.beginPath();ctx.arc(px(x),py(y),11,0,2*Math.PI);ctx.fill();
    }
  }
  const coord=e=>{
    const r=canvas.getBoundingClientRect();
    return [limit(((e.clientX-r.left)/r.width*248-24)/2),limit((224-(e.clientY-r.top)/r.height*248)/2)];
  };
  canvas.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0||drag) return;
    const [x,y]=coord(e);
    const distance=i=>Math.hypot(points[i]-x,points[i+1]-y);
    drag={id:e.pointerId,index:distance(0)<=distance(2)?0:2,original:points};
    canvas.setPointerCapture(drag.id);
  };
  canvas.onpointermove=e=>{
    if(drag?.id!==e.pointerId) return;
    const next=[...points];next.splice(drag.index,2,...coord(e));
    update(next,false);
  };
  canvas.onpointercancel=e=>{
    if(drag?.id===e.pointerId) {update(drag.original,false);drag=null;}
  };
  canvas.onlostpointercapture=e=>{
    if(drag?.id===e.pointerId) {drag=null;record();}
  };
  return paint;
}
