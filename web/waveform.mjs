import {soundJob,recordingChanges} from './sound.mjs';
import {tr} from './i18n.mjs';

// One local stereo mix at a time. A scrub needs no new mix. Only request the
// bank after an explicit click, and never open an AudioContext to draw peaks.
export function bindWaveform({panel,button,canvas,source,notice}) {
  let timer,shown=false,busy=false,serial=0,last;
  function draw(peaks) {
    const ctx=canvas.getContext('2d'),h=canvas.height/2;
    ctx.clearRect(0,0,canvas.width,canvas.height);
    ctx.fillStyle='#546572';ctx.fillRect(0,h-1,canvas.width,2);
    ctx.fillStyle='#8bdac8';
    peaks.forEach((v,i)=>{const a=Math.ceil(v*(h-1));ctx.fillRect(i,h-a,1,a*2);});
    canvas.hidden=false;
  }
  async function mix() {
    if(!shown||panel.hidden||busy) return;
    const id=serial;
    const {project,yaw}=source();
    busy=true;button.textContent=tr('rail.wait');
    try {
      const data=await soundJob('mix-peaks',project,{yaw});
      if(id===serial&&shown&&!panel.hidden) draw(data.peaks);
    } catch(error) {
      if(id===serial&&shown&&!panel.hidden) {
        notice(error.message);toggle(false);
      }
    } finally {
      busy=false;button.textContent=tr('rail.wave');
      if(id!==serial&&shown&&!panel.hidden) schedule();
    }
  }
  function schedule() {
    clearTimeout(timer);timer=setTimeout(mix,160);
  }
  function refresh(force=false) {
    const {stamp}=source();
    if(!force&&stamp===last) return;
    last=stamp;serial++;
    canvas.hidden=true;
    clearTimeout(timer);
    if(shown&&!panel.hidden) schedule();
  }
  function toggle(value) {
    shown=value;
    button.setAttribute('aria-pressed',shown);
    refresh(true);
  }
  recordingChanges.addEventListener('change',()=>refresh(true));
  button.onclick=()=>toggle(!shown);
  return {refresh,stop:()=>toggle(false)};
}
