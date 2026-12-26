import {contacts} from './skill.mjs';
import {tr} from './i18n.mjs';

export const stillImpact=()=>({shake:0,flash:0,freeze:0});
export function direction(v) {
  if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).length!==3||
     !Object.keys(stillImpact()).every(k=>Object.hasOwn(v,k)&&Number.isFinite(v[k])&&
         v[k]>=0&&v[k]<=(k==='freeze'?.12:1))) throw Error(tr('replay.invalid'));
  return {...v};
}

// Camera treatment stays outside the game simulation. Audio and contact
// clocks continue. Ease out of the held pose in the same half-open region,
// preserving the next action and the clip duration.
export function directContact(frame,view,style) {
  if(!style||!(style.shake||style.flash||style.freeze)||!contacts.includes(frame.signal)) return {sample:frame,view};
  const t=frame.elapsed,span=frame.duration;
  const freeze=Math.min(style.freeze,span*.24),peak=Math.min(.042,span*.09);
  const end=Math.min(.52,span),phase=Math.min(1,t/end),decay=(1-phase)**3;
  const shake=style.shake*decay*frame.power;
  let time=frame.time;
  if(freeze&&t>peak&&t<span) {
    const remaining=span-peak;
    const u=Math.max(0,t-peak-freeze)/(remaining-freeze);
    time=frame.time-t+peak+remaining*u;
  }
  const boost=1+style.flash*Math.sin(Math.PI*Math.min(1,t/.131))*.56;
  return {sample:{...frame,sourceTime:frame.time,time,intensity:frame.intensity*boost},
    view:{...view,yaw:view.yaw+shake*(.042*Math.sin(54*t)+.023*Math.sin(97*t)),
      pitch:Math.min(1.54,Math.max(-1.54,view.pitch+shake*.042*Math.sin(71*t)))}};
}
