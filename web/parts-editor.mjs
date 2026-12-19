import {tr,language} from './i18n.mjs';
import {parts,partAtlas,partControls,composeParts,matchingParts,localPart,partById} from './parts.mjs';
import {camera,kernel,createRenderer} from './renderer.mjs';
import {icon} from './icons.mjs';
import {previewStep} from './timing.mjs';
import {members} from './editing.mjs';
import {targetName,extractPart,importPart,readParts,writeParts,shelfKey,shelfLimit} from './part-reuse.mjs';
import {serializeProject} from './project.mjs';

const $=id=>document.getElementById(id);

export function bindParts({bytes,audition,bindSound,modal,button,el,current,selection,apply,notice,download}) {
  // One lazily allocated renderer shared between openings. The draft never
  // writes to the editor, undo history or MCP workspace before Apply.
  let canvas,simulation,render;
  $('parts').onclick=()=>open();
  return open;
  async function open(savedId) {
    const dialog=$('dialog');
    const base=current();
    const stack=[],custom=new Map(),thumbnails=[];
    const label=id=>custom.get(id)?.name??tr('part.'+id);
    const metadata=id=>custom.get(id)??partById(id);
    let entries=[],snapshot,storageError=false,dragged,bundle=false;
    try {
      snapshot=localStorage.getItem(shelfKey);
      entries=readParts(snapshot);
      for(const entry of entries) custom.set(entry.id,localPart(entry.id,entry.project));
    } catch {storageError=true;}
    let selected=-1,mode='append',group='all',candidate;
    let at=.64,playing=true,yaw=.48,pitch=.3,anchor,dirty=true;
    modal(tr('parts.title'),`
      <div id="parts-editor">
        <div class="parts-gallery">
          <div class="parts-tools">
            <label class="select parts-category"><select id="parts-filters" aria-label="${tr('parts.category')}"></select></label>
            <label class="parts-search">${icon('search',15)}<input id="part-search" type="search" autocomplete="off" placeholder="${tr('parts.search')}" aria-label="${tr('parts.search')}"></label>
            <button id="parts-saved" class="plain" aria-pressed="false" title="${tr('parts.favorites')}">${icon('favorite',16)}${tr('parts.favorites')}</button>
          </div>
          <div class="reuse-tools">
            <label class="select"><select id="reuse-target" aria-label="${tr('reuse.target')}"></select></label>
            <button id="reuse-adjust" class="plain">${icon('control',15)}${tr('reuse.adjust')}</button>
            <button id="reuse-save" class="plain">${icon('save',15)}${tr('reuse.save')}</button>
            <button id="reuse-mine" class="plain" aria-pressed="false"></button>
          </div>
          <div id="reuse-form" hidden>
            <input maxlength="48" id="reuse-name" aria-label="${tr('reuse.name')}">
            <button id="reuse-confirm" class="primary">${tr('reuse.confirm')}</button>
            <button id="reuse-back" class="plain">${tr('main.cancel')}</button>
          </div>
          <div id="reuse-info" hidden>
            <span>${tr('reuse.hint')}</span>
            <button id="reuse-import" class="plain">${icon('open',15)}${tr('reuse.import')}</button>
            <input type="file" accept=".json" id="reuse-file" hidden>
          </div>
          <div id="reuse-status" role="status" hidden></div>
          <div id="parts-tiles"></div>
          <div id="parts-no-match" hidden>${tr('parts.empty')}</div>
        </div>
        <div class="parts-work">
          <div id="parts-mode"></div>
          <div id="parts-preview"><div id="parts-placeholder">${icon('pieces',28)}${tr('parts.choose')}</div>
            <div class="parts-playback">
              <button id="parts-play" class="plain"></button>
              <button id="parts-sound" class="plain se-button" aria-pressed="false"></button>
              <input id="parts-time" type="range" min="0" step=".005" aria-label="${tr('ui.scrub')}">
              <output id="parts-seconds"></output>
            </div>
          </div>
          <div class="parts-caption">${tr('parts.stack')} <small id="parts-number"></small>
            <button id="reuse-stack" class="plain" hidden>${icon('save',13)}${tr('reuse.bundle')}</button>
          </div>
          <div id="parts-stack"></div>
          <div id="parts-controls"></div>
        </div>
        <div class="parts-foot">
          <div><div id="parts-status" role="status"></div><div id="parts-tip">${tr('parts.description')}</div><div id="parts-sound-error" class="error" role="alert"></div></div>
          <button id="parts-cancel">${tr('main.cancel')}</button>
          <button id="parts-apply" class="primary" disabled>${icon('check',16)}${tr('parts.apply')}</button>
        </div>
      </div>`);
    const root=$('parts-editor'),active=()=>dialog.open&&root.isConnected;
    const gallery=$('parts-tiles'),list=$('parts-stack'),status=$('parts-status');
    const filters=$('parts-filters'),modeBar=$('parts-mode'),search=$('part-search');
    const commit=$('parts-apply'),seek=$('parts-time'),play=$('parts-play');
    const controls=$('parts-controls'),target=$('reuse-target');
    const form=$('reuse-form'),inputName=$('reuse-name'),message=$('reuse-status');
    const groups=base.layers.map((_,i)=>members(base,i)[0]);
    for(const i of new Set(groups)) {
      const opt=el('option','',(i+1)+' · '+targetName(base,i));
      opt.value=i;target.append(opt);
    }
    target.value=groups[selection()];
    target.title=tr('reuse.target');
    const tell=(text='',error=false)=>{
      message.hidden=!text;message.textContent=text;message.className=error?'error':'';
    };
    if(storageError) tell(tr('reuse.storage'),true);
    target.onchange=()=>{form.hidden=true;update();};
    $('parts-cancel').onclick=()=>dialog.close();
    function fail(e) {
      candidate=null;commit.disabled=true;
      status.className='error';status.textContent=e.message;
      $('parts-tip').hidden=true;
      showPlayer();
    }
    try {
      canvas??=el('canvas');
      simulation??=await kernel(bytes);
      if(!active()) return;
      render??=createRenderer(canvas,simulation);
    } catch(e) {
      dialog.close();notice(tr('main.init',{error:e.message}));return;
    }
    canvas.tabIndex=0;
    canvas.setAttribute('aria-label',tr('parts.preview'));
    canvas.title=tr('parts.preview');
    $('parts-preview').prepend(canvas);
    function showPlayer() {
      $('parts-placeholder').hidden=!!candidate;
      seek.parentNode.hidden=canvas.hidden=!candidate;
      play.innerHTML=icon(playing?'pause':'play',16);
      play.title=tr(playing?'main.pause':'main.play');
      play.setAttribute('aria-label',play.title);
    }
    function update(jump=false) {
      try {
        const fresh=mode==='new';
        const p=stack.length?composeParts(stack,{grouped:true,custom,base:fresh?undefined:base,
          name:fresh?tr('parts.newTitle'):undefined,replaceIndex:mode==='replace'?+target.value:undefined}):fresh?null:base;
        if(p) {
          render.prepare(p);
          simulation.set(p);
          seek.max=p.duration;
          const item=stack[selected];
          if(jump&&item) at=(item.start??0)+metadata(item.id).at/(item.speed??1);
          at=Math.min(at,p.duration-.005);
        }
        candidate=p;
        dirty=true;
        commit.disabled=!stack.length;
        status.className='';
        status.textContent=p?tr('parts.summary',{layers:p.layers.length,
          count:p.layers.reduce((n,l)=>l.enabled?n+l.count:n,0).toLocaleString(language()),
          seconds:+p.duration.toFixed(2)}):'';
        $('parts-tip').hidden=false;
        root.classList.toggle('replacing',mode==='replace');
        $('parts-tip').textContent=mode==='replace'?tr('reuse.replacing',{name:targetName(base,+target.value)}):tr('parts.description');
        commit.lastChild.textContent=tr(mode==='replace'?'reuse.replace':'parts.apply');
        showPlayer();
      } catch(e) {fail(e);}
    }
    function showSelection() {
      list.replaceChildren();
      $('parts-number').textContent=stack.length;
      $('reuse-stack').hidden=!stack.length;
      if(bundle&&!stack.length) form.hidden=true;
      for(const tile of gallery.children) {
        const n=stack.filter(s=>s.id===tile.dataset.part).length;
        const add=tile.firstChild;
        add.classList.toggle('in-stack',n>0);
        add.lastChild.textContent=n||'+';
      }
      if(!stack.length) list.append(el('div','parts-invite',tr('parts.choose')));
      for(const [i,item] of stack.entries()) {
        const row=el('div','part-row');
        row.classList.toggle('selected',selected===i);
        const title=button(label(item.id),()=>{selected=i;showSelection();update(true);},'plain part-label');
        const color=el('i');color.style.background=metadata(item.id).color;
        title.prepend(color);title.title=label(item.id);
        title.setAttribute('aria-pressed',i===selected);
        row.append(title);
        for(const [action,sign] of [['prev',-1],['next',1],['remove',0]]) {
          const b=button('',()=>{
            stack.splice(i,1);
            if(sign) stack.splice(i+sign,0,item);
            selected=sign?i+sign:Math.min(i,stack.length-1);
            showSelection();update();
          },'plain '+action,sign?'down':'close');
          b.title=tr('parts.'+action,{part:label(item.id)});
          b.setAttribute('aria-label',b.title);
          b.disabled=i+sign<0||i+sign>=stack.length;
          row.append(b);
        }
        row.ondragover=e=>{if(dragged) {e.preventDefault();row.classList.add('drop-target');}};
        row.ondragleave=()=>row.classList.remove('drop-target');
        row.ondrop=e=>{
          if(!dragged) return;
          e.preventDefault();e.stopPropagation();row.classList.remove('drop-target');
          addPart(dragged,i);
        };
        list.append(row);
      }
      controls.replaceChildren();
      const item=stack[selected];
      if(!item) return;
      for(const [key,{min,max,step,unit,initial}] of Object.entries(partControls)) {
        const field=el('label'),name=el('span','',tr('parts.'+key)),output=el('output');
        const input=el('input');
        Object.assign(input,{type:'range',min,max:key==='scale'?metadata(item.id).maxScale:max,step,value:item[key]??initial});
        input.setAttribute('aria-label',name.textContent);
        const read=()=>{output.textContent=(+input.value)+unit;};
        input.oninput=()=>{item[key]=+input.value;read();update(key==='start');};
        field.append(name,output,input);
        controls.append(field);read();
      }
      const row=list.children[selected];
      if(row.offsetTop<list.scrollTop) list.scrollTop=row.offsetTop;
      if(row.offsetTop+row.offsetHeight>list.scrollTop+list.clientHeight)
        list.scrollTop=row.offsetTop+row.offsetHeight-list.clientHeight;
    }

    function tabs(node,key) {
      for(const b of node.children) b.setAttribute('aria-pressed',b.value===key);
    }
    function setMode(key) {
      mode=key;tabs(modeBar,key);
      root.classList.toggle('replacing',key==='replace');
      update(true);
    }
    for(const key of ['append','new','replace']) {
      const b=button(tr(key==='replace'?'reuse.replace':'parts.'+key),()=>setMode(key),'plain');
      b.value=key;modeBar.append(b);
    }
    tabs(modeBar,mode);
    const saved=$('parts-saved'),storage='tsubunova.favoriteParts';
    let favorites=new Set(),onlySaved=false;
    try {
      const ids=JSON.parse(localStorage.getItem(storage));
      if(Array.isArray(ids)) favorites=new Set(ids.filter(id=>metadata(id)));
    } catch {}
    function filter() {
      const mine=group==='mine';
      $('reuse-mine').setAttribute('aria-pressed',mine);
      $('reuse-info').hidden=!mine;
      saved.disabled=mine;
      const words=search.value.normalize('NFKC').trim().toLowerCase().split(/\s+/);
      const matches=mine?entries.filter(e=>words.every(word=>e.project.name.normalize('NFKC').toLowerCase().includes(word))):
        matchingParts({query:search.value,group:group==='all'?undefined:group});
      const ids=new Set(matches.map(p=>p.id));
      let count=0;
      for(const tile of gallery.children) {
        const id=tile.dataset.part;
        tile.hidden=(onlySaved&&!favorites.has(id))||!ids.has(id);
        if(!tile.hidden) count++;
      }
      gallery.scrollTop=0;
      $('parts-no-match').hidden=count>0;
      $('parts-no-match').textContent=tr(mine&&!entries.length?'reuse.empty':onlySaved&&!favorites.size?'parts.noneSaved':'parts.empty');
    }
    for(const key of new Set(['all','recipes',...parts.map(part=>part.group)])) {
      const n=key==='all'?parts.length:parts.filter(p=>p.group===key).length;
      const opt=el('option','',tr('parts.'+key)+'  ('+n+')');
      opt.value=key;filters.append(opt);
    }
    const mineOption=el('option');mineOption.value='mine';filters.insertBefore(mineOption,filters.children[1]);
    filters.onchange=()=>{
      group=filters.value;
      if(group==='mine') {onlySaved=false;saved.setAttribute('aria-pressed',false);}
      filter();
    };
    saved.onclick=()=>{
      onlySaved=!onlySaved;
      saved.setAttribute('aria-pressed',onlySaved);
      filter();
    };
    search.oninput=filter;
    function addPart(id,index=stack.length) {
      const item=metadata(id),items=item.recipe??[{id}];
      const remove=index===stack.length?0:1;
      if(stack.length+items.length-remove>24) {tell(tr('parts.layersLimit'),true);return;}
      selected=index;
      stack.splice(index,remove,...structuredClone(items));
      at=item.at;
      showSelection();update();
    }
    function tileFor(id) {
      const add=button('',()=>addPart(id),'part-tile');
      add.draggable=true;
      add.ondragstart=e=>{
        e.dataTransfer.setData('text/plain',label(id));e.dataTransfer.effectAllowed='copy';
        dragged=id;list.classList.add('dropping');
      };
      add.ondragend=()=>{
        dragged=null;list.classList.remove('dropping');
        list.querySelector('.drop-target')?.classList.remove('drop-target');
      };
      const tile=el('div','part-card');tile.dataset.part=id;
      tile.append(add);
      return {tile,add};
    }
    list.ondragover=e=>{if(dragged) e.preventDefault();};
    list.ondrop=e=>{if(dragged) {e.preventDefault();addPart(dragged);}};
    for(const [i,{id}] of parts.entries()) {
      const {recipe}=metadata(id);
      const {tile,add}=tileFor(id);
      add.setAttribute('aria-label',tr('parts.add',{part:label(id)}));
      if(recipe) add.title=recipe.map(item=>label(item.id)).join(' + ');
      const art=el('span','part-art');
      art.style.backgroundSize=partAtlas.size;
      art.style.backgroundPosition=partAtlas.position(i);
      add.append(art,el('span','part-title',label(id)),el('span','part-plus','+'));
      const star=button('',()=>{
        if(favorites.has(id)) favorites.delete(id);
        else favorites.add(id);
        try {localStorage.setItem(storage,JSON.stringify([...favorites]));}
        catch {status.className='error';status.textContent=tr('parts.saveFailed');}
        mark();
        if(onlySaved) filter();
      },'plain part-star','favorite');
      function mark() {
        const on=favorites.has(id);
        star.setAttribute('aria-pressed',on);
        star.title=tr(on?'parts.unfavorite':'parts.favorite',{part:label(id)});
        star.setAttribute('aria-label',star.title);
      }
      mark();
      tile.append(star);
      gallery.append(tile);
    }
    function openShelf(on=true) {
      search.value='';filters.value=on?'mine':'all';filters.onchange();
    }
    function persist(next) {
      if(storageError) throw Error(tr('reuse.storage'));
      if(next.length>shelfLimit) throw Error(tr('reuse.full'));
      snapshot=writeParts(localStorage,snapshot,next);
      entries=next;redrawShelf();openShelf();showSelection();
    }
    function addLocal(project) {
      const id='mine-'+crypto.randomUUID();
      const source=localPart(id,project);
      custom.set(id,source);
      try {persist([{id,project},...entries]);}
      catch(e) {custom.delete(id);throw e;}
      form.hidden=true;tell(tr('reuse.saved',{name:project.name}));
    }
    function redrawShelf() {
      gallery.querySelectorAll('.my-part').forEach(node=>node.remove());
      thumbnails.length=0;
      const title=tr('reuse.mine')+' ('+entries.length+')';
      $('reuse-mine').textContent=mineOption.textContent=title;
      for(const {id,project} of entries) {
        const {tile,add}=tileFor(id),name=project.name;
        tile.classList.add('my-part');
        add.setAttribute('aria-label',tr('parts.add',{part:name}));
        add.title=name;
        const cover=el('canvas','part-art');cover.width=224;cover.height=144;
        add.append(cover,el('span','part-title',name),el('span','part-plus','+'));
        thumbnails.push({id,project,cover});
        const save=button('',()=>download(new Blob([serializeProject(project)],{type:'application/json'}),'.part.tsubunova.json',name),'plain part-star save-part','export');
        const remove=button('',()=>{
          if(stack.some(item=>item.id===id)) {tell(tr('reuse.used'),true);return;}
          if(!confirm(tr('reuse.remove',{name}))) return;
          try {
            persist(entries.filter(item=>item.id!==id));
            custom.delete(id);tell();
          } catch(e) {tell(e.message,true);}
        },'plain part-star','trash');
        for(const [b,key] of [[save,'reuse.download'],[remove,'reuse.remove']]) {
          b.title=tr(key,{name});b.setAttribute('aria-label',b.title);
        }
        tile.append(save,remove);gallery.append(tile);
      }
    }
    $('reuse-mine').onclick=()=>openShelf(group!=='mine');
    function startSave(all) {
      bundle=all;
      inputName.value=all?stack.map(s=>label(s.id)).join(' + ').slice(0,48):targetName(base,+target.value);
      form.hidden=false;inputName.focus();inputName.select();
    }
    $('reuse-save').onclick=()=>startSave(false);
    $('reuse-stack').onclick=()=>startSave(true);
    $('reuse-back').onclick=()=>{form.hidden=true;tell();};
    $('reuse-confirm').onclick=()=>{
      try {
        const name=inputName.value.trim();
        addLocal(bundle?composeParts(stack,{custom,name,grouped:true}):extractPart(base,+target.value,name));
      }
      catch(e) {tell(e.message,true);}
    };
    inputName.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing) {e.preventDefault();$('reuse-confirm').click();}};
    $('reuse-import').onclick=()=>$('reuse-file').click();
    $('reuse-file').onchange=async e=>{
      const file=e.target.files[0];e.target.value='';
      if(!file) return;
      try {
        const p=await importPart(file);
        if(active()) addLocal(p);
      } catch(e) {if(active()) tell(e.message,true);}
    };
    $('reuse-adjust').onclick=()=>{
      if(stack.length&&!confirm(tr('reuse.reset'))) return;
      try {
        const index=+target.value,id='edit-'+index;
        const part=extractPart(base,index);
        const source=localPart(id,part);
        custom.set(id,source);
        stack.splice(0,stack.length,{id});selected=0;
        tell();showSelection();setMode('replace');
      } catch(e) {tell(e.message,true);}
    };
    redrawShelf();filter();
    bindSound($('parts-sound'),()=>{playing=true;dirty=true;showPlayer();});
    play.onclick=()=>{playing=!playing;showPlayer();};
    seek.oninput=()=>{playing=false;at=+seek.value;dirty=true;showPlayer();};
    canvas.onpointerdown=e=>{
      canvas.setPointerCapture(e.pointerId);
      anchor=[e.clientX,e.clientY,yaw,pitch];
    };
    canvas.onlostpointercapture=()=>anchor=null;
    function orbit(a,b) {
      yaw=a;pitch=Math.max(-1.57,Math.min(1.57,b));dirty=true;
    }
    canvas.onpointermove=e=>{
      if(anchor) orbit(anchor[2]+(anchor[0]-e.clientX)*.015,anchor[3]+(e.clientY-anchor[1])*.015);
    };
    canvas.onkeydown=e=>{
      const move={ArrowLeft:[1,0],ArrowRight:[-1,0],ArrowDown:[0,-1],ArrowUp:[0,1]}[e.key];
      if(!move) return;
      e.preventDefault();orbit(yaw+move[0]*.26,pitch+move[1]*.26);
    };
    commit.onclick=()=>{
      if(!candidate||!stack.length) return;
      try {
        const first=mode==='append'?base.layers.length:mode==='replace'?+target.value:0;
        apply(candidate,first,mode==='new');
        dialog.close();
      } catch(e) {fail(e);}
    };
    let last=performance.now(),handle;
    function paint(now) {
      if(!active()) return;
      // Draw at most one thumbnail per frame. Reuse the existing renderer
      // and restore the draft before painting its live preview.
      if(group==='mine'&&thumbnails.length) {
        const {id,project,cover}=thumbnails.shift();
        try {
          simulation.set(project);
          const cam=camera({yaw:.48,pitch:.3,zoom:1,ortho:false},project,224,144);
          render(render.sample(project.seed,custom.get(id).at,cam),cam,224,144,false);
          cover.getContext('2d').drawImage(canvas,0,0,224,144);
        } catch(e) {tell(e.message,true);}
        if(candidate) {simulation.set(candidate);dirty=true;}
      }
      if(candidate&&(dirty||playing&&now-last>=1000/30)) {
        if(playing&&!dirty) at=(at+previewStep(now,last))%candidate.duration;
        last=now;dirty=false;
        try {
          const cam=camera({yaw,pitch,zoom:1,ortho:false},candidate,544,306);
          render(render.sample(candidate.seed,at,cam),cam,544,306,false);
          seek.value=at;
          $('parts-seconds').textContent=at.toFixed(2)+' s';
        } catch(e) {fail(e);}
      }
      if(audition.enabled) audition.sync(candidate,0,at,1,playing&&!document.hidden,yaw);
      handle=requestAnimationFrame(paint);
    }
    dialog.addEventListener('close',()=>{
      cancelAnimationFrame(handle);
      audition.stop();
      canvas.onpointerdown=canvas.onpointermove=canvas.onlostpointercapture=canvas.onkeydown=null;
      root.remove();
    },{once:true});
    showSelection();update();
    if(savedId&&custom.has(savedId)) {
      openShelf();setMode('new');addPart(savedId);
      tell(tr('reuse.saved',{name:label(savedId)}));
    }
    handle=requestAnimationFrame(paint);
  }
}
