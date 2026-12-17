import {tr} from './i18n.mjs';
import {kernel,camera,createRenderer} from './renderer.mjs';
import {validate} from './project.mjs';
import {soundContext,soundJob,playbackBuffer} from './sound.mjs';
import {cueDefaults,cueSheet,gestures,layouts,mixDefaults,styles,soundLimits} from './score.mjs';

const $=id=>document.getElementById(id);
const label=k=>tr('mix.'+k);
function waveform(canvas,{channels}) {
  const {width,height}=canvas,ctx=canvas.getContext('2d');
  ctx.clearRect(0,0,width,height);
  for(const [i,x] of channels.entries()) {
    const y=(i+.5)*height/2;
    ctx.fillStyle='#333644';ctx.fillRect(0,y,width,1);
    ctx.fillStyle=i?'#63c9bf':'#ffa25f';
    for(let j=0,start=0;j<width;j+=3) {
      let lo=0,hi=0;
      const end=Math.floor((j+3)*x.length/width);
      for(;start<end;start++) {
        lo=Math.min(lo,x[start]);hi=Math.max(hi,x[start]);
      }
      const h=height*.29;
      if(hi>lo) ctx.fillRect(j,y-hi*h,2,Math.max(1,(hi-lo)*h));
    }
  }
}

// Use an audio clock while listening. Slow visual frames never restart the
// sound. Crossfade at the current position when toggling takes or A/B.
function transport(duration,report) {
  let ctx,cache,node,offset=0,base=0,requested=false,serial=0;
  const now=()=>node?(offset+ctx.currentTime-base)%duration:offset;
  function fade() {
    if(!node) return;
    offset=now();
    const t=ctx.currentTime;
    const {gain,source}=node;
    gain.gain.cancelScheduledValues(t);
    gain.gain.setValueAtTime(gain.gain.value,t);
    gain.gain.linearRampToValueAtTime(0,t+.018);
    source.stop(t+.025);node=null;
  }
  function stop() {
    requested=false;serial++;fade();
  }
  function play() {
    if(!ctx||ctx.state!=='running'||!cache||!requested||document.hidden) return;
    fade();
    const source=ctx.createBufferSource(),gain=ctx.createGain();
    source.buffer=cache;source.loop=true;
    source.connect(gain);gain.connect(ctx.destination);
    source.onended=()=>{source.disconnect();gain.disconnect();};
    base=ctx.currentTime;
    if(offset>=duration) offset=0;
    gain.gain.setValueAtTime(0,base);
    gain.gain.linearRampToValueAtTime(1,base+.018);
    source.start(base,offset);node={gain,source};
  }
  let pending;
  async function toggle() {
    if(requested) {stop();return;}
    const id=++serial;
    try {
      ctx??=soundContext();
      requested=true;
      await ctx.resume();
      if(id!==serial) return;
      if(!cache&&pending) cache=playbackBuffer(ctx,pending);
      play();
    } catch(e) {if(id===serial) {stop();report(e);}}
  }
  function update(mix) {
    pending=mix;
    cache=ctx&&mix?playbackBuffer(ctx,mix):null;
    if(cache) play();
    else fade();
  }
  function seek(time) {fade();offset=Math.min(time,duration);play();}
  return {toggle,stop,seek,update,now,get playing(){return requested;}};
}

export function bindMixer({bytes,modal,button,el,slider,current,selection,cameraView,apply,download}) {
  let core,render,surface;
  $('mixer').onclick=async()=>{
    const original=current(),work=structuredClone(original),cam=cameraView();
    const {duration}=work;
    let index=selection(),solo=false,before=false,rendering=false,writing=false,ready=false;
    let revision=0,queued=false,lastDraw=-1;
    modal(label('title'),`
      <div id="mixer-panel">
        <div class="mix-stage">
          <canvas id="mix-view" width="768" height="432"></canvas>
          <div class="mix-scopes"><output id="mix-name"></output><output id="mix-level"></output></div>
          <div class="mix-wave">
            <canvas id="mix-peaks" width="1200" height="152"></canvas>
            <i id="mix-mark"></i><b id="mix-head"></b>
            <input type="range" id="mix-seek" min="0" max="${duration}" step=".001" aria-label="${tr('ui.scrub')}">
          </div>
          <div class="mix-row">
            <button id="mix-play" disabled></button><output id="mix-time"></output>
            <div class="spacer"></div>
            <button id="mix-a">${label('original')}</button><button id="mix-b">${label('edit')}</button>
          </div>
          <div id="mix-hint" class="hint">${label('hint')}</div>
        </div>
        <div class="mix-strip">
          <div class="mix-row">
            <div id="mix-styles" role="group" aria-label="${label('style')}"></div>
            <label class="mix-take">${label('take')} <select id="mix-take"></select></label>
          </div>
          <div id="mix-master"></div>
          <label class="mix-check" title="${label('matchHelp')}"><input id="mix-match" type="checkbox">${label('match')}</label>
          <div class="mix-divider"></div>
          <div class="mix-row">
            <label for="mix-layer">${label('layer')}</label>
            <select id="mix-layer"></select><button id="mix-solo">${tr('tracks.solo')}</button>
          </div>
          <div class="mix-row">
            <label for="mix-voice">${label('voice')}</label>
            <select id="mix-voice"></select><button id="mix-jump">${label('cue')}</button>
          </div>
          <div id="mix-controls"></div><div id="mix-assets"></div>
          <div class="mix-row"><small id="mix-status"></small><div class="spacer"></div><button id="mix-reset" class="plain">${label('reset')}</button></div>
        </div>
        <div id="mix-footer">
          <div id="mix-notice" role="status"></div>
          <div class="mix-row">
            <select id="mix-layout" aria-label="${label('output')}"></select>
            <button id="mix-save" disabled></button><div class="spacer"></div>
            <button id="mix-cancel">${tr('main.cancel')}</button>
            <button id="mix-apply" class="primary">${label('apply')}</button>
          </div>
        </div>
      </div>`);
    const dialog=$('dialog'),canvas=$('mix-view'),screen=canvas.getContext('2d',{alpha:false});
    const seek=$('mix-seek'),voice=$('mix-voice'),layer=$('mix-layer'),save=$('mix-save');
    const play=$('mix-play'),mark=$('mix-mark'),info=$('mix-notice');
    const alive=()=>canvas.isConnected&&dialog.open;
    const title=work.name,settings={...mixDefaults,...work.audio};
    const error=e=>{if(alive()) {info.textContent=e.message||tr('sound.error');info.className='error';}};
    const player=transport(duration,error);
    const source=()=>before?original:work;
    const options=()=>({yaw:cam.yaw,solo:solo?index:undefined});
    const currentCue=()=>cueSheet(source(),index)[0];
    const add=(parent,text,value)=>parent.append(new Option(text,value));
    const press=(node,active)=>node.setAttribute('aria-pressed',active);
    const updateButtons=()=>{
      save.disabled=writing||!ready;
      save.textContent=label(solo?'saveSolo':'save');
      play.disabled=!ready&&!player.playing;
      press($('mix-a'),before);press($('mix-b'),!before);press($('mix-solo'),solo);
      for(const item of $('mix-styles').children) press(item,item.value===settings.style);
      $('mix-apply').disabled=writing||before;
    };
    const updateCue=()=>{
      const cue=currentCue();
      $('mix-jump').disabled=!cue;
      mark.hidden=!cue;
      if(cue) mark.style.left=100*cue.start/duration+'%';
    };
    async function refresh(edit=false) {
      if(edit) before=false;
      revision++;ready=false;updateButtons();updateCue();
      info.className='';info.textContent=label('working');
      if(rendering) {queued=true;return;}
      rendering=true;
      do {
        queued=false;
        const token=revision;
        try {
          const mix=await soundJob('mix',validate(source()),options());
          if(!alive()||token!==revision) continue;
          player.update(mix);
          waveform($('mix-peaks'),mix);
          const db=Number.isFinite(mix.level)?mix.level.toFixed(1)+' LUFS':'—';
          $('mix-level').textContent=tr('mix.summary',{count:mix.events})+'  ·  '+db;
          ready=Number.isFinite(mix.level);
          if(!ready) player.stop();
          info.textContent=ready?'':label('silence');
        } catch(e) {
          if(alive()&&token===revision) {
            player.stop();player.update(null);error(e);
            $('mix-level').textContent='—';
            waveform($('mix-peaks'),{channels:[]});
          }
        }
      } while(queued&&alive());
      rendering=false;
      if(alive()) updateButtons();
    }
    function master() {
      work.audio={...settings};refresh(true);
    }
    function controls() {
      const l=work.layers[index],params={...cueDefaults,...l.sfx};
      const disabled=!!l.locked||!l.enabled;
      const update=()=>{
        l.sfx={...params};refresh(true);
      };
      const root=$('mix-controls');root.replaceChildren();
      const units={gain:'dB',pitch:label('st'),delay:'s',pan:''};
      for(const [key,range] of Object.entries(soundLimits)) {
        const row=slider(params,key,[label(key),...range,units[key]],update);
        for(const input of row.querySelectorAll('input')) input.disabled=disabled||params.voice==='silent';
        root.append(row);
      }
      const auto=cueSheet({...work,layers:work.layers.map((v,i)=>i===index?{...v,sfx:undefined}:v)},index)[0];
      voice.options[0].textContent=label('auto')+(auto?' · '+label(auto.kind):'');
      voice.value=params.voice;voice.disabled=disabled;
      voice.onchange=()=>{params.voice=voice.value;update();controls();};
      $('mix-reset').disabled=disabled;
      $('mix-reset').onclick=()=>{delete l.sfx;controls();refresh(true);};
      $('mix-status').textContent=l.locked?tr('tracks.protected'):l.enabled?'':label('disabled');
      updateCue();
    }
    $('mix-name').textContent=title;
    for(const s of styles) {
      const node=button(label(s),()=>{settings.style=s;master();});
      node.value=s;$('mix-styles').append(node);
    }
    for(let i=0;i<8;i++) add($('mix-take'),String(i+1),i);
    $('mix-take').value=settings.take;
    $('mix-take').onchange=e=>{settings.take=Number(e.target.value);master();};
    for(const key of ['attack','body','detail','space'])
      $('mix-master').append(slider(settings,key,[label(key),0,2,.05,'×'],master));
    $('mix-match').checked=settings.match;
    $('mix-match').onchange=e=>{settings.match=e.target.checked;master();};
    for(const [i,l] of work.layers.entries()) add(layer,(i+1)+' · '+l.name,i);
    layer.value=index;
    layer.onchange=()=>{index=Number(layer.value);controls();if(solo) refresh();};
    for(const key of ['auto','silent',...Object.keys(gestures)]) add(voice,label(key),key);
    for(const layout of layouts) add($('mix-layout'),layout==='stereo'?label(layout):layout,layout);
    $('mix-a').onclick=()=>{before=true;refresh();};
    $('mix-b').onclick=()=>{before=false;refresh();};
    $('mix-solo').onclick=()=>{solo=!solo;refresh();};
    $('mix-jump').onclick=()=>player.seek(Math.max(0,(currentCue()?.start??0)-.12));
    $('mix-apply').onclick=()=>{
      if(original!==current()||before||writing) return;
      try {apply(validate(work));dialog.close();}
      catch(e) {error(e);}
    };
    $('mix-cancel').onclick=()=>dialog.close();
    save.onclick=async()=>{
      if(writing||!ready) return;
      writing=true;updateButtons();
      const layout=$('mix-layout').value;
      const suffix=(solo?'-L'+(index+1):'')+(before?'-A':'')+'-'+layout+'.wav';
      info.className='';info.textContent=label('exporting');
      try {
        const result=await soundJob('wav',validate(source()),{layout,...options()});
        if(alive()) {
          download(new Blob([result.bytes],{type:'audio/wav'}),suffix,title);
          info.textContent=label('saved');
        }
      } catch(e) {error(e);}
      finally {writing=false;if(alive()) updateButtons();}
    };
    play.onclick=()=>player.toggle();
    seek.oninput=()=>player.seek(seek.valueAsNumber);
    const onVisibility=()=>{if(document.hidden) player.stop();};
    document.addEventListener('visibilitychange',onVisibility);
    dialog.addEventListener('close',()=>{
      document.removeEventListener('visibilitychange',onVisibility);
      player.stop();player.update(null);
    },{once:true});
    controls();refresh();
    // Start the first pass at zero so the leading edge of the first hit
    // cannot be lost when the selected layer belongs to a later event.
    player.seek(0);
    function frame() {
      if(!alive()) return;
      const time=player.now();
      seek.value=time;
      $('mix-head').style.left=100*time/duration+'%';
      $('mix-time').textContent=time.toFixed(2)+' / '+duration.toFixed(2)+' s';
      const text=tr(player.playing?'main.pause':'main.play');
      if(play.textContent!==text) play.textContent=text;
      if(render&&lastDraw!==time) {
        try {
          const {width,height}=canvas;
          const projection=camera(cam,work,width,height);
          render(core.frame(work.seed,time,projection),projection,width,height,false);
          screen.drawImage(surface,0,0);lastDraw=time;
        } catch(e){render=null;error(e);}
      }
      requestAnimationFrame(frame);
    }
    try {
      surface??=el('canvas');core??=await kernel(bytes);
      if(!alive()) return;
      render??=createRenderer(surface,core);
      render.prepare(work);core.set(work);
    } catch(e) {render=null;error(e);}
    requestAnimationFrame(frame);
  };
}
