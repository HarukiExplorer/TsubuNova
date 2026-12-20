import {aimPoint,projectPoint} from './playtest.mjs';

// Draw the training guides separately from the VFX. A target on the
// ground or on the aiming plane stays in world space as the camera turns.
export function rangeGuides(canvas,cam,layout,aim,frame,branch) {
  const context=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
  context.clearRect(0,0,w,h);
  if(!layout||frame.impact>=.99) return;
  const point=xyz=>projectPoint(cam,xyz);
  context.save();
  context.globalAlpha=(1-frame.impact)*(frame.signal==='idle'?.92:.72);
  const unit=Math.max(.8,w/790);
  context.lineWidth=unit;
  function stroke(points,ink,dash=[]) {
    context.beginPath();
    for(const p of points) if(p) context.lineTo(p[0],p[1]);
    context.strokeStyle=ink;context.setLineDash(dash);context.stroke();
  }
  const [x,y,z]=aim;
  const at=point(aim);
  if(!at) {context.restore();return;}
  const [u,v]=at;
  const tint=branch==='guard'?'#a295ff':branch==='ground'?'#ffb764':'#73dfed';
  const path=Array.from({length:49},(_,i)=>{
    const t=i/48;
    return point([t*x,t*y,t*z+4*t*(1-t)*layout.lift*frame.radius]);
  });
  stroke(path,'#b3d6ff52',[3*unit,6*unit]);
  if(branch==='ground') {
    for(const r of [21,34]) stroke(Array.from({length:49},(_,i)=>{
      const a=Math.PI*i/24;
      return point([x+r*Math.cos(a),y+r*Math.sin(a),z]);
    }),tint+'ae');
  } else {
    const edges=branch==='guard'?6:64;
    for(const r of [24,28]) {
      const ring=Array.from({length:edges+1},(_,i)=>{
        const a=Math.PI*(2*i/edges-.5);
        return [u+Math.cos(a)*r*unit,v+Math.sin(a)*r*unit];
      });
      stroke(ring,tint+(r===28?'50':'af'));
    }
  }
  for(const [a,b] of [[1,0],[0,1],[-1,0],[0,-1]]) {
    stroke([[u+20*a*unit,v+20*b*unit],[u+32*a*unit,v+32*b*unit]],tint);
  }
  context.beginPath();
  context.arc(u,v,2.4*unit,0,Math.PI*2);
  context.fillStyle=tint;context.fill();
  context.restore();
}

export function bindRange({$,dialog,begin,finish,interrupt,choose,changeView,move,scene,signal}) {
  const stage=$('try-guides'),hold=$('try-hold');
  let drag,space=false;
  const action=(event,fn)=>{event.preventDefault();fn();};
  function aim(e) {
    const {cam,layout,branch}=scene();
    if(!cam||!layout) return;
    const rect=stage.getBoundingClientRect();
    const x=(e.clientX-rect.left)*stage.width/rect.width;
    const y=(e.clientY-rect.top)*stage.height/rect.height;
    move(aimPoint(cam,layout,x,y,branch));
  }
  const valid=e=>!e.ctrlKey&&!e.metaKey&&!e.isComposing;
  // A fast orbit can be interpreted as a fling. Keep Chrome from
  // consuming the next tap to stop momentum on this non-scrolling canvas.
  stage.addEventListener('touchstart',e=>e.preventDefault(),{passive:false,signal});
  for(const node of [stage,hold]) {
    node.oncontextmenu=e=>e.preventDefault();
    node.onpointerdown=e=>{
      if(drag||space||!e.isPrimary||![0,2].includes(e.button)) return;
      const orbit=node===stage&&(e.button===2||e.altKey||$('try-orbit').getAttribute('aria-pressed')==='true');
      if(!orbit&&e.button!==0) return;
      e.preventDefault();
      node.focus({preventScroll:true});
      node.setPointerCapture(e.pointerId);
      drag={id:e.pointerId,x:e.clientX,y:e.clientY,orbit};
      if(!orbit) {
        begin(false);
        if(node===stage) aim(e);
      }
    };
    node.onpointermove=e=>{
      if(!drag) {
        if(space&&node===stage) aim(e);
        return;
      }
      if(e.pointerId!==drag.id) return;
      if(drag.orbit) {
        changeView((e.clientX-drag.x)*.012,(drag.y-e.clientY)*.012);
        drag.x=e.clientX;drag.y=e.clientY;
      } else if(node===stage) aim(e);
    };
    node.onpointerup=e=>{
      if(e.pointerId!==drag?.id) return;
      const shoot=!drag.orbit;
      drag=null;
      if(shoot) finish();
    };
    node.onpointercancel=node.onlostpointercapture=e=>{
      if(e.pointerId!==drag?.id) return;
      if(!drag.orbit) interrupt();
      drag=null;
    };
  }
  hold.onclick=e=>{if(e.detail===0&&!space) begin(true);};
  stage.onwheel=e=>action(e,()=>changeView(0,0,Math.exp(-e.deltaY*.001)));
  $('try-orbit').onclick=e=>{
    const on=e.currentTarget.getAttribute('aria-pressed')!=='true';
    e.currentTarget.setAttribute('aria-pressed',on);
    stage.classList.toggle('turning',on);
  };
  $('try-left').onclick=()=>changeView(-Math.PI/4,0);
  $('try-right').onclick=()=>changeView(Math.PI/4,0);
  dialog.addEventListener('keydown',e=>{
    if(!valid(e)||e.altKey) return;
    if(e.key==='Escape'&&scene().busy) {
      action(e,()=>{space=false;drag=null;interrupt();});return;
    }
    if(e.target.matches('input,select,textarea,[contenteditable]')) return;
    if(e.code==='Space'&&(e.target===hold||!e.target.matches('button'))) {
      e.preventDefault();
      if(!drag&&!space&&!e.repeat) {space=true;begin(false);}
    } else if(['1','2','3'].includes(e.key)) action(e,()=>choose(Number(e.key)-1));
    else if(e.target===stage&&e.key.startsWith('Arrow')) {
      action(e,()=>changeView(e.key==='ArrowLeft'?-.16:e.key==='ArrowRight'?.16:0,
        e.key==='ArrowDown'?-.1:e.key==='ArrowUp'?.1:0));
    }
  },{signal});
  window.addEventListener('keyup',e=>{
    if(e.code==='Space'&&space) {e.preventDefault();space=false;finish();}
  },{signal});
  function blur() {
    if(space||drag&&!drag.orbit) interrupt();
    space=false;drag=null;
  }
  window.addEventListener('blur',blur,{signal});
  document.addEventListener('visibilitychange',()=>{if(document.hidden) blur();},{signal});
  return ()=>{space=false;drag=null;};
}
