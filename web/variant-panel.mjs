import {tr} from './i18n.mjs';
import {camera,kernel,createRenderer} from './renderer.mjs';
import {previewStep} from './timing.mjs';
import {detailLevels} from './detail.mjs';
import {bindDetailPanel,detailControls} from './detail-panel.mjs';
import {serializeProject} from './project.mjs';
import {themes,dimensions,variationTime,variations} from './variations.mjs';
import {members} from './editing.mjs';
import {targetName} from './part-reuse.mjs';
import {icon} from './icons.mjs';

const $=id=>document.getElementById(id);

export function bindVariations({bytes,modal,el,button,current,apply,notice,measure}) {
  let simulation,render,surface;
  $('variations').onclick=async()=>{
    const {project:original,view,time}=current();
    const cameraView={...view};
    const initial=serializeProject(original);
    let source=original,chosen=0,at=variationTime(original,time),playing=false,held=false;
    let results=[],work=[],dirty=true,anchor,previous=performance.now(),generation=0;
    modal(tr('variants.title'),`
      <div id="variant-panel">
        <div class="variant-left">
          <div class="variant-tabs">
            <button id="var-looks" aria-pressed="true">${tr('detail.looks')}</button>
            <button id="var-levels" aria-pressed="false">${tr('detail.levels')}</button>
          </div>
          <div class="variant-tools">
            <label>${tr('variants.seed')}<input id="var-seed" type="number" min="0" max="999999" step="1"></label>
            <button id="var-shuffle" class="quiet">${icon('stars',15)}${tr('variants.shuffle')}</button>
            <label>${tr('variants.amount')}<input id="var-amount" type="range" min="5" max="100" value="85" step="5">
              <output id="var-percent">85%</output></label>
          </div>
          <div id="var-grid" aria-label="${tr('variants.title')}"></div>
          <div id="var-switches"></div>
          <details id="var-hold"><summary>${tr('variants.fixed')}</summary><div id="var-groups"></div></details>
        </div>
        <div class="variant-right">
          <div class="variant-heading"><strong id="var-title"></strong><button id="var-original" class="quiet" aria-pressed="false">${tr('variants.original')}</button></div>
          <canvas id="var-view" width="640" height="360" aria-label="${tr('parts.preview')}" tabindex="0"></canvas>
          <div class="variant-scrub">
            <button id="var-play" class="plain"></button>
            <input id="var-time" type="range" min="0" step=".005" aria-label="${tr('ui.scrub')}">
            <output id="var-seconds"></output>
          </div>
          ${detailControls(!!measure)}
          <p id="var-help">${tr('variants.hint')}</p>
          <div id="var-status" role="status"></div>
          <div class="variant-actions">
            <button id="var-reset" class="plain">${icon('undo',14)}${tr('variants.reset')}</button>
            <button id="var-derive">${tr('variants.derive')}</button>
          </div>
        </div>
        <div class="variant-foot"><span id="var-note">${tr('variants.note')}</span>
          <button id="var-cancel">${tr('main.cancel')}</button>
          <button id="var-apply" class="primary">${icon('check',15)}${tr('parts.apply')}</button>
        </div>
      </div>`);
    const dialog=$('dialog'),root=$('variant-panel'),active=()=>root.isConnected&&dialog.open;
    const grid=$('var-grid'),stage=$('var-view'),seek=$('var-time'),play=$('var-play');
    const commit=$('var-apply'),derive=$('var-derive'),status=$('var-status');
    const seed=$('var-seed'),amount=$('var-amount'),baseline=$('var-original');
    const ctx=stage.getContext('2d',{alpha:false});
    seed.value=original.seed;seek.max=original.duration;seek.value=at;
    $('var-cancel').onclick=()=>dialog.close();
    try {
      surface??=el('canvas');
      simulation??=await kernel(bytes);
      if(!active()) return;
      render??=createRenderer(surface,simulation);
      render.prepare(original);
    } catch(e) {if(active()) {dialog.close();notice(e.message);}return;}
    function check(root,name,checked) {
      const box=el('input'),label=el('label');box.type='checkbox';box.checked=checked;
      box.onchange=regenerate;
      label.append(box,document.createTextNode(name));root.append(label);return box;
    }
    const switches=dimensions.map(k=>check($('var-switches'),tr('variants.'+k),true));
    const groups=[];
    for(let i=0;i<original.layers.length;i++) {
      const indices=members(original,i);
      if(indices[0]!==i) continue;
      const fixed=indices.every(k=>original.layers[k].locked);
      const box=check($('var-groups'),(i+1)+' · '+targetName(original,i),fixed);
      box.disabled=fixed;groups.push({box,indices});
    }
    let quality=false,canvases=[];
    const detail=bindDetailPanel({el,original,measure,active,refresh:()=>{dirty=true;}});
    const title=i=>quality?tr('detail.'+detail.ids[i]):tr('variants.'+themes[i][0]);
    function createTile(i) {
      const card=button('',()=>{chosen=i;held=false;select();},'var-card');
      const tile=el('canvas'),caption=el('span','',title(i));
      tile.width=272;tile.height=153;
      if(quality) card.dataset.level=detail.ids[i];
      for(const color of quality?[]:themes[i].slice(1,3)) {
        const swatch=el('i');swatch.style.background=color;caption.append(swatch);
      }
      card.append(tile,caption);grid.append(card);
      return tile;
    }
    function mode(on) {
      const labels=on?detail.ids:themes;
      quality=on;chosen=on?2:0;
      root.classList.toggle('levels',on);
      $('var-looks').setAttribute('aria-pressed',String(!on));
      $('var-levels').setAttribute('aria-pressed',String(on));
      $('var-note').textContent=tr(on?'detail.note':'variants.note');
      $('var-help').textContent=tr(on?'detail.help':'variants.hint');
      grid.setAttribute('aria-label',tr(on?'detail.levels':'variants.title'));
      grid.replaceChildren();
      canvases=labels.map((_,i)=>createTile(i));
      regenerate();
    }
    $('var-looks').onclick=()=>mode(false);
    $('var-levels').onclick=()=>mode(true);
    function fail(error) {
      status.textContent=error.message;status.className='error';
      commit.disabled=derive.disabled=true;
    }
    function select() {
      const entry=results[chosen];
      baseline.disabled=!results.length;
      baseline.setAttribute('aria-pressed',held);
      for(const [i,canvas] of canvases.entries()) {
        const b=canvas.parentNode;
        b.setAttribute('aria-pressed',i===chosen&&!held);
        b.disabled=!results[i]?.project;
        b.title=results[i]?.error??title(i);
        if(quality&&results[i]) detail.annotate(b,results[i]);
      }
      $('var-title').textContent=held?tr('variants.original'):title(chosen);
      $('var-reset').disabled=source===original;
      derive.disabled=held||!entry?.changed;
      commit.disabled=held||!entry?.project||serializeProject(entry.project)===initial;
      status.className='';
      status.textContent=entry?.error??(!entry?.changed?tr('variants.unchanged'):
        tr('variants.round',{n:generation+1}));
      if(quality) detail.describe(held?results[0]:entry,status,held);
      dirty=true;
    }
    function refreshTiles() {
      work=results.map((entry,i)=>({entry,i,time:at,view:{...cameraView}}));
      for(const canvas of canvases) canvas.getContext('2d').clearRect(0,0,canvas.width,canvas.height);
    }
    function regenerate() {
      $('var-percent').textContent=amount.value+'%';
      const indices=groups.flatMap(({box,indices})=>box.checked?[]:indices.filter(i=>!original.layers[i].locked));
      try {
        results=quality?detailLevels(original):variations(source,{indices,seed:seed.valueAsNumber,amount:+amount.value/100,
          change:dimensions.filter((_,i)=>switches[i].checked)});
        if(!results[chosen]?.project) chosen=Math.max(0,results.findIndex(r=>r.project));
        held=false;select();refreshTiles();
      } catch(e) {held=false;results=[];select();refreshTiles();fail(e);}
    }
    function shuffle() {
      seed.value=(Math.imul(+seed.value,1664525)+1013904223>>>0)%1000000;regenerate();
    }
    seed.oninput=amount.oninput=regenerate;
    $('var-shuffle').onclick=shuffle;
    baseline.onclick=()=>{held=!held;select();};
    $('var-reset').onclick=()=>{source=original;generation=0;seed.value=original.seed;regenerate();};
    derive.onclick=()=>{
      if(!results[chosen]?.project||derive.disabled) return;
      source=results[chosen].project;generation++;shuffle();
    };
    function playback() {
      play.innerHTML=icon(playing?'pause':'play',16);
      play.title=tr(playing?'main.pause':'main.play');
      play.setAttribute('aria-label',play.title);
    }
    play.onclick=()=>{playing=!playing;playback();if(!playing) refreshTiles();};
    seek.oninput=()=>{playing=false;at=+seek.value;playback();dirty=true;refreshTiles();};
    function orbit(yaw,pitch) {
      if(playing) {playing=false;playback();}
      cameraView.yaw=yaw%(2*Math.PI);cameraView.pitch=Math.max(-1.57,Math.min(1.57,pitch));dirty=true;
    }
    stage.onpointerdown=e=>{
      stage.setPointerCapture(e.pointerId);
      anchor=[e.clientX,e.clientY,cameraView.yaw,cameraView.pitch];
    };
    stage.onpointermove=e=>{
      if(anchor) orbit(anchor[2]+(anchor[0]-e.clientX)*.014,anchor[3]+(e.clientY-anchor[1])*.014);
    };
    stage.onlostpointercapture=()=>{anchor=null;refreshTiles();};
    stage.onkeydown=e=>{
      const d={ArrowLeft:[-.13,0],ArrowRight:[.13,0],ArrowUp:[0,-.13],ArrowDown:[0,.13]}[e.key];
      if(d) {e.preventDefault();orbit(cameraView.yaw+d[0],cameraView.pitch+d[1]);refreshTiles();}
    };
    commit.onclick=()=>{
      if(!results[chosen]?.project||commit.disabled) return;
      try {apply(results[chosen].project,original,cameraView,at);dialog.close();}
      catch(e) {fail(e);}
    };
    function paint(p,shot,time,context) {
      const {width:w,height:h}=context.canvas;
      const cam=camera(shot,p,w,h);
      simulation.set(p);
      render(render.sample(p.seed,time,cam),cam,w,h,false);
      context.drawImage(surface,0,0,w,h);
    }
    function frame(now) {
      if(!active()) return;
      try {
        if(playing&&now-previous>=1000/30) {
          at=(at+previewStep(now,previous))%original.duration;
          previous=now;dirty=true;
        } else if(!playing) previous=now;
        if(work.length&&!anchor) {
          const {entry,i,time,view}=work.shift();
          if(entry.project) paint(entry.project,view,time,canvases[i].getContext('2d'));
        }
        if(dirty) {
          dirty=false;
          paint(held?original:results[chosen]?.project??source,cameraView,at,ctx);
          if(quality&&!held&&chosen) detail.wipe(ctx,()=>paint(original,cameraView,at,ctx));
          seek.value=at;$('var-seconds').textContent=at.toFixed(2)+' s';
        }
      } catch(e) {work=[];playing=false;playback();fail(e);}
      requestAnimationFrame(frame);
    }
    playback();mode(false);
    detail.onmeasure=()=>{if(active()&&quality) select();};
    requestAnimationFrame(frame);
  };
}
