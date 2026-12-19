import {bindViews,captureView,viewAt} from './views.mjs';

const initialCamera=()=>({yaw:.46,pitch:.27,zoom:1,ortho:false});
const angles={front:[0,0],right:[-Math.PI/2,0],back:[Math.PI,0],left:[Math.PI/2,0],
  top:[0,Math.PI/2],bottom:[0,-Math.PI/2],diagonal:[.46,.27]};

// Keep the same view object for all consumers, including A/B and the mixer.
export function bindCamera({$,canvas,button,el,notice,download,current,clock,recall,invalidate}) {
  const view=initialCamera();
  function resetCamera() {
    Object.assign(view,initialCamera());
    $('angle').value='diagonal';orbitMode(false);
    $('projection').value='perspective';
    invalidate();
  }
  $('projection').onchange=e=>{cancelMove();view.ortho=e.target.value==='ortho';invalidate();};
  $('reset').onclick=resetCamera;
  let spinning=false,move;
  if(import.meta.webDemo&&!matchMedia('(prefers-reduced-motion: reduce)').matches) orbitMode(true);
  function cancelMove() {
    if(!move) return;
    move=null;
    $('views').classList.remove('moving');
  }
  function orbitMode(value) {
    cancelMove();
    spinning=value;
    $('orbit-view').setAttribute('aria-pressed',spinning);
  }
  function setView({yaw,pitch,zoom,ortho},moving=false) {
    Object.assign(view,{yaw,pitch,zoom,ortho});
    $('angle').value=(!moving&&Object.keys(angles).find(key=>{
      const [y,p]=angles[key];
      return Math.abs(Math.sin((y-yaw)/2))<1e-6&&Math.abs(p-pitch)<1e-6;
    }))||'custom';
    $('projection').value=ortho?'ortho':'perspective';
    invalidate();
  }
  const views=bindViews({button,el,notice,download,current:()=>captureView(view,clock.time),duration:()=>current().duration,
    recall(slot,keys) {
      orbitMode(false);
      move=keys;
      $('views').classList.toggle('moving',!!move);
      setView(slot);
      recall(slot.time,!!move);
    }
  });
  $('orbit-view').onclick=()=>orbitMode(!spinning);
  $('angle').onchange=e=>{
    const axes=angles[e.target.value];
    if(!axes) return;
    orbitMode(false);
    [view.yaw,view.pitch]=axes;invalidate();
  };
  let drag;
  for(const surface of [canvas,$('baseline')]) {
    surface.onpointerdown=e=>{
      orbitMode(false);
      surface.setPointerCapture(e.pointerId);
      drag=[e.clientX,e.clientY,view.yaw,view.pitch];
    };
    surface.onpointermove=e=>{
      if(!drag) return;
      $('angle').value='custom';
      view.yaw=drag[2]-(e.clientX-drag[0])*.008;
      view.pitch=Math.min(Math.PI/2,Math.max(-Math.PI/2,drag[3]+(e.clientY-drag[1])*.007));
      invalidate();
    };
    surface.onlostpointercapture=()=>drag=null;
    surface.onwheel=e=>{
      e.preventDefault();cancelMove();
      view.zoom=Math.max(.1,Math.min(12,view.zoom*Math.exp(-e.deltaY*.001)));
      invalidate();
    };
  }
  function axes(cam) {
    const ctx=$('axis').getContext('2d');
    ctx.clearRect(0,0,160,160);ctx.lineWidth=3;
    ctx.font='bold 20px Segoe UI';ctx.textAlign='center';ctx.textBaseline='middle';
    ['#e86b66','#83c97c','#669aff'].forEach((color,i)=>{
      const x=cam.right[i],y=-cam.up[i];
      ctx.strokeStyle=ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(80,80);
      ctx.lineTo(80+x*44,80+y*44);ctx.stroke();
      ctx.fillText('XYZ'[i],80+x*62,80+y*62);
    });
    ctx.fillStyle='#c0c4cf';ctx.beginPath();ctx.arc(80,80,5,0,Math.PI*2);ctx.fill();
  }
  function tick(step,advancing) {
    if(move&&advancing) {
      const end=move.at(-1).time;
      setView(viewAt(move,clock.time),clock.time<end);
      if(clock.time>=end) cancelMove();
    }
    if(spinning) {
      view.yaw+=Math.min(.08,step)*.52;
      $('angle').value='custom';invalidate();
    }
  }
  return {view,views,axes,tick,resetCamera,orbitMode,setView,cancelMove,
    get spinning(){return spinning;}, get moveEnd(){return move?.at(-1).time;}};
}
