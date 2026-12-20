import {previewRange} from './timeline-range.mjs';
import {tr} from './i18n.mjs';
import {icon} from './icons.mjs';

// A camera move always plays to its last key, even in a looping project.
export function advanceClock(clock,project,elapsed,moveEnd) {
  if(!clock.playing) return;
  const range=previewRange(clock,project,moveEnd);
  if(range) {
    const {start,end}=range;
    if(clock.time<start||clock.time>=end) clock.time=start;
    if(range.once&&clock.time+elapsed>=end) {
      clock.time=end;clock.playing=false;
    } else clock.time=start+(clock.time-start+elapsed)%(end-start);
    return;
  }
  clock.time+=elapsed;
  const end=moveEnd??project.duration;
  if(clock.time<end) return;
  if(moveEnd==null&&(project.loop||clock.repeatPreview)) clock.time%=end;
  else {clock.time=end;clock.playing=false;}
}

export function bindPlayback({$,el,clock,current,camera,record,invalidate,drawCursor}) {
  function seek(t) {
    camera.cancelMove();
    clock.time=Math.min(current().duration,Math.max(0,t));
    clock.playing=false;updatePlay();invalidate();
  }
  function updatePlay() {
    $('play').innerHTML=icon(clock.playing?'pause':'play',16);
    $('play').setAttribute('aria-label',clock.playing?tr('main.pause'):tr('main.play'));
  }
  function renderTimeline() {
    const project=current();
    const root=$('ticks');
    root.replaceChildren();
    const max=Math.max(2,Math.floor(root.parentNode.clientWidth/52));
    const step=[.1,.2,.25,.5,1,2,3,5,10,15].find(n=>project.duration/n<=max);
    for(let i=0;i<=project.duration+.00001;i+=step) {
      const mark=el('span','',+i.toFixed(2)+'s');
      mark.style.left=(i/project.duration*100)+'%';root.append(mark);
    }
    root.parentNode.style.setProperty('--step',step/project.duration*10+'%');
  }
  function tickTime() {
    const {time}=clock,project=current();
    drawCursor(time);
    $('time').value=time.toFixed(2)+' s';
    $('scrub').value=time;
    $('progress').style.width=(time/project.duration*100)+'%';
  }
  $('scrub').oninput=e=>seek(Number(e.target.value));
  $('restart').onclick=()=>{camera.cancelMove();clock.time=previewRange(clock,current())?.start??0;invalidate();};
  $('play').onclick=()=>{
    clock.playing=!clock.playing;
    const range=previewRange(clock,current(),camera.moveEnd);
    if(clock.playing&&range&&(clock.time<range.start||clock.time>=range.end)) clock.time=range.start;
    else if(clock.playing&&clock.time>=current().duration) clock.time=0;
    updatePlay();
  };
  $('loop').onclick=()=>{
    const project=current();
    project.loop=!(project.loop||clock.repeatPreview);clock.repeatPreview=false;
    $('loop').setAttribute('aria-pressed',project.loop);
    record();
  };
  function tick(step,speed) {
    const advancing=clock.playing;
    advanceClock(clock,current(),step*speed,camera.moveEnd);
    if(advancing&&!clock.playing) {updatePlay();invalidate();}
    camera.tick(step,advancing);
  }
  return {seek,updatePlay,renderTimeline,tickTime,tick};
}
