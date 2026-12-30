import {stillImpact} from './impact-camera.mjs';
import {tr} from './i18n.mjs';
import {maxReplayBytes,prepareShot,readShot,shotMoment,shotRecorder,zeroOffset} from './shot-record.mjs';
import {moviePanel} from './movie-panel.mjs';

const text=k=>tr('replay.'+k);
const $=id=>document.getElementById('take-'+id);
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));

export const replayMarkup=()=>`<details id="take-tools">
  <summary>${text('title')} <output id="take-info"></output></summary>
  <div class="take-actions">
    <button id="take-play" disabled>${text('play')}</button>
    <button id="take-back" class="plain" aria-label="${text('back')}" disabled>−1</button>
    <button id="take-next" class="plain" aria-label="${text('next')}" disabled>+1</button>
    <select id="take-speed" aria-label="${text('speed')}"><option value="1">1×</option><option value=".5">½×</option><option value=".25">¼×</option></select>
    <input id="take-time" type="range" min="0" max="1" value="0" step="any" aria-label="${tr('ui.scrub')}" disabled>
    <output id="take-clock">0.00 s</output>
  </div>
  <div class="take-actions">
    <button id="take-original" class="plain" aria-pressed="false" disabled>${text('original')}</button>
    <button id="take-open">${text('open')}</button>
    <input type="file" id="take-file" accept=".json" hidden>
    <button id="take-save" disabled>${text('save')}</button>
    <button id="take-movie" class="primary" disabled>${text('movie')}</button>
  </div>
  <div class="hint">${text('hint')}</div>
</details>`;

// Only the last input and one source revision are kept, in memory. Loading
// a trace intentionally leaves the draft, sample list and mixer untouched.
export function bindReplay({memory,style,showStyle,current,onSeek,audition,download,active,now,error,el}) {
  let capture,started,shot,source,at=0,since,offset=zeroOffset(),reference=false,loadId=0;
  const rate=()=>+$('speed').value;
  const clock=$('clock'),scrub=$('time'),play=$('play'),original=$('original');
  function update() {
    const r=memory.record;
    for(const id of ['play','back','next','time','save','movie','original']) $(id).disabled=!r;
    if(!shot&&r) scrub.max=memory.duration;
    original.setAttribute('aria-pressed',reference);
    play.textContent=text(since==null?'play':'pause');
    $('info').textContent=r?tr('skill.'+(r.cut===null?r.branch:'cancel'))+' · '+r.hold.toFixed(2)+' s '+tr('skill.charge'):text('empty');
  }
  function show(t) {
    at=t;clock.value=t.toFixed(2)+' s';scrub.value=t;
  }
  function reset() {
    ++loadId;capture=shot=since=null;
    offset=zeroOffset();reference=false;show(0);update();
  }
  function begin(t,eye,aim) {
    reset();started=t;capture=shotRecorder(t,eye,aim);
  }
  function store(run) {
    if(!capture) return;
    const cut=run.signal==='cancel'?Math.max(0,run.at-started-run.hold):null;
    const input=capture.finish({...run,cut:cut!==null&&cut<1e-6?0:cut});
    try {
      const resolved=prepareShot(current(),input);
      memory.record=input;memory.original=structuredClone(current());
      memory.duration=scrub.max=resolved.duration;
      update();
    } catch(e) {capture=null;error(e.message);}
  }
  function track(t,eye,aim) {
    if(capture) capture.push(t,eye,aim);
  }
  function inputForPlayback() {
    const input={...memory.record};
    const camera=style();
    if(Object.values(camera).some(Boolean)) input.camera={...camera};
    else delete input.camera;
    return input;
  }
  function seek(t,playing=false) {
    if(!memory.record) return;
    const p=reference?memory.original:current();
    try {
      const plan=prepareShot(p,inputForPlayback(),offset,rate());
      source=p;shot=plan;capture=null;
      onSeek(plan.plan.branch);
      scrub.max=plan.plan.duration;
      show(clamp(t,0,plan.plan.duration));
      since=playing?now()-at/rate():null;
      update();error('');
      return true;
    } catch(e) {error(e.message);return false;}
  }
  function read(t) {
    if(!shot) return null;
    if(since!=null) {
      const next=(t-since)*shot.rate;
      if(next>=shot.plan.duration) {
        since=null;show(shot.plan.duration);update();
      } else show(Math.max(0,next));
    }
    const moment=shotMoment(shot,at/shot.rate);
    return {...moment,project:source,layout:shot.layout,branch:shot.plan.branch,playing:since!=null,rate:shot.rate};
  }
  function orbit(yaw,pitch,zoom) {
    if(!shot) return false;
    offset.yaw=clamp(offset.yaw+yaw,-10000,10000);
    offset.pitch=clamp(offset.pitch+pitch,-3.1,3.1);
    offset.zoom=clamp(offset.zoom*zoom,.12,7.9);
    return true;
  }
  play.onclick=()=>seek(at>=+scrub.max?0:at,since==null);
  $('next').onclick=()=>seek(at+1/60);
  $('back').onclick=()=>seek(at-1/60);
  scrub.oninput=()=>seek(scrub.valueAsNumber);
  $('speed').onchange=()=>{if(shot) seek(at,since!=null);};
  original.onclick=()=>{
    reference=!reference;
    if(!seek(at,since!=null)) reference=!reference;
  };
  function load(input,playNow=false) {
    memory.duration=prepareShot(current(),input).duration;
    memory.record=input;memory.original=structuredClone(current());
    showStyle(input.camera??stillImpact());
    reset();seek(0,playNow);
  }
  $('open').onclick=()=>$('file').click();
  $('file').onchange=async event=>{
    const file=event.target.files[0],token=++loadId;
    event.target.value='';
    if(!file) return;
    try {
      if(file.size>maxReplayBytes) throw Error(text('invalid'));
      const raw=await file.text();
      if(token!==loadId||!active()) return;
      const input=readShot(current(),raw);
      load(input);
    } catch(e) {if(token===loadId&&active())error(e.message);}
  };
  $('save').onclick=()=>{
    if(memory.record) download(new Blob([JSON.stringify(inputForPlayback())],{type:'application/json'}),
      '.tsubunova.replay.json',current().name);
  };
  $('movie').onclick=()=>{
    if(!seek(at)) return;
    if(shot.duration>30) {error(text('long'));return;}
    const dialog=el('dialog');
    document.body.append(dialog);
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    moviePanel({project:structuredClone(source),view:{yaw:0,pitch:0,zoom:1,ortho:false,time:at/rate()},
      slots:[],download,replay:{record:shot.record,offset:{...offset},rate:shot.rate},dialog,
      modal:(title,html)=>{
        const heading=el('h2','',title+' · '+text('title')),body=el('div');
        body.innerHTML=html;
        dialog.append(heading,body);dialog.showModal();
      }});
  };
  $('tools').ontoggle=()=>{if(!$('tools').open&&shot) {reset();audition.stop();}};
  return {begin,store,track,reset,read,orbit,
    open(input,playNow=false) {$('tools').open=true;load(input,playNow);},
    resetView:()=>{if(!shot)return false; Object.assign(offset,zeroOffset());return true;},
    stopCapture:()=>{capture=null;},
    edited:()=>{if(shot) seek(at,since!=null);},
    resume:()=>{if(shot) {seek(0,true);return true;}return false;}
  };
}
