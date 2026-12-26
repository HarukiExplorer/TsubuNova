import {cueSheet} from './score.mjs';
import {camera} from './renderer.mjs';
import {gameCues} from './timeline-range.mjs';
import {soundJob,soundContext,playbackBuffer} from './sound.mjs';
import {prepareShot,shotInput,shotPicture} from './shot-record.mjs';
import {shotAudio} from './shot-audio.mjs';
import {withTake} from './sound-events.mjs';
import {tr} from './i18n.mjs';

// For a generated kit, show exactly the chosen contact. For a single
// replacement, follow the event owning its onset (including cancellation).
export function auditionPath(p,index,branch,view) {
  const start=cueSheet(p,index)[0]?.start??0;
  const fallback={start:Math.max(0,start-.15)};
  if(!p.skill) return fallback;
  const routes=p.skill.routes;
  let cut=null;
  if(!branch) {
    const id=gameCues(p).find(c=>start>=c.start-1e-6&&start<c.end-1e-6)?.id;
    if(!id||!Object.values(routes).includes(id)) return fallback;
    branch=['hit','guard','ground'].find(k=>routes[k]===id)??'hit';
    if(routes.cancel===id) cut=0;
  }
  const keys=[{at:0,aim:null,yaw:view.yaw,pitch:Math.min(1.54,Math.max(-1.54,view.pitch)),
    zoom:Math.min(2.6,Math.max(.55,view.zoom))}];
  const record=shotInput({hold:p.skill.seconds,branch,cut,keys});
  return {start:0,shot:prepareShot(p,record)};
}

// A trial uses a temporary recording rack in the worker. The mixer draft,
// saved links and the session library are untouched until explicit use.
export function auditionPlayer({project,view,draw,notice,alive,stopOther}) {
  const $=id=>document.getElementById('sfx-'+id);
  const panel=$('stage'),canvas=$('picture'),time=$('elapsed');
  const ctx=canvas.getContext('2d',{alpha:false});
  let playing,version=0;
  function stop() {
    ++version;
    panel.hidden=true;
    if(!playing) return;
    const {source,gain}=playing,now=gain.context.currentTime;
    playing=null;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setTargetAtTime(0,now,.004);
    source.stop(now+.02);
  }
  async function play(items,branch) {
    stopOther();
    const token=++version;
    const active=()=>token===version&&alive()&&!document.hidden;
    try {
      const audio=soundContext();
      await audio.resume();
      if(!active()) return;
      notice(tr('mix.working'));
      const p=structuredClone(project);
      for(const {index,event} of items) withTake(p.layers[index],'0'.repeat(64),event);
      const {shot,start}=auditionPath(p,items[0].index,branch,view);
      const mix=await soundJob('audition',p,{indices:items.map(i=>i.index),
        audio:items.map(({bytes})=>({bytes})),yaw:view.yaw});
      if(!active()) return;
      if(shot) mix.channels=shotAudio(shot,mix.channels);
      const source=audio.createBufferSource(),gain=audio.createGain();
      source.buffer=playbackBuffer(audio,mix);
      if(start>=source.buffer.duration) throw Error(tr('sound.error'));
      source.connect(gain);gain.connect(audio.destination);
      source.onended=()=>{
        source.disconnect();gain.disconnect();
        if(playing?.source===source) stop();
      };
      panel.hidden=false;
      panel.scrollIntoView({block:'nearest'});
      notice();
      const now=audio.currentTime;
      playing={source,gain};
      function frame() {
        if(!active()) return;
        try {
          const t=Math.min(source.buffer.duration,start+audio.currentTime-now);
          const {width,height}=canvas;
          const f=shot?shotPicture(p,shot,t,width,height):{cam:camera(view,p,width,height),time:t};
          draw(ctx,f.cam,f.time);
          time.textContent=t.toFixed(2)+' / '+source.buffer.duration.toFixed(2)+' s';
          requestAnimationFrame(frame);
        } catch(e) {stop();notice(e.message,true);}
      }
      source.start(now,start);
      frame();
    } catch(e) {if(active()) {stop();notice(e.message,true);}}
  }
  $('end-preview').onclick=stop;
  return {play,stop};
}
