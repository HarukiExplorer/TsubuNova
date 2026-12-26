import {tr} from './i18n.mjs';
import {sampleRate} from './foley.mjs';

// Copy the selected half-open PCM ranges. The previous cue must not leak
// across a contact, even when the user interrupted flight or looped charge.
export function shotAudio({duration,plan,rate},channels) {
  if(duration>30) throw Error(tr('replay.long'));
  if(channels?.length!==2||channels.some(c=>!(c instanceof Float32Array))) throw Error(tr('sound.error'));
  const length=Math.round(duration*sampleRate);
  const result=channels.map(()=>new Float32Array(length));
  for(const {signal,cue,at,until,volume} of plan.parts) {
    const start=Math.round(at*sampleRate/rate),end=Math.round(until*sampleRate/rate);
    const from=Math.round(cue.start*sampleRate),to=Math.round(cue.end*sampleRate),size=to-from;
    if(size<=0||channels.some(c=>c.length<to)) throw Error(tr('sound.error'));
    const charge=signal==='charge';
    const fade=Math.min(144,(end-start)/4);
    for(let i=start;i<end;i++) {
      const pos=(i-start)*rate;
      const x=cue.loop?pos%size:Math.min(size-1,pos);
      const a=Math.floor(x),b=Math.min(a+1,size-1);
      const power=charge?plan.skill.volume*(.48+.52*Math.min(1,pos/sampleRate/plan.skill.seconds)):volume;
      let edge=Math.min(i-start,end-1-i);
      if(cue.loop) edge=Math.min(edge,x/rate,(size-x)/rate);
      const gain=power*Math.min(1,edge/fade);
      for(let c=0;c<2;c++) {
        const input=channels[c];
        result[c][i]=(input[from+a]*(1-x+a)+input[from+b]*(x-a))*gain;
      }
    }
  }
  return result;
}
