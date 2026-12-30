import {tr} from './i18n.mjs';
import {icon} from './icons.mjs';
import {createRenderer,kernel} from './renderer.mjs';
import {validate} from './project.mjs';
import {gameCues} from './timeline-range.mjs';
import {contacts,signals,skillControls} from './skill.mjs';
import {skillIds} from './skill-samples.mjs';
import {studyIds,studyInfo,factoryProject,studyReplay} from './impact-studies.mjs';
import {playProject,shotLayout,defaultAim,windUp,fire,advanceShot,shotFrame,shotCamera} from './playtest.mjs';
import {bindImpact,impactTab,impactMarkup} from './impact-controls.mjs';
import {directContact} from './impact-camera.mjs';
import {startView} from './shot-record.mjs';
import {replayMarkup,bindReplay} from './replay-controls.mjs';
import {replayPlan} from './replay.mjs';
import {bindRange,rangeGuides} from './playtest-stage.mjs';

const $=id=>document.getElementById(id);
const label=key=>tr('skill.'+key);
const word=key=>tr('try.'+key);
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const turn=(id,key,glyph)=>`<button id="try-${id}" class="plain" title="${word(key)}" aria-label="${word(key)}">${glyph}</button>`;
const route=key=>`<label data-step="${key}"><span>${label(key)}</span>
  <span class="select"><select id="try-route-${key}" aria-label="${label(key)} · ${word('range')}"></select></span></label>`;

function markup() {
  return `<div id="playtest-panel">
    <section class="try-left">
      <div id="try-field">
        <canvas id="try-picture" aria-hidden="true"></canvas>
        <canvas id="try-guides" tabindex="0" aria-label="${word('canvas')}"></canvas>
        <div id="try-title"><strong></strong><span></span></div>
        <div class="try-camera">
          ${turn('left','left','‹')}${turn('right','right','›')}
          <button id="try-orbit" class="plain" aria-pressed="false" title="${word('rotate')}" aria-label="${word('rotate')}">${icon('rotate')}</button>
          ${turn('reset','reset',icon('restart',15))}
          <button class="se-button" id="try-sound"></button>
        </div>
        <div id="try-meter">
          <span id="try-status" role="status"></span>
          <progress id="try-level" max="1" value="0" aria-label="${label('charge')}"></progress>
          <output id="try-power"></output>
        </div>
      </div>
      <div class="try-play">
        <button class="primary" id="try-hold">${icon('bolt',17)}<span></span><kbd>Space</kbd></button>
        <button id="try-auto">${icon('play',13)}${word('auto')}</button>
        <button id="try-stop" class="plain" disabled>${label('cancel')} <kbd>Esc</kbd></button>
        <div class="try-branches" role="group" aria-label="${word('branch')}">
          ${contacts.map((key,i)=>`<button class="plain" id="try-${key}"><kbd>${i+1}</kbd>${label(key)}</button>`).join('')}
        </div>
      </div>
      <div id="try-path"><span></span><output></output></div>
      ${replayMarkup()}
      <div class="try-help"><span id="try-hint"></span> <span>${word('guide')}</span></div>
    </section>
    <div class="try-info">
      <div class="heading"><h2>${word('events')}</h2><output id="try-clock"></output>${impactTab()}</div>
      ${impactMarkup()}
      <div class="try-route-head"><span>${word('signal')}</span><span>${word('range')}</span></div>
      <div id="try-routes">${signals.map(route).join('')}</div>
      <h2>${word('tuning')}</h2>
      <div id="try-knobs"></div>
    </div>
    <section id="try-catalog">
      <div class="try-collections">
        <div role="group" aria-label="${word('shots')}">
          <button id="try-skills" aria-pressed="true">${word('baseSkills')}</button>
          <button id="try-scenes" title="${word('scenesInfo')}" aria-pressed="false">${word('scenes')}</button>
        </div>
        <button id="try-demo" title="${word('replaceReplay')}" hidden>${icon('play',12)}${word('playExample')}</button>
      </div>
      <div id="try-samples" role="group" aria-label="${word('shots')}"></div>
    </section>
    <div class="try-footer">
      <button id="try-current" aria-pressed="false">${icon('box',15)}${word('workspace')}</button>
      <div><span id="try-note"></span><span id="try-error" role="alert"></span></div>
      <button id="try-apply" class="primary" disabled></button>
    </div>
  </div>`;
}

function controls({project,el,changed,refresh}) {
  const cues=gameCues(project);
  for(const signal of signals) {
    const pick=$('try-route-'+signal);
    pick.replaceChildren();
    for(const cue of cues.filter(c=>c.loop===(signal==='charge'))) {
      const option=el('option','',cue.id);
      option.value=cue.id;
      option.title=cue.start+' – '+cue.end+' s';
      pick.append(option);
    }
    pick.value=project.skill.routes[signal];
    pick.onchange=()=>{project.skill.routes[signal]=pick.value;changed();};
  }
  const root=$('try-knobs');
  root.replaceChildren();
  for(const [key,[min,max,step]] of Object.entries(skillControls)) {
    const row=el('label'),input=el('input'),value=el('output');
    input.id='try-'+key;input.type='range';input.min=min;input.max=max;input.step=step;
    input.value=project.skill[key];
    const format=()=>{value.value=key==='seconds'?project.skill[key].toFixed(2)+' s':
      Math.round(100*project.skill[key])+'%';};
    input.oninput=()=>{project.skill[key]=input.valueAsNumber;format();refresh();};
    format();
    row.append(el('span','',word(key==='seconds'?'full':key)),input,value);
    root.append(row);
  }
}

export function bindPlaytest({bytes,modal,button,el,current,apply,notice,snapshot,audition,bindSound,download}) {
  const memory={};
  let core,surface,draw;
  $('playtest').onclick=()=>open();
  return open;

  async function open(sample,record) {
    const original=current(),base=snapshot(),local=playProject(original);
    const startedWithSound=audition.enabled;
    modal(label('title'),markup());
    const root=$('playtest-panel'),dialog=$('dialog'),applyButton=$('try-apply');
    const error=$('try-error'),bar=$('try-level'),hold=$('try-hold'),localButton=$('try-current');
    const stage=$('try-guides'),picture=$('try-picture'),ctx=picture.getContext('2d',{alpha:false});
    const drafts=new Map(),choices=new Map(),controller=new AbortController();
    const active=()=>dialog.open&&root.isConnected&&!controller.signal.aborted;
    const leave=()=>{
      controller.abort();
      audition.stop();
      if(!startedWithSound&&audition.enabled) audition.mute();
    };
    dialog.addEventListener('close',leave,{once:true});
    const now=()=>performance.now()*.001;
    let project,key,layout,aim,cam,run,view=startView(),branch='hit',revision=0,last=0,lastState;
    const busy=()=>run?.signal==='charge'||run?.signal==='release';
    const focus=()=>stage.focus({preventScroll:true});
    let rendered;
    function stopLive() {run=null;lastState=null;audition.stop();}
    const treatments=bindImpact({memory,scene:()=>({id:key,branch,project}),replace:next=>{
      const previous=project;
      try {
        validate(next);draw.prepare(next);core.set(next);
      } catch(e) {
        draw.prepare(previous);core.set(previous);rendered=previous;
        throw e;
      }
      unhold();reset();rendered=project=next;drafts.set(key,next);revision++;
      layout=shotLayout(next);cam=null;
      bindControls(next);refresh();
      error.textContent='';applyButton.disabled=false;
    },audition:()=>begin(true),edit:()=>replay.edited()});
    const replay=bindReplay({memory,style:treatments.style,showStyle:treatments.showStyle,el,download,audition,
      current:()=>project,active,now,error:message=>{error.textContent=message;},
      onSeek:contact=>{
        unhold();stopLive();
        // The route summary and impact editor must target the recorded contact.
        // Do not reset the replay or discard a pending edit on each scrub.
        if(contact!==branch) showContact(contact);
      }});
    function reset() {stopLive();replay.reset();}
    function bindControls(p) {
      controls({project:p,el,changed:()=>{reset();refresh();treatments.refresh(true);},
        refresh:()=>{refresh();replay.edited();}});
    }
    function refresh() {
      const summary=$('try-path'),plan=replayPlan(project,{branch});
      const route=plan.parts.map(part=>label(part.signal)+' '+(part.until-part.at).toFixed(2)+' s');
      summary.querySelector('span').textContent=route.join(' → ');
      summary.querySelector('output').value=tr('replay.full')+' · '+plan.duration.toFixed(2)+' s';
    }
    function choose(i) {
      if(!contacts[i]||run?.signal==='release') return;
      if(!run) reset();
      showContact(contacts[i]);
    }
    function showContact(next) {
      branch=next;lastState=null;
      aim=defaultAim(layout,branch);refresh();treatments.refresh(true);
      contacts.forEach(k=>$('try-'+k).setAttribute('aria-pressed',k===branch));
    }
    function begin(auto) {
      if(!project) return;
      stopLive();
      run=windUp(project,now(),auto);
      replay.begin(run.at,view,aim);
      cam=shotCamera(project,layout,aim,shotFrame(project,run,run.at),view,stage.width,stage.height);
    }
    function send(t,cancel=false) {
      if(!busy()) return;
      replay.track(t,view,run.aim??aim);
      run=fire(project,run,t,aim,branch,cancel);
      if(run) replay.store(run);
    }
    function finish() {
      if(run?.signal==='charge') send(now());
    }
    function interrupt() {
      if(!busy()) return;
      const t=now();
      if(run.signal==='release'&&t-run.at>=run.cue.end-run.cue.start) return;
      send(t,true);
    }
    function changeView(yaw,pitch,zoom=1) {
      if(replay.orbit(yaw,pitch,zoom)) return;
      view.yaw+=yaw;
      view.pitch=clamp(view.pitch+pitch,-1.54,1.54);
      view.zoom=clamp(view.zoom*zoom,.55,2.6);
    }
    function fail(e) {
      error.textContent=e.message;
      applyButton.disabled=true;
      reset();
    }
    const unhold=bindRange({$,dialog,begin,finish,interrupt,choose,changeView,
      move:point=>{if(layout&&point) aim=point;},
      scene:()=>({layout,cam,branch,busy:busy()}),signal:controller.signal});
    const strip=$('try-samples');
    function reveal() {
      if(!key||!choices.has(key)||strip.scrollWidth<=strip.clientWidth) return;
      const chosen=choices.get(key).getBoundingClientRect(),bounds=strip.getBoundingClientRect();
      strip.scrollLeft+=chosen.left-bounds.left+(chosen.width-bounds.width)/2;
    }
    const resize=new ResizeObserver(reveal);
    resize.observe(strip);
    controller.signal.addEventListener('abort',()=>resize.disconnect(),{once:true});
    function select(id) {
      try {
        const study=studyInfo(id);
        const p=drafts.get(id)??(id?factoryProject(id):local);
        if(!p) return;
        validate(p);draw.prepare(p);core.set(p);rendered=p;
        unhold();reset();revision++;
        drafts.set(id,p);project=p;key=id;cam=null;
        if(id) recent[study?1:0]=id;
        $('try-demo').hidden=!study;
        layout=shotLayout(p);view=startView();choose(contacts.indexOf(study?.branch??branch));
        $('try-title').querySelector('strong').textContent=p.name;
        $('try-title').querySelector('span').textContent=id?label('detail.'+id):word('custom');
        $('try-hint').textContent=word(layout?'hint':'origin');
        $('try-note').textContent=word(id?'applyInfo':'unchanged');
        for(const [k,b] of choices) b.setAttribute('aria-pressed',k===id);
        reveal();
        bindControls(p);treatments.refresh();
        applyButton.textContent=word(id?'apply':'save');
        error.textContent='';applyButton.disabled=false;
        focus();
      } catch(e) {fail(e);}
    }
    try {
      // A pending load must not replace the renderer of a reopened dialog.
      const loaded=core??await kernel(bytes);
      if(!active()) return;
      core=loaded;
      surface??=el('canvas');
      draw??=createRenderer(surface,core);
    } catch(e) {if(active()) {dialog.close();notice(e.message);}return;}
    const recent=[skillIds[0],studyIds[0]];
    function collection(studies) {
      const ids=studies?studyIds:skillIds;
      $('try-scenes').setAttribute('aria-pressed',studies);
      $('try-skills').setAttribute('aria-pressed',!studies);
      strip.classList.toggle('studies',studies);
      strip.setAttribute('aria-label',word(studies?'scenes':'shots'));
      strip.replaceChildren();choices.clear();
      for(const [i,id] of ids.entries()) {
        const b=button('',()=>select(id),'try-card');
        b.dataset.skill=id;
        const art=el('i');
        art.style.backgroundPosition=(i%5)*25+'% '+Math.floor(i/5)*100+'%';
        b.title=label('detail.'+id);
        b.append(art,el('span','',label('name.'+id)));
        choices.set(id,b);strip.append(b);
      }
      choices.set(null,localButton);
    }
    for(const [i,tab] of ['skills','scenes'].entries()) $('try-'+tab).onclick=()=>{
      if(choices.has(key)&&key===recent[i]) return;
      collection(!!i);select(recent[i]);
    };
    $('try-demo').onclick=()=>{
      if(!active()||!studyIds.includes(key)||!project) return;
      try {
        const input=studyReplay(key,project);
        replay.open(input,true);dialog.scrollTop=0;focus();
      } catch(e) {error.textContent=e.message;}
    };
    collection(studyIds.includes(sample));
    localButton.onclick=()=>{if(local) select(null);else $('try-note').textContent=word('customHint');};
    if(!local) localButton.title=word('customHint');
    contacts.forEach((k,i)=>{$('try-'+k).onclick=()=>{choose(i);focus();};});
    $('try-auto').onclick=()=>{unhold();begin(true);focus();};
    $('try-stop').onclick=()=>{unhold();interrupt();focus();};
    $('try-reset').onclick=()=>{if(replay.resetView())return;view=startView();aim=defaultAim(layout,branch);focus();};
    applyButton.onclick=()=>{
      try {
        if(!active()||!project||applyButton.disabled) return;
        if(snapshot()!==base) throw Error(word('stale'));
        apply(validate(structuredClone(project)),key?null:original);
        dialog.close();
      } catch(e) {fail(e);}
    };
    bindSound($('try-sound'),()=>{if(active()&&!replay.resume()) {begin(true);focus();}});
    select(skillIds.includes(sample)||studyIds.includes(sample)?sample:local?null:skillIds[0]);
    if(record&&local&&project===local&&!applyButton.disabled) {
      try {replay.open(record);}
      catch(e) {error.textContent=e.message;}
    }
    function frame(stamp) {
      if(!active()) {controller.abort();return;}
      requestAnimationFrame(frame);
      if(!project||applyButton.disabled||document.hidden||stamp-last<1000/62) return;
      last=stamp;
      try {
        const t=now();
        if(run?.auto&&run.signal==='charge'&&t>=run.at+project.skill.seconds)
          send(run.at+project.skill.seconds);
        if(run) {
          run=advanceShot(project,run,t,aim,branch);
          if(run) replay.track(t,view,run.aim??aim);
          else replay.stopCapture();
        }
        const watch=replay.read(t),p=watch?.project??project;
        if(p!==rendered) {draw.prepare(p);core.set(p);rendered=p;revision++;}
        const {sample,view:eye}=watch??directContact(shotFrame(project,run,t),view,treatments.style());
        const where=watch?watch.aim:run?.aim??aim;
        const scale=Math.min(1.5,devicePixelRatio||1,1320/Math.max(1,stage.clientWidth));
        const w=Math.max(2,Math.round(stage.clientWidth*scale)),h=Math.max(2,Math.round(stage.clientHeight*scale));
        if(stage.width!==w||stage.height!==h) {stage.width=picture.width=w;stage.height=picture.height=h;}
        cam=shotCamera(p,watch?watch.layout:layout,where,sample,eye,w,h);
        draw(draw.sample(p.seed,sample.time,cam),cam,w,h,false);
        ctx.drawImage(surface,0,0,w,h);
        const route=watch?.branch??run?.branch??branch;
        rangeGuides(stage,cam,watch?watch.layout:layout,where,sample,route);
        if(audition.enabled) audition.sync(p,revision,sample.sourceTime??sample.time,watch?.rate??1,
          watch?watch.playing:!!run,eye.yaw,sample.end,sample.volume);
        if(lastState!==sample.signal) {
          root.dataset.phase=lastState=sample.signal;
          $('try-status').textContent=watch||run?label(sample.signal):word('idle');
          hold.querySelector('span').textContent=word(run?.signal==='charge'&&!run.auto?'letGo':'hold');
          $('try-stop').disabled=!busy();
          for(const k of contacts) $('try-'+k).disabled=sample.signal==='release';
          for(const k of signals) {
            const step=root.querySelector('[data-step="'+k+'"]');
            step.classList.toggle('on',k===sample.signal);
            step.classList.toggle('in-path',contacts.includes(k)&&k===route);
          }
        }
        $('try-clock').textContent=sample.time.toFixed(2)+' s';
        bar.value=sample.power;
        $('try-power').value=Math.round(sample.power*100)+'%';
      } catch(e) {fail(e);}
    }
    requestAnimationFrame(frame);
  }
}
