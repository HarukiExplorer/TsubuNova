import {tr} from './i18n.mjs';
import {soundContext,soundJob,playbackBuffer} from './sound.mjs';
import {batchType,defaultStableModel,maxTakes,stableModels,takeWaves,validBatch} from './takes.mjs';
import {fileBudget} from './recording.mjs';
import {bindRuntime,runtimeMarkup} from './sfx-runtime.mjs';
import {auditionPlayer} from './sound-audition.mjs';
import {shelfMarkup,bindFavorites} from './sfx-favorites.mjs';
import {kitMarkup,bindKit} from './sfx-kit.mjs';
import {setupGuide} from './sfx-setup.mjs';

// Suggestions use only the mixer gesture. Never copy a project or layer
// name into a request. Artists can edit any example before generating.
export const soundExamples={
  thunder:'A lightning strike up close, a sharp electrical snap at the start followed by deep rolling thunder bouncing between distant cliffs.',
  ice:'A thick sheet of lake ice splitting under tension. Deep resonant crack, fine splinters skittering across the frozen surface.',
  glass:'A thin glass sphere breaking on polished stone. Bright brittle shatter, tiny shards bouncing outwards and settling.',
  stone:'A heavy boulder crushing dry rock. Hard impact first, loose gravel tumbling down in diminishing bursts.',
  steel:'Two forged steel blades meeting edge to edge, a hard metallic attack, two distinct overtones ringing into silence.',
  wood:'An old tree trunk snapping under sudden strain, a hollow knock and rough strands of bark tearing away.',
  impact:'A single close heavy impact, tight leather slap over a deep body thump with a short dry decay.',
  fireball:'A volatile ball of flame igniting with a hollow punch, then surging past in a blast of turbulent air and crackling embers.',
  nova:'A star bursting in a brilliant pulse, deep pressure wave opening into a wide shimmering trail of glassy particles.',
  explosion:'A single outdoor blast. Sudden hard report, deep chest impact, dusty rumble, small fragments pattering onto stone.',
  leaves:'A gust lifting a handful of dry autumn leaves, papery rustle drifting past the microphone and falling still.',
  water:'A heavy drop hitting a still pool, hollow underwater plunk, crown of spray and delicate droplets falling back.',
  rain:'Dense warm rain striking a canopy of broad leaves, individual close drops against a soft rain bed.',
  flame:'A torch flaring into life, rushing gas, uneven licking flames and a few sharp pops of burning wood.',
  embers:'Hot coals breaking apart, intimate sizzling, small irregular glowing sparks popping into the air.',
  rush:'A blade slicing fast through air next to the listener, a narrow rising whistle and a short cloth flutter.',
  flight:'A fast projectile flying overhead, approaching air pressure, a crisp Doppler pass and a receding hiss.',
  charge:'Power gathering in a sci-fi capacitor, low pulsing hum rising in pitch and intensity then cutting off sharply.',
  orbit:'A smooth, rotating ring of magnetic energy, gently undulating low hum with fine electric filaments circling around it.',
  sparkle:'A handful of tiny crystalline sparks bursting at different distances, airy delicate high ticks fading in a soft cascade.',
  wind:'A cold mountain gust whistling through a narrow stone archway, turbulent low air with a fine breathy edge.',
  swirl:'A vortex sucking air and dust into its center, tightening spiral of rushing air, sudden hollow release.',
  bloom:'An enchanted flower opening, soft breath swelling into a luminous spray of tiny glass-like chimes.',
  electric:'A high-voltage arc jumping between metal contacts. Jagged onset, sizzling irregular pulses, one final sharp snap.'
};
const label=key=>tr('sfx.'+key);
const $=id=>document.getElementById(id);
const capacity=maxTakes;
const name=take=>'TsubuNova-SFX-'+String(take.id).padStart(2,'0')+'-'+(take.model??take.provider);

export function soundGenerator({post,download,waveform}) {
  // Keep only the four original WAVs in memory. Decode the selected one
  // off the UI thread and link a copy only when the artist chooses it.
  const takes=[];
  let serial=0,localModel=defaultStableModel;
  return function open({kind,duration,layer,attach,attachKit,project,index,view,draw}) {
    const dialog=$('dialog'),mixer=$('mixer-panel'),title=$('dialog-title');
    const scroll=dialog.scrollTop;
    const root=document.createElement('div');
    root.id='sfx-panel';
    root.innerHTML=`
      <div class="sfx-top mix-row">
        <button id="sfx-back">‹ ${label('back')}</button>
        <span id="sfx-target"></span>
      </div>
      <div class="sfx-form">
        <div class="mix-row">
          <label for="sfx-provider">${label('provider')}</label>
          <select id="sfx-provider">
            <option value="stable">Stable Audio 3</option>
            <option value="elevenlabs">ElevenLabs SFX v3 · 48 kHz</option>
          </select>
          <span class="sfx-badge" id="sfx-route">${label('offline')}</span>
        </div>
        <div id="sfx-local">
          <div id="sfx-models" role="radiogroup" aria-label="${tr('api.model')}" aria-describedby="sfx-info">
            ${Object.entries(stableModels).map(([id,title])=>`
              <label><input type="radio" name="sfx-model" value="${id}" ${id===localModel?'checked':''}>
                <span>${title}</span></label>`).join('')}
          </div>
          <div class="hint" id="sfx-info"></div>
          ${runtimeMarkup()}
          <div class="hint" id="sfx-setup" hidden>${label('setup')}</div>
          <div id="sfx-steps" hidden></div>
        </div>
        <div id="sfx-cloud" hidden>
          <div class="hint">${label('cloudInfo')}</div>
          <div class="mix-row">
            <a href="https://github.com/HarukiExplorer/tsubunova/blob/main/docs/authoring.md#use-elevenlabs-sfx-v3" target="_blank" rel="noopener noreferrer">${label('cloudGuide')}</a>
            <div class="spacer"></div>
            <span id="sfx-key-status" role="status" aria-label="${label('keyStatus')}"></span>
          </div>
          <details id="sfx-credentials">
            <summary>${label('manage')}</summary>
            <div class="mix-row">
              <label for="sfx-key">ElevenLabs ${tr('api.key')}</label>
              <input id="sfx-key" type="password" maxlength="1024" autocomplete="off" spellcheck="false" autocapitalize="none">
            </div>
            <div class="mix-row">
              <button id="sfx-session">${tr('api.temporary')}</button>
              <button id="sfx-remember" hidden>${tr('api.save')}</button>
              <button id="sfx-clear" class="plain" hidden>${tr('api.remove')}</button>
            </div>
            <div class="hint" id="sfx-key-info"></div>
          </details>
          <div class="hint" id="sfx-key-notice" role="status"></div>
        </div>
        <div class="mix-row">
          <label for="sfx-prompt">${label('description')}</label>
          <div class="spacer"></div>
          <select id="sfx-examples" aria-label="${label('examples')}"></select>
        </div>
        <textarea id="sfx-prompt" maxlength="450" rows="4" autocomplete="off" spellcheck="false"></textarea>
        <div class="sfx-fields">
          <label>${label('seconds')}<input type="number" id="sfx-seconds" min=".5" max="30" step=".01" required></label>
          <label id="sfx-local-seed">${label('seed')}<input type="number" id="sfx-seed" min="0" max="2147483647" step="1" placeholder="${label('random')}"></label>
          <label id="sfx-influence-label" hidden>${label('influence')} (0–1)<input type="number" id="sfx-influence" min="0" max="1" step=".01" value="0.30" required aria-describedby="sfx-influence-help"></label>
        </div>
        <div id="sfx-batch-row">
          <div class="mix-row"><label for="sfx-batch">${label('batch')}</label>
            <select id="sfx-batch" aria-describedby="sfx-batch-help"></select></div>
          <div class="hint" id="sfx-batch-help"></div>
          <div class="hint" id="sfx-short" hidden>${label('shortTakes')}</div>
        </div>
        <div class="hint" id="sfx-influence-help" hidden>${label('influenceHint')}</div>
        <div class="mix-row">
          <button id="sfx-run" class="primary" disabled>${label('run')}</button>
          <button id="sfx-cancel" hidden>${tr('main.cancel')}</button>
        </div>
        <div role="status" id="sfx-message"></div>
        ${kitMarkup()}
      </div>
      <div class="sfx-shelf">
        <div class="mix-row">
          <strong>${label('takes')}</strong><small id="sfx-count"></small>
          <div class="spacer"></div><button id="sfx-remove" class="plain">${tr('ui.remove')}</button>
        </div>
        <div id="sfx-list" role="group" aria-label="${label('takes')}"></div>
        <div class="sfx-wave">
          <canvas id="sfx-peaks" width="960" height="220" aria-label="${label('preview')}"></canvas>
          <i id="sfx-cursor" hidden></i>
          <span id="sfx-empty">${label('empty')}</span>
        </div>
        <div class="mix-row">
          <button id="sfx-play"></button><button id="sfx-preview">${label('audition')}</button><small id="sfx-details"></small>
          <div class="spacer"></div><button id="sfx-reuse" class="plain">${label('reuse')}</button>
        </div>
        <label class="mix-check" title="${label('balanceHint')}">
          <input id="sfx-balance" type="checkbox" checked> ${label('balance')}
          <small id="sfx-level"></small>
        </label>
        <div id="sfx-stage" hidden>
          <canvas id="sfx-picture" width="768" height="432"></canvas>
          <div class="mix-row"><output id="sfx-elapsed"></output><div class="spacer"></div>
            <button id="sfx-end-preview">${label('stop')}</button></div>
        </div>
        <div id="sfx-text"></div>
        ${shelfMarkup()}
        <div class="hint">${label('keep')}</div>
        <div class="mix-row">
          <button id="sfx-save">${label('save')}</button>
          <button id="sfx-use" class="primary">${label('use')}</button>
        </div>
      </div>`;
    mixer.after(root);
    mixer.hidden=true;title.textContent=label('title');
    $('sfx-target').textContent=layer;
    dialog.scrollTop=0;
    const prompt=$('sfx-prompt'),examples=$('sfx-examples'),seconds=$('sfx-seconds'),seed=$('sfx-seed');
    const list=$('sfx-list'),play=$('sfx-play'),cursor=$('sfx-cursor'),message=$('sfx-message');
    const run=$('sfx-run'),check=$('sfx-check'),cancel=$('sfx-cancel'),use=$('sfx-use');
    const remove=$('sfx-remove'),reuse=$('sfx-reuse'),save=$('sfx-save'),back=$('sfx-back');
    const provider=$('sfx-provider'),influence=$('sfx-influence'),route=$('sfx-route');
    const models=root.querySelectorAll('#sfx-models input');
    const showSetup=setupGuide(root);
    const remote=()=>provider.value==='elevenlabs';
    const batch=$('sfx-batch'),help=$('sfx-batch-help');
    for(let i=1;i<=capacity;i++) batch.add(new Option(String(i),String(i)));
    batch.onchange=controls;
    const key=$('sfx-key'),credentials=$('sfx-credentials'),keyNotice=$('sfx-key-notice');
    const remember=$('sfx-remember'),session=$('sfx-session'),clear=$('sfx-clear');
    examples.add(new Option(label('examples'),''));
    for(const key of Object.keys(soundExamples)) examples.add(new Option(tr('mix.'+key),key));
    const suggest=key=>{prompt.value=soundExamples[key]+' Isolated sound effect, no music or voices.';};
    suggest(Object.hasOwn(soundExamples,kind)?kind:'impact');
    seconds.value=Math.max(.5,Math.min(30,duration)).toFixed(2);
    let account,local=false,job,linking=false,selected,clip,source,version=0;
    const alive=()=>dialog.open&&root.isConnected;
    function notice(text='',bad=false) {
      message.textContent=text;message.className=bad?'error':'';
    }
    const runtime=bindRuntime({root,request,model:()=>localModel,notice});
    const stage=auditionPlayer({project,view,draw,notice,alive,stopOther:stop});
    const randomSeed=()=>seed.value===''?crypto.getRandomValues(new Uint32Array(1))[0]>>>1:seed.valueAsNumber;
    const favorites=bindFavorites({root,current:()=>clip&&selected,copy,alive});
    const kit=bindKit({root,project,examples:soundExamples,request,notice,stop,copy,
      settings:()=>({model:localModel,seed:seed.validity.valid?randomSeed():NaN,...runtime.options()}),
      preview:stage.play,apply:group=>link(()=>attachKit(group))});
    function copy(item) {
      if(!item||job||linking||takes.length>=capacity) {notice(label('full'),true);return;}
      const {provider,prompt,seconds,bytes,seed,model,influence}=item;
      const take={id:++serial,provider,prompt,seconds,bytes,
        ...(provider==='stable'?{seed,model}:{influence})};
      takes.push(take);select(take);notice();
      list.scrollIntoView({block:'nearest'});
    }
    function controls() {
      const busy=!!job||linking;
      const cloud=remote(),typed=!!key.value.trim(),stored=account&&account.source!=='none';
      check.disabled=busy||!local;
      runtime.busy(check.disabled);
      const availableSlots=Math.max(1,capacity-takes.length);
      batch.disabled=busy||availableSlots<=1;
      for(const option of batch.options) option.disabled=Number(option.value)>availableSlots;
      if(Number(batch.value)>availableSlots) batch.value='1';
      $('sfx-short').hidden=cloud||!seconds.validity.valid||seconds.valueAsNumber>=3;
      const tooLong=!cloud&&seconds.validity.valid&&!validBatch(Number(batch.value),seconds.valueAsNumber);
      help.className=tooLong?'error':'hint';
      help.textContent=label(tooLong?'batchLimit':'batchHint');
      for(const field of [prompt,examples,seconds,seed,provider,influence,...models]) field.disabled=busy;
      key.disabled=busy||!account;
      session.disabled=remember.disabled=busy||!account||!typed;
      clear.disabled=busy||!account;
      $('sfx-key-status').textContent=typed?tr('api.unsaved'):!account?'':account.locked?tr('api.need'):
        tr({env:'api.envSet',session:'api.temporarySet',windows:'api.savedSet',none:'api.none'}[account.source]);
      const available=cloud?stored&&!account.locked&&!typed:local;
      run.disabled=busy||tooLong||!available||takes.length>=capacity||!prompt.value.trim()||
        !seconds.validity.valid||!(cloud?influence:seed).validity.valid;
      remove.disabled=reuse.disabled=!selected||busy;
      save.disabled=!selected;
      use.disabled=!clip||busy;
      $('sfx-preview').disabled=use.disabled;
      favorites(busy,takes.length>=capacity);
      kit({disabled:busy,cloud,available:local,filled:takes.length>=capacity});
      back.disabled=linking;
      play.disabled=!clip;
      play.textContent=source?label('stop'):tr('main.play');
      for(const node of list.children) node.disabled=linking;
      cancel.hidden=!job||!['diagnose','check','generate','events'].includes(job.action);
    }
    for(const field of [prompt,seconds,seed,influence]) field.oninput=controls;
    key.oninput=()=>{keyNotice.className='hint';keyNotice.textContent=label('unverified');controls();};
    examples.onchange=()=>{
      if(examples.value) suggest(examples.value);
      examples.value='';controls();
    };

    function stop() {
      stage.stop();
      if(!source) return;
      const {node,gain}=source,t=gain.context.currentTime;
      source=null;
      gain.gain.cancelScheduledValues(t);gain.gain.setValueAtTime(gain.gain.value,t);
      gain.gain.linearRampToValueAtTime(0,t+.012);
      node.stop(t+.015);
      cursor.hidden=true;controls();
    }
    const balance=$('sfx-balance');
    balance.onchange=stop;
    $('sfx-preview').onclick=()=>stage.play([{index,bytes:selected.bytes}]);
    play.onclick=async()=>{
      stage.stop();
      if(source) return stop();
      const current=clip;
      try {
        const ctx=soundContext();
        await ctx.resume();
        if(!alive()||document.hidden||current!==clip||source) return;
        const node=ctx.createBufferSource();
        node.buffer=playbackBuffer(ctx,clip);
        const start=ctx.currentTime,gain=ctx.createGain();
        gain.gain.setValueAtTime(0,start);
        const volume=balance.checked?clip.preview.matched:clip.preview.raw;
        gain.gain.linearRampToValueAtTime(volume,start+.003);
        gain.gain.setValueAtTime(volume,start+Math.max(.003,node.buffer.duration-.012));
        gain.gain.linearRampToValueAtTime(0,start+node.buffer.duration);
        node.connect(gain);gain.connect(ctx.destination);
        node.onended=()=>{
          node.disconnect();gain.disconnect();
          if(source?.node===node) {source=null;cursor.hidden=true;if(alive()) controls();}
        };
        node.start(start);source={node,gain};cursor.hidden=false;controls();
        function frame() {
          if(source?.node!==node) return;
          cursor.style.left=Math.min(100,(ctx.currentTime-start)/node.buffer.duration*100)+'%';
          requestAnimationFrame(frame);
        }
        frame();
      } catch {if(alive()) notice(tr('sound.error'),true);}
    };
    function renderList() {
      list.replaceChildren();
      $('sfx-count').textContent=takes.length+' / '+capacity;
      for(const item of takes) {
        const b=document.createElement('button');
        b.textContent=tr('mix.take')+' '+item.id;
        const model=document.createElement('small');
        model.textContent=item.provider==='elevenlabs'?'ElevenLabs':stableModels[item.model];
        b.append(model);
        b.title=item.prompt;
        b.setAttribute('aria-pressed',item===selected);
        b.onclick=()=>select(item);
        list.append(b);
      }
    }
    async function select(item) {
      stop();selected=item;clip=null;
      const token=++version;
      renderList();controls();
      $('sfx-empty').hidden=!!item;
      const setting=item?.provider==='elevenlabs'?'ElevenLabs · '+label('influence')+' '+item.influence:label('seed')+' '+item?.seed;
      $('sfx-details').textContent=item?item.seconds.toFixed(2)+' s · '+setting:'';
      $('sfx-text').textContent=item?.prompt??'';
      $('sfx-level').textContent='';
      waveform($('sfx-peaks'),{channels:[]});
      if(!item) return;
      try {
        const decoded=await soundJob('preview',null,{bytes:item.bytes.slice()});
        if(!alive()||token!==version) return;
        clip=decoded;
        const db=decoded.preview.level;
        if(Number.isFinite(db)) $('sfx-level').textContent=db.toFixed(1)+' LUFS';
        const [left,right=left]=clip.channels;
        waveform($('sfx-peaks'),{channels:[left,right]});controls();
      } catch(e) {if(alive()&&token===version) notice(e.message,true);}
    }
    reuse.onclick=()=>{
      prompt.value=selected.prompt;seconds.value=selected.seconds;
      if(selected.provider==='stable') chooseModel(selected.model);
      if(provider.value!==selected.provider) {
        provider.value=selected.provider;switchProvider();
      }
      if(remote()) influence.value=selected.influence;
      else {seed.value=selected.seed;batch.value='1';}
      controls();prompt.focus();
    };
    remove.onclick=()=>{
      if(!confirm(label('delete'))) return;
      takes.splice(takes.indexOf(selected),1);
      select(takes.at(-1));notice();
    };
    save.onclick=()=>download(new Blob([selected.bytes],{type:'audio/wav'}),'.wav',name(selected));
    use.onclick=()=>{if(clip) link(()=>attach(selected.bytes.slice(),name(selected)+'.wav'));};
    async function link(commit) {
      if(linking||job) return;
      stop();linking=true;controls();notice(tr('sound.linking'));
      try {
        await commit();
        if(alive()) close();
      } catch(e) {if(alive()) notice(e.message,true);}
      finally {linking=false;if(alive()) controls();}
    }
    async function request(action,input,progress,done) {
      if(job||linking) return;
      const controller=new AbortController();
      job={controller,action};controls();notice(progress);
      try {
        const response=await post('sfx/'+action,input,controller.signal);
        const generated=action==='generate'||action==='events';
        const result=generated?new Uint8Array(await response.arrayBuffer()):await response.json();
        if(!alive()||controller.signal.aborted) return;
        if(input.provider==='stable'&&['check','generate','events'].includes(action))
          runtime.update(input.keep?{loaded:input.model,until:Date.now()+120000}:{});
        if(generated) {
          const count=input.events?.length??input.count;
          const type=count?batchType:'audio/wav';
          if(response.headers.get('content-type')!==type||result.length<44||result.length>fileBudget)
            throw Error(label('audioError'));
          const waves=count?takeWaves(result,count):[result];
          if(!waves||(!input.events&&waves.length+takes.length>capacity)) throw Error(label('audioError'));
          done(waves);
        } else done(result);
      } catch(e) {
        if(input.provider==='stable'&&['check','generate','events'].includes(action)) runtime.update();
        if(alive()&&!controller.signal.aborted) {
          const error=e instanceof TypeError?tr('api.server'):e.message;
          if(remote()&&action!=='generate') {
            keyNotice.className='error';keyNotice.textContent=error;notice();
          } else notice(error,true);
        }
      } finally {job=null;if(alive()) controls();}
    }
    function showAccount(status) {
      key.value='';account=status;
      key.placeholder=tr(account.source==='none'?'api.paste':'api.replace');
      remember.hidden=!account.canRemember;
      clear.hidden=!account.locked&&!['windows','session'].includes(account.source);
      credentials.open=account.locked||account.source==='none';
      $('sfx-key-info').textContent=account.canRemember?tr('api.saveHint'):tr('api.temporarySet');
      keyNotice.className=account.locked?'error':'hint';
      keyNotice.textContent=account.locked?tr('api.locked'):label('unverified');
      notice(takes.length>=capacity?label('full'):'');
    }
    function changeKey(action,payload) {
      keyNotice.className='hint';keyNotice.textContent=tr('api.saving');
      request(action,{provider:'elevenlabs',...payload},'',status=>{
        showAccount(status);
        keyNotice.textContent=label('changed')+' '+label('unverified');
      });
    }
    session.onclick=()=>changeKey('settings',{key:key.value.trim(),remember:false});
    remember.onclick=()=>changeKey('settings',{key:key.value.trim(),remember:true});
    clear.onclick=()=>{if(confirm(label('removeKey'))) changeKey('clear',{});};
    function chooseModel(id) {
      localModel=id;
      for(const radio of models) radio.checked=radio.value===id;
      $('sfx-info').textContent=label(id==='medium'?'mediumInfo':'info');
      showSetup(id);runtime.reset();
      notice(takes.length>=capacity?label('full'):'');
    }
    for(const radio of models) radio.onchange=()=>chooseModel(radio.value);
    chooseModel(localModel);
    function switchProvider() {
      const cloud=remote();
      key.value='';keyNotice.textContent='';account=null;
      $('sfx-local').hidden=$('sfx-local-seed').hidden=$('sfx-batch-row').hidden=cloud;
      $('sfx-cloud').hidden=$('sfx-influence-label').hidden=$('sfx-influence-help').hidden=!cloud;
      run.textContent=label(cloud?'cloudRun':'run');
      route.textContent=label(cloud?'cloud':'offline');
      route.classList.toggle('cloud',cloud);
      notice(takes.length>=capacity?label('full'):'');
      if(cloud) {
        credentials.open=false;keyNotice.className='hint';keyNotice.textContent=label('reading');
        request('status',{provider:'elevenlabs'},'',showAccount);
      }
      controls();
    }
    provider.onchange=switchProvider;
    cancel.onclick=()=>{
      job?.controller.abort();notice(label(remote()?'cloudCancel':'cancelled'));
    };
    check.onclick=()=>{
      const model=stableModels[localModel];
      request('check',{provider:'stable',model:localModel,...runtime.options()},tr('sfx.checking',{model}),
        ()=>notice(tr('sfx.ready',{model})));
    };
    run.onclick=()=>{
      if(run.disabled) return;
      const input={provider:provider.value,prompt:prompt.value.trim(),seconds:seconds.valueAsNumber};
      if(remote()) {
        keyNotice.textContent=label('unverified');
        input.influence=influence.valueAsNumber;
      }
      else {
        input.model=localModel;
        Object.assign(input,runtime.options());
        input.seed=randomSeed();
        if(Number(batch.value)>1) input.count=Number(batch.value);
      }
      const progress=remote()?label('cloudRunning'):
        tr(input.count?'sfx.batchRun':'sfx.running',{count:input.count,model:stableModels[localModel]});
      request('generate',input,progress,waves=>{
        if(remote()) keyNotice.textContent=label('cloudOk');
        const {count,...settings}=input;
        delete settings.keep;
        const index=takes.length;
        for(const [i,wave] of waves.entries()) {
          const item={...settings,bytes:count?wave.slice():wave,id:++serial};
          if(count) item.seed=(settings.seed+i)%2147483648;
          takes.push(item);
        }
        select(takes[index]);
        notice(takes.length>=capacity?label('full'):'');
        list.scrollIntoView({block:'nearest'});
      });
    };
    function close() {
      job?.controller.abort();key.value='';runtime.close();stop();
      document.removeEventListener('visibilitychange',visibility);
      dialog.removeEventListener('cancel',escape);
      dialog.removeEventListener('close',close);
      root.remove();mixer.hidden=false;
      if(mixer.isConnected) {
        title.textContent=tr('mix.title');
        if(dialog.open) {dialog.scrollTop=scroll;$('mix-generate').focus({preventScroll:true});}
      }
    }
    const escape=e=>{e.preventDefault();if(!linking) close();};
    const visibility=()=>{if(document.hidden) stop();};
    back.onclick=close;
    dialog.addEventListener('cancel',escape);
    dialog.addEventListener('close',close);
    document.addEventListener('visibilitychange',visibility);
    select(takes.at(-1));
    back.focus({preventScroll:true});
    request('status',{},'',status=>{
      runtime.update(status);local=status.local;$('sfx-setup').hidden=local;
      notice(takes.length>=capacity?label('full'):'');
    });
  };
}
