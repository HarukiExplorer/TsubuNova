import {bindClipEditor} from './clip-panel.mjs';
import {toneControls} from './tone-panel.mjs';
import {tr} from './i18n.mjs';
import {kernel,camera,createRenderer} from './renderer.mjs';
import {validate} from './project.mjs';
import {withTake} from './sound-events.mjs';
import {soundGenerator} from './sfx-panel.mjs';
import {fileBudget,recordingLimit,sourceBudget} from './recording.mjs';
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

export function bindMixer({bytes,modal,button,el,slider,current,selection,cameraView,apply,download,post,retained}) {
  let core,render,surface;
  // Keep the friendly names in memory only. A project carries a content
  // fingerprint, never the filename or the original sound.
  const names=new Map();
  const generate=import.meta.webDemo?null:soundGenerator({post,download,waveform});
  $('mixer').onclick=async()=>{
    let rack=[],linking=false;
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
          <details id="mix-rack" hidden>
            <summary>${tr('sound.library')} <span id="mix-usage"></span></summary>
            <progress id="mix-meter" max="1" value="0" aria-label="${tr('sound.library')}"></progress>
            <div id="mix-rack-list"></div>
            <p class="hint">${tr('sound.transient')}</p>
          </details>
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
          <div id="mix-controls"></div>
          <div id="mix-assets">
            <div class="mix-row">
              <input id="mix-file" type="file" accept=".wav,audio/wav,audio/x-wav" hidden>
              <button id="mix-link"></button>
              ${import.meta.webDemo?'':'<button id="mix-generate" disabled>'+tr('sfx.open')+'</button>'}
              <label class="mix-check" id="mix-repeat"><input id="mix-loop" type="checkbox">${tr('sound.repeat')}</label>
            </div>
            <div id="mix-local" class="hint">${tr('sound.local')}</div>
          </div>
          <div class="mix-row">
            <small id="mix-status"></small><div class="spacer"></div>
            <button id="mix-forget" class="plain">${tr('sound.forget')}</button>
            <button id="mix-reset" class="plain">${label('reset')}</button>
          </div>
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
      save.disabled=linking||writing||!ready;
      save.textContent=label(solo?'saveSolo':'save');
      play.disabled=!ready&&!player.playing;
      press($('mix-a'),before);press($('mix-b'),!before);press($('mix-solo'),solo);
      for(const item of $('mix-styles').children) press(item,item.value===settings.style);
      $('mix-apply').disabled=linking||writing||before;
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
    function automaticCue() {
      return cueSheet({...work,layers:work.layers.map((v,i)=>i===index?{...v,sfx:undefined}:v)},index)[0];
    }
    async function forgetClip(id) {
      if(linking||!confirm(tr('sound.forgetConfirm'))) return;
      linking=true;controls();updateButtons();
      try {
        await soundJob('forget',null,{id});
        names.delete(id);
        rack=rack.filter(x=>x.id!==id);
      } catch(e) {error(e);}
      finally {
        linking=false;
        if(alive()) {controls();refresh();}
      }
    }
    function library() {
      const list=$('mix-rack-list'),details=$('mix-rack');
      const used=rack.reduce((sum,r)=>sum+r.size,0);
      details.hidden=!rack.length;
      $('mix-usage').textContent=tr('sound.usage',{count:rack.length,limit:recordingLimit,
        used:(used/1048576).toFixed(1),max:sourceBudget/1048576});
      $('mix-meter').value=used/sourceBudget;
      list.replaceChildren();
      if(!details.open) return;
      for(const item of rack) {
        const {id,size,seconds}=item,name=names.get(id)??id.slice(0,12)+'.wav';
        const usedHere=[original,work].some(p=>p.layers.some(l=>l.sfx?.sample===id));
        const state=usedHere?'held':retained(id)?'history':'unused';
        const row=el('div','mix-source');
        const title=el('span','',name);title.title=name;
        const copy=button(tr('sound.origin'),async()=>{
          copy.disabled=true;
          try {
            const source=await soundJob('original',null,{id});
            if(alive()) download(new Blob([source],{type:'audio/wav'}),'.wav',name.replace(/\.wav$/i,''));
          } catch(e) {error(e);}
          finally {copy.disabled=false;}
        },'plain','export');
        const remove=button(tr('sound.forget'),()=>forgetClip(id),'plain');
        copy.disabled=linking;
        remove.disabled=linking;
        row.dataset.state=state;
        row.append(title,el('small','',seconds.toFixed(2)+' s · '+(size/1048576).toFixed(2)+' MiB · '+tr('sound.'+state)),copy);
        if(!usedHere) row.append(remove);
        list.append(row);
      }
    }
    $('mix-rack').ontoggle=library;
    function controls() {
      library();
      const l=work.layers[index],params={...cueDefaults,...l.sfx};
      const disabled=!!l.locked||!l.enabled;
      const update=()=>{
        l.sfx={...params};refresh(true);
      };
      const root=$('mix-controls');root.replaceChildren();
      const units={gain:'dB',pitch:label('st'),delay:'s',pan:''};
      let syncDelay;
      for(const [key,range] of Object.entries(soundLimits)) {
        const row=slider(params,key,[label(key),...range,units[key]],update);
        for(const input of row.querySelectorAll('input')) input.disabled=disabled||params.voice==='silent';
        if(key==='delay') syncDelay=()=>{
          const [range,value]=row.querySelectorAll('input');
          range.value=value.value=params.delay;
          range.style.setProperty('--val',100*(params.delay-range.min)/(range.max-range.min)+'%');
        };
        root.append(row);
      }
      toneControls(root,{el,button,slider,params,disabled:disabled||linking||params.voice==='silent',update});
      const auto=automaticCue();
      voice.options[0].textContent=label('auto')+(auto?' · '+label(auto.kind):'');
      for(const item of Array.from(voice.options)) if(item.dataset.wav) item.remove();
      const linked=params.voice==='sample',missing=linked&&!rack.some(x=>x.id===params.sample);
      if(linked&&!missing) bindClipEditor(root,{el,button,params,disabled:disabled||linking,update,error,syncDelay});
      const option=(id,text)=>{
        const node=new Option(text,id);node.dataset.wav='1';voice.append(node);
      };
      for(const item of rack) option(item.id,(names.get(item.id)||item.id.slice(0,10))+' · '+item.seconds.toFixed(2)+' s');
      if(missing) option(params.sample,tr('sound.sample')+' · '+params.sample.slice(0,10));
      voice.value=linked?params.sample:params.voice;
      voice.disabled=disabled||linking;
      voice.onchange=()=>{
        if(voice.value!==params.sample) delete params.trim;
        if(voice.selectedOptions[0]?.dataset.wav) {
          params.voice='sample';params.sample=voice.value;
        } else {
          params.voice=voice.value;delete params.sample;delete params.repeat;
        }
        update();controls();
      };
      const link=$('mix-link'),loop=$('mix-loop'),forget=$('mix-forget');
      link.textContent=tr(missing?'sound.relink':'sound.file');
      link.title=tr('sound.size')+' '+tr('sound.format');
      link.disabled=linking||(disabled&&!missing);
      if(!import.meta.webDemo) $('mix-generate').disabled=disabled||linking;
      loop.checked=!!params.repeat;loop.disabled=disabled||linking;
      loop.onchange=()=>{params.repeat=loop.checked;update();};
      $('mix-repeat').hidden=!linked;
      $('mix-local').hidden=!linked;
      forget.hidden=!linked||missing;
      forget.disabled=linking;
      forget.onclick=()=>forgetClip(params.sample);
      $('mix-reset').disabled=disabled||linking;
      $('mix-reset').onclick=()=>{delete l.sfx;controls();refresh(true);};
      $('mix-status').textContent=l.locked?tr('tracks.protected'):l.enabled?'':label('disabled');
      updateCue();
    }
    async function linkSound(l,bytes,name,expected) {
      const item=await soundJob('link',null,{bytes,expected});
      if(!alive()) return;
      if(!rack.some(x=>x.id===item.id)) rack.push(item);
      names.set(item.id,name);
      if(!expected&&l.sfx?.sample!==item.id) {
        l.sfx={...l.sfx,voice:'sample',sample:item.id};
        delete l.sfx.trim;
      }
      refresh(true);
    }
    if(!import.meta.webDemo) $('mix-generate').onclick=()=>{
      const l=work.layers[index];
      if(linking||!l.enabled||l.locked) return;
      player.stop();
      const auto=automaticCue();
      const cue=cueSheet(work,index)[0]??auto;
      const kind=cue?.kind==='sample'?auto?.kind:cue?.kind;
      const length=cue?Math.max(1,Math.min(duration-cue.start,cue.end-cue.start+.25)):duration;
      generate({kind,duration:length,layer:layer.selectedOptions[0].textContent,
        project:work,index,view:cam,
        draw(ctx,projection,time) {
          if(!render) throw Error(tr('sound.error'));
          render(render.sample(work.seed,time,projection),projection,ctx.canvas.width,ctx.canvas.height,false);
          ctx.drawImage(surface,0,0);
          lastDraw=-1;
        },
        async attachKit(group) {
          const next=structuredClone(work);
          for(const {index,event} of group) withTake(next.layers[index],'0'.repeat(64),event);
          validate(next);
          const clips=await soundJob('import-clips',null,{audio:group.map(({bytes})=>({bytes}))});
          if(!alive()) return;
          for(const [i,clip] of clips.entries()) {
            const {index,model,seed}=group[i];
            next.layers[index].sfx.sample=clip.id;
            if(!rack.some(x=>x.id===clip.id)) rack.push(clip);
            names.set(clip.id,'TsubuNova-'+model+'-'+seed+'.wav');
          }
          validate(next);
          for(const {index} of group) work.layers[index].sfx=next.layers[index].sfx;
          index=group[0].index;layer.value=index;solo=false;
          controls();refresh(true);player.seek(0);
        },
        async attach(data,name) {
          await linkSound(l,data,name);
          if(alive()) {controls();player.seek(Math.max(0,(currentCue()?.start??0)-.12));}
        }
      });
    };
    const file=$('mix-file');
    $('mix-link').onclick=()=>file.click();
    file.onchange=async()=>{
      const wav=file.files[0];
      file.value='';
      if(!wav||linking) return;
      const l=work.layers[index],old=l.sfx?.sample;
      const expected=old&&!rack.some(x=>x.id===old)?old:undefined;
      if((!l.enabled||l.locked)&&!expected) return;
      linking=true;layer.disabled=true;
      updateButtons();controls();
      info.className='';info.textContent=tr('sound.linking');
      try {
        if(wav.size>fileBudget) throw Error(tr('sound.size'));
        const bytes=new Uint8Array(await wav.arrayBuffer());
        if(!alive()) return;
        await linkSound(l,bytes,wav.name,expected);
      } catch(e) {error(e);}
      finally {
        linking=false;
        if(alive()) {layer.disabled=false;controls();updateButtons();}
      }
    };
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
    try {rack=await soundJob('clips');}
    catch(e) {error(e);}
    if(!alive()) return;
    const missing=work.layers.findIndex(l=>l.enabled&&l.sfx?.sample&&!rack.some(x=>x.id===l.sfx.sample));
    if(missing>=0) {index=missing;layer.value=index;}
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
      if(render&&lastDraw!==time&&!$('mixer-panel').hidden) {
        try {
          const {width,height}=canvas;
          const projection=camera(cam,work,width,height);
          render(render.sample(work.seed,time,projection),projection,width,height,false);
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
