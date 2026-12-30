import {compatibilityPanel,bindCompatibility} from './export-check-panel.mjs';
import {maxManifest} from './export-plan.mjs';
import {gameAudioForm,bindGameAudio} from './game-audio-panel.mjs';
import {castMessage} from './cast.mjs';
import {exportSummary} from './export-estimate.mjs';
import {effectId,levelId} from './effect-id.mjs';
import {moviePanel,movieButton} from './movie-panel.mjs';
import {bundleButton,bundlePanel} from './bundle-panel.mjs';
import {cardPanel} from './card-panel.mjs';
import {tr,language} from './i18n.mjs';
const $=id=>document.getElementById(id);

// Pure handshake + message-validation state machine for the PixiJS 3D preview iframe.
// No DOM access: the dialog wires callbacks to DOM elements using textContent only.
export function createPixi3dDialogChannel({origin,timeoutMessage,send,onReady,onState,onError,
  setTimer=setTimeout,clearTimer=clearTimeout,setIntervalFn=setInterval,clearIntervalFn=clearInterval,
  retryMs=400,timeoutMs=15000}) {
  let source=null,ready=false,closed=false,reported=false,retryTimer=null,timeoutTimer=null;
  const clearTimers=()=>{
    if(retryTimer!==null){clearIntervalFn(retryTimer);retryTimer=null;}
    if(timeoutTimer!==null){clearTimer(timeoutTimer);timeoutTimer=null;}
  };
  const sendHello=()=>{
    if(closed||ready||!source) return;
    send('hello');
  };
  const start=windowSource=>{
    if(closed) return;
    if(windowSource) source=windowSource;
    if(ready||!source) return;
    sendHello();
    if(retryTimer===null) retryTimer=setIntervalFn(sendHello,retryMs);
    if(timeoutTimer===null) timeoutTimer=setTimer(()=>{
      timeoutTimer=null;
      if(closed||ready) return;
      if(retryTimer!==null){clearIntervalFn(retryTimer);retryTimer=null;}
      // The page's own error says more than "no response". Keep it.
      if(!reported) onError(timeoutMessage);
    },timeoutMs);
  };
  const handleEvent=event=>{
    if(closed||!origin||event.origin!==origin||!source||event.source!==source) return;
    const data=event.data;
    if(!data||typeof data!=='object'||Array.isArray(data)) return;
    if(data.type==='tsubunova-pixi3d:ready'){
      if(ready||!Array.isArray(data.items)) return;
      const items=data.items.filter(it=>it&&typeof it.id==='string'&&it.id.length>0&&it.id.length<=100&&
        typeof it.name==='string'&&it.name.length<=200&&Number.isFinite(it.duration)&&it.duration>0);
      if(!items.length) return;
      ready=true;
      clearTimers();
      onReady(items);
      return;
    }
    if(data.type==='tsubunova-pixi3d:state'){
      if(!ready) return;
      const time=Number.isFinite(data.time)?Math.max(0,data.time):0;
      const duration=Number.isFinite(data.duration)&&data.duration>0?data.duration:0;
      const gpu=data.gpu==='webgpu'?'webgpu':data.gpu==='webgl'?'webgl':null;
      const fps=typeof data.fps==='string'&&data.fps.length<32?data.fps:'';
      const playing=typeof data.playing==='boolean'?data.playing:null;
      onState({time,duration,gpu,fps,playing});
      return;
    }
    if(data.type==='tsubunova-pixi3d:error'){
      if(typeof data.message!=='string'||!data.message) return;
      reported=true;
      onError(data.message.slice(0,300));
    }
  };
  const close=()=>{
    closed=true;
    clearTimers();
  };
  return {start,handleEvent,close,get ready(){return ready;},get closed(){return closed;}};
}

export function bindDialogs({modal,post,notice,download,live,current,camera,shot,shots,icon}) {
  let config,active='external';
  const dialog=$('dialog');
  const labels={openai:'OpenAI',claude:'Claude',gemini:'Gemini',get external(){return tr('ui.chat');}};
  const sources={env:'api.env',session:'api.session',windows:'api.windows',none:'api.none'};
  document.addEventListener('tsubunova:language',()=>{if(config) selectProvider(active);});
  function selectProvider(id) {
    active=id;
    const external=id==='external';
    const status=$('ai-mode');
    const p=config.providers[id];
    status.textContent=external?tr('ui.chat'):p.model;
    if(!external) {
      const badge=document.createElement('span');
      badge.className='key-badge';
      badge.textContent=tr(sources[p.source]);
      status.append(badge);
    } else if(Object.values(config.providers).some(item=>item.needsReentry||item.locked)) {
      status.textContent+=' · '+tr('api.reenter');
    }
    status.title=external?tr('api.external'):labels[id]+' / '+p.model+' / '+tr(sources[p.source]);
    status.classList.toggle('direct',!external);
    try {localStorage.setItem('tsubunova.ai.provider',id);} catch {}
  }
  async function refresh() {
    const response=await fetch('/api/config',{headers:{'Accept-Language':language()}});
    if(!response.ok) throw Error(tr('api.unavailable'));
    config=await response.json();
  }
  async function load() {
    try {
      await refresh();
      let saved;
      try {saved=localStorage.getItem('tsubunova.ai.provider')??localStorage.getItem('flux.ai.provider');} catch {}
      const fallback=Object.keys(config.providers).find(id=>config.providers[id].connected);
      selectProvider(saved==='external'||config.providers[saved]?.connected?saved:saved?'external':fallback||'external');
    } catch {notice(tr('api.server'));}
  }
  load();
  $('provider').onclick=async()=>{
    try {await refresh();} catch(e){notice(e.message);return;}
    modal(tr('ui.api'),`
      <div class="ai-tabs"></div>
      <div id="api-content"></div>`);
    const panel=$('api-content');
    function render(id) {
      const ext=id==='external';
      for(const tab of panel.previousElementSibling.children) {
        tab.setAttribute('aria-pressed',tab.value===id);
        tab.classList.toggle('saved',config.providers[tab.value]?.source==='windows');
      }
      if(ext) {
        panel.innerHTML=`<p>${tr('api.chatGuide')}</p>
          <p>${tr('api.mcpGuide')}</p>
          <div class="buttons"><button id="use-chat" class="primary">${tr('api.useChat')}</button></div>`;
        $('use-chat').onclick=()=>{selectProvider(id);dialog.close();};
        return;
      }
      const p=config.providers[id];
      panel.innerHTML=`
        <div class="setting-label"><label for="api-key"></label><small id="key-status" role="status"></small></div>
        <div class="key-row"><input id="api-key" type="password" maxlength="1024" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="${tr('api.key')}">
        <button id="find-models">${tr('api.test')}</button></div>
        <p class="hint" id="key-hint"></p>
        <div class="setting-label"><label for="model-select">${tr('api.model')}</label><small id="model-status"></small></div>
        <label class="select model-field"><select id="model-select" aria-label="${tr('api.model')}"></select></label>
        <p id="model-info" class="hint"></p>
        <p id="api-error" class="error" role="alert"></p>
        <div class="privacy">${tr('api.privacy')}</div>
        <div class="buttons"><button id="forget" class="plain">${tr('api.remove')}</button><div class="spacer"></div>
        <button id="cancel-api">${tr('main.cancel')}</button><button id="temporary-api">${tr('api.temporary')}</button>
        <button id="apply-api" class="primary">${tr('api.save')}</button></div>`;
      const key=$('api-key'),temporary=$('temporary-api'),select=$('model-select'),status=$('model-status');
      const error=$('api-error'),info=$('model-info'),apply=$('apply-api'),lookup=$('find-models'),remove=$('forget');
      panel.querySelector('label').textContent=labels[id]+' '+tr('api.key');
      const badge=$('key-status'),hint=$('key-hint');
      const savedStatus=p.needsReentry?tr('api.need'):
        ({env:tr('api.envSet'),session:tr('api.temporarySet'),windows:tr('api.savedSet'),none:tr('api.none')})[p.source];
      key.placeholder=p.connected?tr('api.replace'):tr('api.paste');
      remove.hidden=!p.locked&&!['windows','session'].includes(p.source);
      if(p.needsReentry) error.textContent=tr('api.old');
      if(p.locked) error.textContent=tr('api.locked');
      let busy=false;
      function controls() {
        const typed=!!key.value.trim(),needKey=!typed&&!p.connected;
        const useEnv=p.source==='env'&&!typed;
        const savable=config.canRemember&&!useEnv;
        badge.classList.toggle('key-badge',p.connected&&!typed);
        badge.classList.toggle('pending-key',typed);
        badge.textContent=typed?tr('api.unsaved'):savedStatus;
        lookup.disabled=busy||needKey;
        apply.disabled=busy||needKey||!select.value;
        temporary.disabled=apply.disabled;
        temporary.hidden=!savable||p.source==='windows';
        apply.textContent=savable?tr('api.save'):useEnv?tr('api.useModel'):tr('api.temporary');
        hint.textContent=useEnv?tr('api.envHint'):
          !savable?tr('api.sessionHint'):
          p.source==='windows'&&!typed?tr('api.savedHint'):
          p.source==='windows'?tr('api.updateHint'):
          tr('api.saveHint');
        select.disabled=busy||!select.options.length;
        key.disabled=busy;
        remove.disabled=busy;
        for(const t of panel.previousElementSibling.children) t.disabled=busy;
      }
      function models(ids,checked) {
        if(checked&&!ids.length) {
          models(p.models,false);
          info.textContent=tr('api.fallback');
          return;
        }
        const preferred=select.value||p.model;
        select.replaceChildren();
        for(const name of ids) select.add(new Option(name,name));
        if(ids.includes(preferred)) select.value=preferred;
        status.textContent=checked?tr('api.connected',{count:ids.length}):tr('api.suggestions');
        info.textContent=checked?tr('api.modelHint'):
          tr('api.testHint');
        controls();
      }
      models(p.models,false);
      key.oninput=()=>{
        error.textContent='';
        delete remove.dataset.confirm;
        remove.textContent=tr('api.remove');
        models(p.models,false);
      };
      $('cancel-api').onclick=()=>dialog.close();
      lookup.onclick=async()=>{
        busy=true;controls();error.textContent='';lookup.textContent=tr('main.checking');
        try {
          const data=await (await post('ai/models',{provider:id,key:key.value.trim()})).json();
          models(data.models,true);
        } catch(e){models(p.models,false);error.textContent=e.message;}
        finally {busy=false;lookup.textContent=tr('api.test');controls();}
      };
      async function update(clear,remember=false) {
        busy=true;controls();error.textContent='';
        if(remember) apply.textContent=tr('api.saving');
        try {
          const data=clear?{provider:id}:{provider:id,key:key.value.trim(),model:select.value,remember};
          config=await (await post(clear?'ai/clear':'ai/settings',data)).json();
          key.value='';
          if(clear) {
            if(active===id&&!config.providers[id].connected) selectProvider('external');
            else selectProvider(active);
            if(panel.isConnected&&dialog.open) render(id);
            notice(tr('api.removed'));
          } else {
            selectProvider(id);
            if(panel.isConnected) dialog.close();
            notice(tr(({windows:'api.saved',session:'api.used',env:'api.selected'})[config.providers[id].source],{name:labels[id]}),4600);
          }
        } catch(e){error.textContent=e.message;busy=false;controls();}
      }
      apply.onclick=()=>update(false,config.canRemember&&(p.source!=='env'||!!key.value.trim()));
      temporary.onclick=()=>update(false);
      remove.onclick=()=>{
        if(!remove.dataset.confirm) {remove.dataset.confirm='1';remove.textContent=tr('api.confirm');return;}
        update(true);
      };
    }
    for(const [id,name] of Object.entries(labels)) {
      const b=document.createElement('button');b.value=id;b.textContent=name;b.onclick=()=>render(id);
      panel.previousElementSibling.append(b);
    }
    render(active==='external'?'openai':active);
    dialog.addEventListener('close',()=>panel.replaceChildren(),{once:true});
  };
  $('export').onclick=()=>{
    const p=structuredClone(current()),view=camera(),mark=shot();
    modal(tr('export.choose'),`
      <p id="export-name"></p>
      <p id="export-cast" class="hint" hidden></p>
      <label class="export-detail"><input type="checkbox" id="export-levels" aria-describedby="export-detail-note"> ${tr('detail.include')}</label>
      ${gameAudioForm()}
      ${compatibilityPanel()}
      <details id="export-plan">
        <summary>${tr('plan.label')}</summary>
        <div id="plan-content" role="status"></div>
      </details>
      <p class="hint" id="export-detail-note" hidden></p>
      <details id="export-update">
        <summary>${tr('identity.update')} <code id="export-key"></code></summary>
        <p class="hint">${tr('identity.install')}</p>
        <label>TsubuNova.manifest.json <input id="export-base" type="file" accept=".json,application/json"></label>
        <div><label><input type="checkbox" id="export-changes" disabled> ${tr('identity.delta')}</label>
          <button id="export-reset" disabled>${tr('identity.clear')}</button></div>
        <div><span id="cache-state" role="status"></span><button id="cache-clear" disabled>${tr('export.clearMemo')}</button></div>
      </details>
      <p id="game-retire" class="accent" role="status" hidden>${tr('gameAudio.retire')}</p>
      <p id="export-issue" class="error" role="alert"></p>
      <div class="targets">
        <button class="target" value="unreal"><span class="engine-icon">C++</span>
          <span><strong>Unreal Engine 5.8</strong><small>${tr('export.unreal')}</small></span></button>
        <button class="target" value="unity" aria-expanded="false" aria-controls="unity-options"><span class="engine-icon">C#</span>
          <span><strong>Unity 6</strong><small>${tr('export.unity')}</small></span></button>
        <button class="target" value="godot"><span class="engine-icon">3D</span>
          <span><strong>Godot 4.8 .NET</strong><small>${tr('export.godot')}</small></span></button>
        <button class="target" value="pixi3d"><span class="engine-icon">JS</span>
          <span><strong>PixiJS 3D</strong><small>${tr('export.pixi3d')}</small></span></button>
        <button class="target" value="live"><span class="engine-icon">↔</span>
          <span><strong>Live Link</strong><small>${tr('live.hint')}</small></span></button>
        <button class="target" value="flipbook" aria-expanded="false" aria-controls="flip-options"><span class="engine-icon">PNG</span>
          <span><strong>${tr('export.flipbook')}</strong><small>${tr('export.atlas')}</small></span></button>
        ${movieButton()}
        ${bundleButton()}
        <button class="target" value="card"><span class="engine-icon">PNG</span>
          <span><strong>${tr('card.title')}</strong><small>${tr('card.hint')}</small></span></button>
      </div>
      <div id="unity-options" hidden>
        <div class="flip-fields">
          <label>${tr('unity.pipeline')}<select id="unity-pipeline">
            <option value="builtin">Built-in</option>
            <option value="urp">Universal (URP)</option>
            <option value="hdrp">High Definition (HDRP)</option>
          </select></label>
          <button id="unity-download" class="primary">${tr('unity.download')}</button>
        </div>
        <p class="hint" id="unity-info"></p>
      </div>
      <div id="flip-options" hidden>
        <div class="flip-fields">
          <label>${tr('export.frames')}<select id="flip-frames"><option value="16">16 (4 × 4)</option><option value="36" selected>36 (6 × 6)</option><option value="64">64 (8 × 8)</option></select></label>
          <label>${tr('export.width')}<select id="flip-tile"><option value="128">128 px</option><option value="256" selected>256 px</option><option value="512">512 px</option></select></label>
          <label>${tr('export.start')}<input type="number" id="flip-start" min="0" step="any" value="0"></label>
          <label>${tr('export.end')}<input type="number" id="flip-end" min="0" step="any"></label>
          <label>${tr('rig.spatial')}<select id="flip-scale"><option value="1">1×</option><option value="2">2×2</option></select></label>
          <label>${tr('rig.temporal')}<select id="flip-samples"><option value="1">${tr('rig.off')}</option><option value="2">2×</option><option value="4">4×</option></select></label>
        </div>
        <label class="export-detail"><input type="checkbox" id="flip-trim"> ${tr('trim.enable')}</label>
        <div class="buttons"><span class="hint" id="flip-info"></span><button class="primary" id="flip-download">${tr('export.save')}</button></div>
      </div>
      <p class="hint" id="export-info"></p>
      <div id="export-state" hidden><span id="export-progress" role="status"></span><button id="export-stop">${tr('export.stop')}</button></div>`);
    $('export-name').textContent=p.name+'  ·  '+tr('export.layers',{count:p.layers.filter(l=>l.enabled).length});
    const binding=p.skill?tr('compat.skill'):castMessage(p);
    if(binding) {
      $('export-cast').textContent=binding;
      $('export-cast').hidden=false;
    }
    const issue=$('export-issue'),buttons=[...dialog.querySelectorAll('.target')];
    const sheet=$('flip-options'),info=$('export-info'),save=$('flip-download');
    const unity=$('unity-options'),pipeline=$('unity-pipeline'),saveUnity=$('unity-download');
    const levels=$('export-levels'),levelNote=$('export-detail-note');
    levelNote.textContent=tr('detail.install',{id:levelId(p,'low')});
    const estimate=$('export-plan'),plan=$('plan-content');
    let estimateEngine='unreal';
    function measure() {if(estimate.open) exportSummary(plan,p,levels.checked,estimateEngine);}
    estimate.ontoggle=measure;
    function showLevels() {
      measure();
      levelNote.hidden=!levels.checked;
      $('export-key').textContent=levels.checked?levelId(p,'cinematic')+' … '+levelId(p,'low'):effectId(p);
    }
    levels.onchange=showLevels;
    showLevels();
    const base=$('export-base'),changes=$('export-changes'),reset=$('export-reset');
    const wipe=$('cache-clear'),cacheLabel=$('cache-state');
    let stored=0,checking=false;
    async function cache(action) {
      if(checking||request) return;
      checking=true;wipe.disabled=true;
      try {
        const {bytes,entries}=await (await post('export-cache',{action})).json();
        stored=entries;
        cacheLabel.textContent=tr('export.memo',{n:entries,size:(bytes/1048576).toFixed(1)});
      } catch(e) {cacheLabel.textContent=e.message;}
      finally {checking=false;wipe.disabled=!stored||!!request;}
    }
    const updatePanel=$('export-update');
    updatePanel.ontoggle=()=>{if(updatePanel.open) cache('stats');};
    wipe.onclick=()=>cache('clear');
    const sound=bindGameAudio(p);
    let previous,request;
    async function update() {
      const manifest=base.files[0]?await previous:undefined;
      if(manifest!==undefined&&!manifest) throw Error(tr('identity.invalid'));
      if(!levels.checked&&!manifest) return;
      return {...(manifest?{previous:manifest,changesOnly:changes.checked}:{}),
        ...(levels.checked?{allLevels:true}:{})};
    }
    const checker=bindCompatibility({project:p,pipeline,sound,update,dialog,busy:()=>!!request,
      targetChanged(engine) {
        estimateEngine=engine;
        $('export-cast').hidden=!binding||engine==='pixi3d';
        measure();
      },
      run:engine=>engine==='pixi3d'?openPixi3DPanel():run(engine)});
    $('game-sound').oninput=()=>{issue.textContent='';checker.refresh();};
    levels.addEventListener('change',checker.refresh);
    changes.onchange=checker.refresh;
    const controls=[...checker.controls,...sound.controls,...buttons,wipe,save,saveUnity,pipeline,levels,base,reset,changes,...sheet.querySelectorAll('input,select')];
    function changeBase() {
      reset.disabled=changes.disabled=!base.files.length;
      if(changes.disabled) changes.checked=false;
    }
    function readBase() {
      changeBase();
      const file=base.files[0];
      sound.previous(false);
      // Share one bounded read with the request. The server still validates
      // the entire manifest before preparing a patch.
      previous=file&&file.size<=maxManifest?file.text().then(JSON.parse).catch(()=>null):null;
      checker.refresh();
      previous?.then(manifest=>{
        if(base.files[0]===file&&base.isConnected)
          sound.previous(Object.hasOwn(manifest?.files??{},'TsubuNova.audio.json'));
      });
    }
    base.onchange=readBase;
    reset.onclick=()=>{base.value='';readBase();issue.textContent='';};
    const handles=p.look&&p.look.quality!=='legacy'&&p.layers.some(l=>l.enabled&&l.motion==='volume');
    info.textContent=(handles?tr('export.bake',{size:p.look.quality==='high'?'64³':'32³'})+' ':'')+tr('export.contents');
    $('flip-end').value=p.duration;
    $('flip-end').max=$('flip-start').max=p.duration;
    function options() {
      return {...view,frames:+$('flip-frames').value,tile:+$('flip-tile').value,trim:$('flip-trim').checked,
        scale:+$('flip-scale').value,samples:+$('flip-samples').value,
        start:$('flip-start').valueAsNumber,end:$('flip-end').valueAsNumber};
    }
    function detail() {
      const {frames,tile,start,end,scale,samples}=options(),n=tile*Math.sqrt(frames);
      save.disabled=!(start>=0&&end<=p.duration&&start<end);
      $('flip-info').textContent=save.disabled?tr('export.range'):($('flip-trim').checked?'≤ ':'')+n+' × '+n+' px · '+(frames/(end-start)).toFixed(1)+' fps'+
        (scale*samples>1?' · '+tr('rig.cost',{n:scale*scale*samples}):'');
    }
    sheet.oninput=detail;
    detail();
    const names={unreal:'Unreal Engine',unity:'Unity',godot:'Godot',pixi3d:'PixiJS 3D',flipbook:tr('export.png')},
      suffix={unreal:'-UE5.zip',unity:'-Unity.zip',godot:'-Godot.zip',pixi3d:'-Pixi3D.zip',flipbook:'-Flipbook.zip'};
    function unityDetail() {
      const id=pipeline.value;
      suffix.unity=id==='builtin'?'-Unity.zip':'-Unity-'+id.toUpperCase()+'.zip';
      names.unity='Unity '+pipeline.selectedOptions[0].textContent;
      $('unity-info').textContent=tr('unity.'+id);
    }
    pipeline.onchange=unityDetail;
    unityDetail();
    const abort=()=>request?.abort();
    dialog.addEventListener('close',abort,{once:true});
    $('export-stop').onclick=abort;
    async function run(engine) {
      const data={engine,project:p};
      if(engine==='flipbook') data.options=options();
      if(engine==='unity') data.options={pipeline:pipeline.value};
      request=new AbortController();
      const {signal}=request;
      issue.textContent='';
      for(const item of controls) item.disabled=true;
      $('export-state').hidden=false;
      $('export-progress').textContent=tr('export.working',{target:names[engine]});
      try {
        // PixiJS 3D (like flipbooks) exports a complete archive without patch or game-audio settings.
        const standalone=engine==='flipbook'||engine==='pixi3d';
        if(!standalone) data.update=await update();
        signal.throwIfAborted();
        if(!standalone) await sound.attach(data,signal);
        signal.throwIfAborted();
        const route=data.gameAudio?'export-with-audio':data.update?.previous?'update-export':'export';
        const res=await post(route,data,signal);
        const blob=await res.blob();
        if(!signal.aborted&&dialog.open&&issue.isConnected) {
          const mix=data.gameAudio?.mode;
          const audio=mix==='spatial'?'-Spatial':mix==='stereo'?'-Stereo':'';
          const label=(data.update?.allLevels?'-Levels':'')+audio+(data.update?.changesOnly?'-Patch':'');
          download(blob,suffix[engine].replace('.zip',label+'.zip'),p.name);
          dialog.close();
          const n=Number(res.headers.get('X-TsubuNova-Reused'));
          notice(tr('export.success',{target:names[engine]})+(n>0?' '+tr('export.hits',{n}):''));
        }
      } catch(e){issue.textContent=signal.aborted?tr('export.cancelled'):e.message;}
      finally {
        request=null;
        if(issue.isConnected) {
          $('export-state').hidden=true;
          for(const item of controls) item.disabled=false;
          wipe.disabled=!stored||checking;
          changeBase();detail();checker.refresh();
          if(issue.textContent) issue.scrollIntoView({block:'nearest'});
          if(updatePanel.open) cache('stats');
        }
      }
    }
    async function openPixi3DPanel() {
      const label=k=>tr('export.'+k);
      const selectOpt=(id,text,selected)=>`<option value="${id}"${id===selected?' selected':''}>${text}</option>`;
      modal('PixiJS 3D',`
        <div id="pixi3d-panel">
          <div class="film-stage">
            <iframe id="pixi3d-frame" title="PixiJS 3D preview" sandbox="allow-scripts allow-same-origin" style="width:100%;aspect-ratio:16/10;border:0;border-radius:8px;display:block;background:#0e1015"></iframe>
          </div>
          <fieldset id="px3-playback" aria-label="${tr('ui.scrub')}" disabled>
            <button id="px3-play">${tr('main.pause')}</button>
            <button id="px3-back" aria-label="${tr('replay.back')}" title="${tr('replay.back')}">−1</button>
            <button id="px3-step" aria-label="${tr('replay.next')}" title="${tr('replay.next')}">+1</button>
            <input type="range" id="pixi3d-time" min="0" max="1" step="0.001" value="0" aria-label="${tr('ui.scrub')}">
            <output id="pixi3d-summary" aria-live="off"></output>
          </fieldset>
          <fieldset id="pixi3d-settings" disabled>
            <label>${label('pixi3dGpu')}<select id="px3-gpu">${selectOpt('webgpu','WebGPU')}${selectOpt('webgl','WebGL 2')}</select></label>
            <label>${label('pixi3dMode')}<select id="px3-mode">${selectOpt('native',label('pixi3dModeNative'))}${selectOpt('offscreen',label('pixi3dModeQuad'))}</select></label>
            <label>${label('pixi3dEffect')}<select id="px3-effect" disabled></select></label>
            <label>${label('pixi3dSpeed')}<input type="number" id="px3-speed" min="0.1" max="2" step="0.05" value="1"></label>
            <label class="film-audio"><input type="checkbox" id="px3-loop" checked> ${label('pixi3dLoop')}</label>
            <label class="film-audio"><input type="checkbox" id="px3-rotate"> ${label('pixi3dOrbit')}</label>
            <label class="film-audio"><input type="checkbox" id="px3-grid" checked> ${label('pixi3dGrid')}</label>
          </fieldset>
          <p class="hint">${label('pixi3dPanelHint')}</p>
          <div id="pixi3d-message" role="status">${label('pixi3dPreviewWorking')}</div>
          <div class="buttons">
            <button id="px3-cancel">${tr('main.cancel')}</button>
            <button id="px3-fit" disabled>${label('pixi3dFitView')}</button>
            <button id="px3-tab" disabled>${label('pixi3dOpenTab')}</button>
            <button id="px3-export" class="primary">${label('pixi3dDownload')}</button>
          </div>
        </div>`);
      const panel=$('pixi3d-panel'),frame=$('pixi3d-frame'),settings=$('pixi3d-settings');
      const message=$('pixi3d-message'),summary=$('pixi3d-summary'),time=$('pixi3d-time');
      const play=$('px3-play');
      const exportBtn=$('px3-export'),tabBtn=$('px3-tab');
      const ac=new AbortController(),dlAc=new AbortController();
      let previewUrl=null,previewOrigin=null,channel=null,scrubbing=false,sought=false,exporting=false,cleaned=false,exportError=false,previewError=false;
      const open=()=>dialog.open&&panel.isConnected;
      const onMessage=event=>{if(!cleaned&&open()) channel?.handleEvent(event);};
      const cleanup=()=>{
        if(cleaned) return;
        cleaned=true;
        ac.abort();
        dlAc.abort();
        channel?.close();
        window.removeEventListener('message',onMessage);
        frame.src='about:blank';
      };
      dialog.addEventListener('close',cleanup,{once:true});
      // The preview page lives on its own origin. Talk to it only via postMessage,
      // always addressed to that exact origin, and accept replies only from that
      // origin and this exact iframe window. Incoming data is rendered with textContent only.
      const sendCmd=(command,value)=>{
        if(!previewOrigin||!frame.contentWindow) return;
        const msg=value===undefined?{type:'tsubunova-pixi3d:command',command}:{type:'tsubunova-pixi3d:command',command,value};
        frame.contentWindow.postMessage(msg,previewOrigin);
      };
      window.addEventListener('message',onMessage);
      // A preview error stays until the next adjustment. That adjustment either works or reports its own error.
      const adjust=(command,value)=>{
        if(previewError&&!exportError){previewError=false;message.className='';message.textContent='';}
        sendCmd(command,value);
      };
      // Seek pauses the preview. Keep the pre-drag state even when the iframe
      // reports a paused frame while the pointer is still moving.
      let playing=true;
      const endScrub=()=>{
        scrubbing=false;
        if(sought&&playing) sendCmd('play');
        sought=false;
      };
      time.addEventListener('pointerdown',()=>{scrubbing=true;});
      time.addEventListener('change',endScrub);
      time.addEventListener('blur',endScrub);
      window.addEventListener('pointerup',endScrub,{signal:ac.signal});
      window.addEventListener('pointercancel',endScrub,{signal:ac.signal});
      // After a server restart the preview port differs from the one in this page's
      // frame-src, and the browser refuses the frame. Say so instead of timing out.
      document.addEventListener('securitypolicyviolation',e=>{
        if(!previewOrigin||e.effectiveDirective!=='frame-src'||!String(e.blockedURI).startsWith(previewOrigin)) return;
        channel?.close();
        if(!exportError){message.className='error';message.textContent=label('pixi3dPreviewReload');}
      },{signal:ac.signal});

      $('px3-loop').onchange=e=>adjust('setLoop',Boolean(e.target.checked));
      $('px3-rotate').onchange=e=>adjust('setOrbit',Boolean(e.target.checked));
      $('px3-grid').onchange=e=>adjust('setGrid',Boolean(e.target.checked));
      $('px3-speed').onchange=e=>adjust('setSpeed',Math.max(0.1,Math.min(2,Number(e.target.value)||1)));
      $('px3-mode').onchange=e=>adjust('setMode',e.target.value);
      $('px3-effect').onchange=e=>adjust('setEffect',e.target.value);
      $('px3-gpu').onchange=e=>adjust('setGpu',e.target.value);
      play.onclick=()=>adjust(playing?'pause':'play');
      $('px3-back').onclick=()=>adjust('stepFrame',-1);
      $('px3-step').onclick=()=>adjust('stepFrame',1);
      time.oninput=()=>{scrubbing=sought=true;adjust('seekFraction',Number(time.value));};
      $('px3-cancel').onclick=()=>dialog.close();
      // noopener: the opened preview tab must never get a window.opener handle on the editor.
      tabBtn.onclick=()=>{if(previewUrl) window.open(previewUrl,'_blank','noopener');};
      $('px3-fit').onclick=()=>adjust('fitCamera');
      // Export ZIP is independent of the preview handshake: enabled from dialog open.
      exportBtn.onclick=async()=>{
        if(exporting||dlAc.signal.aborted) return;
        exporting=true;exportBtn.disabled=true;exportError=previewError=false;message.className='';message.textContent=label('pixi3dDownloadWorking');
        try {
          const res=await post('export',{engine:'pixi3d',project:p},dlAc.signal);
          const blob=await res.blob();
          if(dlAc.signal.aborted||!open()) return;
          download(blob,'-Pixi3D.zip',p.name);
          notice(tr('export.success',{target:'PixiJS 3D'}));
          dialog.close();
        } catch(e) {
          if(!dlAc.signal.aborted&&open()) {exportError=true;message.className='error';message.textContent=e.message;exportBtn.disabled=false;}
        } finally {exporting=false;}
      };
      try {
        const res=await post('pixi3d-preview',{engine:'pixi3d',project:p},ac.signal);
        const {url}=await res.json();
        if(ac.signal.aborted||!open()) return;
        const parsed=new URL(url);
        if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(parsed.origin)) throw Error(label('pixi3dPreviewFailed'));
        previewUrl=parsed.href;
        previewOrigin=parsed.origin;
        tabBtn.disabled=false;
        channel=createPixi3dDialogChannel({
          origin:previewOrigin,
          timeoutMessage:label('pixi3dPreviewTimeout'),
          send:sendCmd,
          onReady:items=>{
            settings.disabled=$('px3-playback').disabled=false;
            const effectSel=$('px3-effect');
            effectSel.replaceChildren(...items.map(it=>{
              const o=document.createElement('option');o.value=it.id;o.textContent=`${it.name} (${it.duration.toFixed(1)}s)`;return o;
            }));
            effectSel.disabled=false;
            tabBtn.disabled=false;
            $('px3-fit').disabled=false;
            if(!exportError){message.className='';message.textContent='';}
          },
          onState:s=>{
            if(!scrubbing&&s.duration>0) {
              time.value=String(Math.min(1,s.time/s.duration));
              if(s.playing!==null&&playing!==s.playing) {
                playing=s.playing;
                play.textContent=tr(playing?'main.pause':'main.play');
              }
            }
            const gpuLabel=s.gpu==='webgpu'?'WebGPU':s.gpu==='webgl'?'WebGL 2':'';
            const gpuSel=$('px3-gpu');
            if(gpuSel&&s.gpu) gpuSel.value=s.gpu;
            summary.textContent=`${s.time.toFixed(2)} / ${s.duration.toFixed(2)} s${gpuLabel?' · '+gpuLabel:''}${s.fps?' · '+s.fps:''}`;
          },
          onError:text=>{
            if(exportError||cleaned) return;
            previewError=true;
            message.className='error';
            message.textContent=String(text).slice(0,300);
          }
        });
        frame.addEventListener('load',()=>{if(!ac.signal.aborted) channel?.start(frame.contentWindow);},{once:true});
        // Load the preview URL with explicit opt-in ?embed=1 on the isolated preview origin.
        const frameUrl=new URL(previewUrl);
        frameUrl.searchParams.set('embed','1');
        frame.src=frameUrl.href;
      } catch(e) {
        if(!ac.signal.aborted&&open()) {message.className='error';message.textContent=e.message;}
      }
    }
    save.onclick=()=>run('flipbook');
    saveUnity.onclick=()=>run('unity');
    for(const b of buttons) {
      b.insertAdjacentHTML('beforeend',icon('export',19));
      b.onclick=()=>{
        if(b.value==='live') return live.show();
        if(b.value==='movie') return moviePanel({project:p,view:mark,slots:shots(),modal,download});
        if(b.value==='pixi3d') return openPixi3DPanel();
        if(b.value==='card'||b.value==='bundle') {
          const panel=b.value==='card'?cardPanel:bundlePanel;
          return panel({project:p,view:mark,slots:shots(),modal,notice,download,
            renderCard:async(project,options,signal)=>(await post('export',{engine:'card',project,options},signal)).blob()});
        }
        if(!['flipbook','unity'].includes(b.value)) return run(b.value);
        const active=b.value==='unity'?unity:sheet;
        const show=active.hidden;
        unity.hidden=sheet.hidden=true;
        for(const item of buttons) if(item.hasAttribute('aria-expanded')) item.setAttribute('aria-expanded','false');
        if(show) {
          active.hidden=false;b.setAttribute('aria-expanded','true');
          active.scrollIntoView({block:'nearest'});
        }
      };
    }
  };
  return ()=>active==='external'?null:{provider:active,model:config.providers[active].model,label:labels[active]};
}
