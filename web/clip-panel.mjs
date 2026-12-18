import {tr} from './i18n.mjs';
import {soundJob} from './sound.mjs';
import {minClip} from './clip.mjs';

const label=key=>tr('trim.'+key);
const round=t=>Math.round(t*48000)/48000;
export function bindClipEditor(root,{el,button,params,disabled,update,error,syncDelay}) {
  const panel=el('details','clip-edit');
  panel.id='clip-edit';
  root.append(panel);
  panel.append(el('summary','',label('title')));
  let loaded=false;
  panel.ontoggle=async()=>{
    if(loaded||!panel.open) return;
    loaded=true;
    let data;
    try {data=await soundJob('overview',null,{id:params.sample});}
    catch(e) {if(panel.isConnected) {loaded=false;error(e);}return;}
    if(!panel.isConnected) return;
    const {peaks,seconds,hit,tail}=data;
    let start=Math.min(params.trim?.start??0,seconds-minClip),end=Math.min(params.trim?.end??seconds,seconds);
    const canvas=el('canvas');
    canvas.width=1280;canvas.height=220;
    canvas.setAttribute('aria-label',label('wave'));
    panel.append(canvas);
    const row=el('div','trim-values');
    function field(key) {
      const group=el('label','',label(key)),input=el('input');
      input.type='number';input.min=0;input.max=String(Math.ceil(seconds*10000)/10000);input.step='0.0001';input.disabled=disabled;
      input.id='trim-'+key;
      group.append(input);
      row.append(group);
      return input;
    }
    const a=field('start'),b=field('end');
    panel.append(row);
    const tools=el('div','trim-tools');
    function tool(id,handler,unavailable=false) {
      const item=button(label(id),handler);
      item.id='trim-'+id;
      item.disabled=disabled||unavailable;
      tools.append(item);
    }
    tool('align',()=>{
      // Leave enough material for the mixer's short attack ramp.
      start=Math.min(Math.max(0,hit-.0015),seconds-minClip);
      end=Math.max(end,start+minClip);
      params.delay=0;syncDelay();commit();
    },hit===undefined);
    tool('silence',()=>{
      start=Math.min(Math.max(0,hit-.004),seconds-minClip);
      end=Math.max(start+minClip,tail);commit();
    },hit===undefined);
    tool('all',()=>{start=0;end=seconds;commit();});
    panel.append(tools,el('div','hint',label(hit===undefined?'silent':'hint')));
    const ctx=canvas.getContext('2d');
    function paint() {
      const w=canvas.width,h=canvas.height,x=t=>Math.round(w*t/seconds);
      ctx.fillStyle='#10151e';ctx.fillRect(0,0,w,h);
      ctx.fillStyle='#16373a';ctx.fillRect(x(start),0,x(end)-x(start),h);
      for(let i=0;i<peaks.length;i++) {
        const t=i*seconds/peaks.length,amp=Math.max(1,peaks[i]*.43*h);
        ctx.fillStyle=t>=start&&t<end?'#8ee6dc':'#4c5869';
        ctx.fillRect(i*2,h/2-amp,2,amp*2);
      }
      ctx.fillStyle='#f1f4ff';
      for(const t of [start,end]) {
        const pos=Math.min(w-5,x(t));ctx.fillRect(pos,0,5,h);
        ctx.fillRect(t===start?pos:pos-14,0,19,16);
      }
      if(hit!==undefined) {
        const pos=Math.min(w-4,x(hit));
        ctx.fillStyle='#ffbd65';ctx.fillRect(pos,0,4,h);
        ctx.beginPath();ctx.moveTo(pos-13,h);ctx.lineTo(pos+17,h);ctx.lineTo(pos+2,h-19);ctx.fill();
      }
      a.value=start.toFixed(4);b.value=end.toFixed(4);
    }
    function commit() {
      start=round(Math.max(0,Math.min(start,seconds-minClip)));
      end=round(Math.min(seconds,Math.max(end,start+minClip)));
      if(start===0&&end===seconds) delete params.trim;
      else params.trim={start,end};
      paint();update();
    }
    a.onchange=()=>{if(Number.isFinite(a.valueAsNumber)) start=Math.min(a.valueAsNumber,end-minClip);commit();};
    b.onchange=()=>{if(Number.isFinite(b.valueAsNumber)) end=b.valueAsNumber;commit();};
    let drag;
    const at=e=>Math.min(seconds,Math.max(0,(e.clientX-canvas.getBoundingClientRect().left)/canvas.clientWidth*seconds));
    function slide(e) {
      if(!drag||drag.id!==e.pointerId) return;
      if(drag.left) start=Math.min(at(e),end-minClip);
      else end=Math.max(at(e),start+minClip);
      paint();
    }
    canvas.onpointerdown=e=>{
      if(disabled||drag||e.button!==0) return;
      canvas.setPointerCapture(e.pointerId);
      drag={id:e.pointerId,left:at(e)<(start+end)/2};slide(e);
    };
    canvas.onpointermove=slide;
    canvas.onlostpointercapture=e=>{if(drag?.id===e.pointerId) {drag=null;commit();}};
    paint();
  };
}
