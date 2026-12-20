import {tr,language} from './i18n.mjs';
import {parts,exactOrder,partAtlas,partControls,composeParts,localPart,partById} from './parts.mjs';
import {camera,kernel,createRenderer} from './renderer.mjs';
import {icon} from './icons.mjs';
import {previewStep} from './timing.mjs';
import {members} from './editing.mjs';
import {targetName,extractPart,localLimit} from './part-reuse.mjs';
import {openLibrary} from './part-store.mjs';
import {readPartFiles,newProjects} from './part-library.mjs';
import {bindPartPacks,packActions} from './part-pack-panel.mjs';
import {libraryFields,libraryPanel} from './library-panel.mjs';
import {thumbnailRenderer,partThumbnails} from './part-thumbnails.mjs';
import {serializeProject} from './project.mjs';

const $=id=>document.getElementById(id);

export function bindParts({bytes,audition,bindSound,modal,button,el,current,selection,apply,notice,download}) {
  // One lazily allocated renderer shared between openings. The draft never
  // writes to the editor, undo history or MCP workspace before Apply.
  let canvas,simulation,render;
  const thumbnail=thumbnailRenderer(bytes);
  $('parts').onclick=()=>open();
  return open;
  async function open(savedId,packFile,{combinations=false}={}) {
    const dialog=$('dialog');
    const base=current();
    const stack=[],custom=new Map();
    const label=id=>custom.get(id)?.name??tr('part.'+id);
    const metadata=id=>custom.get(id)??partById(id);
    let dragged,bundle=false,page=0;
    const loading=openLibrary();
    let selected=-1,mode='append',group='all',candidate;
    let at=.64,playing=true,yaw=.48,pitch=.3,anchor,dirty=true;
    modal(tr('parts.title'),`
      <div id="parts-editor" inert aria-busy="true">
        <div class="parts-gallery">
          <div class="parts-tools">
            <label class="select parts-category"><select id="parts-filters" aria-label="${tr('parts.category')}"></select></label>
            <label class="parts-search">${icon('search',15)}<input id="part-search" maxlength="160" type="search" autocomplete="off" placeholder="${tr('parts.search')}" aria-label="${tr('parts.search')}"></label>
            <button id="parts-organize" class="plain" aria-expanded="false" aria-controls="library-tools">${icon('bookmark',15)}${tr('library.title')}</button>
            <button id="parts-saved" class="plain" aria-pressed="false" title="${tr('parts.favorites')}">${icon('favorite',16)}${tr('parts.favorites')}</button>
          </div>
          ${libraryFields()}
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
            <select id="mine-sort" aria-label="${tr('library.sort')}">
              <option value="">${tr('library.added')}</option>
              <option value="last">${tr('library.recent')}</option>
              <option value="count">${tr('library.often')}</option>
              <option value="name">${tr('library.alpha')}</option>
            </select>
            <button id="reuse-import" class="plain">${icon('open',15)}${tr('reuse.import')}</button>
            <input type="file" accept=".json,application/json" id="reuse-file" multiple hidden>
            ${packActions()}
          </div>
          <div id="mine-pages" hidden>
            <button id="mine-back" class="plain" aria-label="${tr('reuse.prev')}">‹</button>
            <output id="mine-position"></output>
            <button id="mine-next" class="plain" aria-label="${tr('reuse.next')}">›</button>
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
    const storage=await loading;
    if(!active()) return;
    let entries=storage.entries;
    for(const entry of entries) custom.set(entry.id,localPart(entry.id,entry.project));
    if(storage.readOnly) {
      tell(tr('reuse.unavailable'),true);
      for(const id of ['reuse-save','reuse-stack','reuse-import']) $(id).disabled=true;
    }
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
    root.inert=false;root.removeAttribute('aria-busy');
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
    function markStack(tile) {
      const n=stack.filter(s=>s.id===tile.dataset.part).length;
      const add=tile.firstChild;
      add.classList.toggle('in-stack',n>0);
      add.lastChild.textContent=n||'+';
    }
    function showSelection() {
      list.replaceChildren();
      $('parts-number').textContent=stack.length;
      $('reuse-stack').hidden=!stack.length;
      if(bundle&&!stack.length) form.hidden=true;
      for(const tile of gallery.children) markStack(tile);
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
    const thumbnails=partThumbnails({gallery,renderer:thumbnail,metadata,label,button,tell,active});
    const library=libraryPanel({storage,metadata,label,button,tell,filter,stop:thumbnails.stop,download,
      restored(reload) {
        entries=storage.entries;
        for(const {id,project} of entries) if(!custom.has(id)) custom.set(id,localPart(id,project));
        reload();redrawShelf();openShelf();showSelection();
      }});
    const packs=bindPartPacks({root,active,entries:()=>entries,add:addEntries,download,tell,el,thumbnail,
      pause(){thumbnails.stop();audition.stop();}});
    const pageSize=24;
    $('mine-back').onclick=()=>{page--;filter(false);};
    $('mine-next').onclick=()=>{page++;filter(false);};
    let tiles;
    function filter(reset=true) {
      if(!active()) return;
      thumbnails.reset();
      gallery.querySelectorAll('.my-part').forEach(node=>node.remove());
      const mine=group==='mine',matches=library.matcher(group,search.value);
      $('reuse-mine').setAttribute('aria-pressed',mine);
      $('reuse-info').hidden=!mine;
      // Restore catalog order on clear. Moving the original tiles keeps
      // keyboard order and thumbnail callbacks aligned with the results.
      tiles??=Array.from(gallery.children);
      const rank=exactOrder(search.value);
      const sorted=tiles.slice().sort((a,b)=>rank(a.dataset.part)-rank(b.dataset.part));
      if(sorted.some((tile,i)=>gallery.children[i]!==tile)) gallery.append(...sorted);
      let count=0;
      for(const tile of gallery.children) {
        tile.hidden=!matches(tile.dataset.part);
        if(!tile.hidden) count++;
      }
      const visible=entries.filter(({id})=>matches(id));
      if(mine) visible.sort(library.order);
      const pages=Math.ceil(visible.length/pageSize);
      page=reset===false?Math.max(0,Math.min(page,pages-1)):0;
      $('mine-pages').hidden=pages<=1;
      $('mine-back').disabled=!page;
      $('mine-next').disabled=page+1>=pages;
      $('mine-position').textContent=tr('reuse.mine')+' · '+(page+1)+' / '+pages;
      drawMine(visible.slice(page*pageSize,(page+1)*pageSize));
      count+=visible.length;
      gallery.scrollTop=0;
      $('parts-no-match').hidden=count>0;
      $('parts-no-match').textContent=tr(mine&&!entries.length?'reuse.empty':library.starredOnly?'parts.noneSaved':'parts.empty');
    }
    for(const key of new Set(['all','recipes',...parts.map(part=>part.group)])) {
      const n=key==='all'?parts.length:parts.filter(p=>p.group===key).length;
      const opt=el('option','',tr('parts.'+key)+'  ('+n+')');
      opt.value=key;filters.append(opt);
    }
    const mineOption=el('option');mineOption.value='mine';filters.insertBefore(mineOption,filters.children[1]);
    filters.onchange=()=>{
      group=filters.value;
      library.closeEdit();filter();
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
      library.attach(tile,id);
      thumbnails.attach(tile,add,id);
      gallery.append(tile);
    }
    function openShelf(on=true) {
      library.reset();search.value='';filters.value=on?'mine':'all';filters.onchange();
    }
    async function persist(next) {
      if(next.length>localLimit) throw Error(tr('reuse.full'));
      await storage.save(next);
      if(!active()) return;
      entries=storage.entries;redrawShelf();openShelf();showSelection();
    }
    async function addEntries(items) {
      if(!items.length) return;
      const added=items.map(({project,credit})=>({id:'mine-'+crypto.randomUUID(),project,...(credit?{credit}:{})}));
      const sources=added.map(({id,project})=>localPart(id,project));
      for(const source of sources) custom.set(source.id,source);
      try {await persist([...added,...entries]);}
      catch(e) {for(const source of sources) custom.delete(source.id);throw e;}
      form.hidden=true;
    }
    async function addLocal(project) {
      await addEntries([{project}]);
      tell(tr('reuse.saved',{name:project.name}));
    }
    function redrawShelf() {
      library.refresh();packs.refresh();
      const title=tr('reuse.mine')+' ('+entries.length+')';
      $('reuse-mine').textContent=mineOption.textContent=title;
    }
    function drawMine(visible) {
      for(const {id,project} of visible) {
        const {tile,add}=tileFor(id),name=project.name;
        tile.classList.add('my-part');
        add.setAttribute('aria-label',tr('parts.add',{part:name}));
        add.title=name;
        const cover=el('canvas','part-art');cover.width=224;cover.height=144;
        add.append(cover,el('span','part-title',name),el('span','part-plus','+'));
        library.attach(tile,id);
        thumbnails.attach(tile,add,id,project,cover);
        const save=button('',()=>download(new Blob([serializeProject(project)],{type:'application/json'}),'.part.tsubunova.json',name),'plain part-star save-part','export');
        const remove=button('',async()=>{
          if(stack.some(item=>item.id===id)) {tell(tr('reuse.used'),true);return;}
          if(!confirm(tr('reuse.remove',{name}))) return;
          try {
            await persist(entries.filter(item=>item.id!==id));
            if(!active()) return;
            custom.delete(id);library.refresh();tell();
          } catch(e) {tell(e.message,true);}
        },'plain part-star remove-part','trash');
        for(const [b,key] of [[save,'reuse.download'],[remove,'reuse.remove']]) {
          b.title=tr(key,{name});b.setAttribute('aria-label',b.title);
        }
        remove.disabled=storage.readOnly;
        tile.append(save,remove);markStack(tile);gallery.append(tile);
      }
    }
    $('reuse-mine').onclick=()=>openShelf(group!=='mine');
    function startSave(all) {
      library.closeEdit();bundle=all;
      inputName.value=all?stack.map(s=>label(s.id)).join(' + ').slice(0,48):targetName(base,+target.value);
      form.hidden=false;inputName.focus();inputName.select();
    }
    $('reuse-save').onclick=()=>startSave(false);
    $('reuse-stack').onclick=()=>startSave(true);
    $('reuse-back').onclick=()=>{form.hidden=true;tell();};
    $('reuse-confirm').onclick=async()=>{
      try {
        const name=inputName.value.trim();
        await addLocal(bundle?composeParts(stack,{custom,name,grouped:true}):extractPart(base,+target.value,name));
      }
      catch(e) {tell(e.message,true);}
    };
    inputName.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing) {e.preventDefault();$('reuse-confirm').click();}};
    $('reuse-import').onclick=()=>$('reuse-file').click();
    $('reuse-file').onchange=async e=>{
      const files=Array.from(e.target.files);e.target.value='';
      if(!files.length) return;
      const open=$('reuse-import');
      open.disabled=true;
      try {
        const projects=await readPartFiles(files);
        if(!active()) return;
        const added=newProjects(projects,entries,localLimit);
        await addEntries(added.map(project=>({project})));
        tell(tr('library.imported',{n:added.length,skipped:files.length-added.length}));
      } catch(e) {if(active()) tell(e.message,true);}
      finally {open.disabled=false;}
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
        library.applied(stack.map(item=>item.id)).catch(()=>notice(tr('library.usageFailed')));
        dialog.close();
      } catch(e) {fail(e);}
    };
    let last=performance.now(),handle;
    function paint(now) {
      if(!active()) return;
      if(packs.open) {last=now;handle=requestAnimationFrame(paint);return;}
      thumbnails.paint(now);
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
      cancelAnimationFrame(handle);thumbnails.reset();
      audition.stop();
      canvas.onpointerdown=canvas.onpointermove=canvas.onlostpointercapture=canvas.onkeydown=null;
      root.remove();
    },{once:true});
    showSelection();update();
    if(combinations) {
      filters.value='recipes';filters.onchange();setMode('new');
    }
    if(savedId&&custom.has(savedId)) {
      openShelf();setMode('new');addPart(savedId);
      tell(tr('reuse.saved',{name:label(savedId)}));
    }
    handle=requestAnimationFrame(paint);
    if(packFile) {openShelf();await packs.load(packFile);}
  }
}
