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
        <div class="pixi3d-entry">
          <button type="button" id="pixi3d-preview">${icon('eye',18)}<span>${tr('export.pixi3dPreview')}</span></button>
          <button class="target" value="pixi3d"><span class="engine-icon">JS</span>
            <span><strong>PixiJS 3D</strong><small>${tr('export.pixi3d')}</small></span></button>
        </div>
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
    const previewPixi3d=$('pixi3d-preview');
    const sheet=$('flip-options'),info=$('export-info'),save=$('flip-download');
    const unity=$('unity-options'),pipeline=$('unity-pipeline'),saveUnity=$('unity-download');
    const levels=$('export-levels'),levelNote=$('export-detail-note');
    levelNote.textContent=tr('detail.install',{id:levelId(p,'low')});
    const estimate=$('export-plan'),plan=$('plan-content');
    function measure() {if(estimate.open) exportSummary(plan,p,levels.checked);}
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
    const checker=bindCompatibility({project:p,pipeline,sound,update,run,dialog,busy:()=>!!request});
    $('game-sound').oninput=()=>{issue.textContent='';checker.refresh();};
    levels.addEventListener('change',checker.refresh);
    changes.onchange=checker.refresh;
    const controls=[...checker.controls,...sound.controls,...buttons,previewPixi3d,wipe,save,saveUnity,pipeline,levels,base,reset,changes,...sheet.querySelectorAll('input,select')];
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
    async function preview() {
      if(request||!previewPixi3d.isConnected) return;
      // Open the tab synchronously inside the click gesture so popup blockers allow it.
      const win=window.open('about:blank','_blank');
      request=new AbortController();
      const {signal}=request;
      issue.textContent='';
      for(const item of controls) item.disabled=true;
      $('export-state').hidden=false;
      $('export-progress').textContent=tr('export.pixi3dPreviewWorking');
      try {
        const res=await post('pixi3d-preview',{engine:'pixi3d',project:p},signal);
        const {url}=await res.json();
        if(signal.aborted||!issue.isConnected){win?.close();return;}
        if(win){win.location.href=url;win.opener=null;}
        else notice(tr('export.pixi3dPopupBlocked'),6000);
      } catch(e) {
        win?.close();
        if(issue.isConnected) issue.textContent=signal.aborted?tr('export.cancelled'):e.message;
      } finally {
        request=null;
        if(issue.isConnected) {
          $('export-state').hidden=true;
          for(const item of controls) item.disabled=false;
          wipe.disabled=!stored||checking;
          changeBase();detail();checker.refresh();
        }
      }
    }
    previewPixi3d.onclick=preview;
    save.onclick=()=>run('flipbook');
    saveUnity.onclick=()=>run('unity');
    for(const b of buttons) {
      b.insertAdjacentHTML('beforeend',icon('export',19));
      b.onclick=()=>{
        if(b.value==='live') return live.show();
        if(b.value==='movie') return moviePanel({project:p,view:mark,slots:shots(),modal,download});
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
