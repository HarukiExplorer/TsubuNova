import {tr,language,catalogs} from './i18n.mjs';
import {parts,partAtlas,partControls,composeParts} from './parts.mjs';
import {camera,kernel,createRenderer} from './renderer.mjs';
import {icon} from './icons.mjs';
import {previewStep} from './timing.mjs';
import {groupParts} from './editing.mjs';

const label=id=>tr('part.'+id);
const byId=new Map(parts.map(p=>[p.id,p]));
const metadata=id=>byId.get(id);

// Index once on first search. Include component IDs and translated categories
// so an artist can find a combination using a name from another locale or MCP.
let searchIndex;
function matches(part,words) {
  if(!words.length) return true;
  searchIndex??=new Map(parts.map(p=>{
    const sources=[p,...(p.recipe??[]).map(({id})=>metadata(id))];
    const terms=[...p.motions,...sources.flatMap(s=>[s.id,s.group]),
      ...Object.values(catalogs).flatMap(c=>[
        ...sources.flatMap(s=>[c['part.'+s.id],c['parts.'+s.group]]),
        ...p.motions.map(k=>c['motion.'+k])])];
    return [p.id,terms.join(' ').toLowerCase().replaceAll('-',' ')];
  }));
  const text=searchIndex.get(part.id);
  return words.every(word=>text.includes(word));
}
const $=id=>document.getElementById(id);

export function bindParts({bytes,audition,bindSound,modal,button,el,current,apply,notice}) {
  // One lazily allocated renderer shared between openings. The draft never
  // writes to the editor, undo history or MCP workspace before Apply.
  let canvas,simulation,render;
  $('parts').onclick=async()=>{
    const dialog=$('dialog');
    const base=current();
    const stack=[];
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
          <div class="parts-caption">${tr('parts.stack')} <small id="parts-number"></small></div>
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
    const controls=$('parts-controls');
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
        const append=mode==='append';
        const p=stack.length?composeParts(stack,append?{base}:{name:tr('parts.newTitle')}):append?base:null;
        if(p) {
          render.prepare(p);
          simulation.set(p);
          seek.max=p.duration;
          const item=stack[selected];
          if(jump&&item) at=(item.start??0)+metadata(item.id).at;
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
        showPlayer();
      } catch(e) {fail(e);}
    }
    function showSelection() {
      list.replaceChildren();
      $('parts-number').textContent=stack.length;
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
        title.prepend(color);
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
    for(const key of ['append','new']) {
      const b=button(tr('parts.'+key),()=>{mode=key;tabs(modeBar,key);update(true);},'plain');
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
      const words=search.value.toLowerCase().split(/[\s-]+/).filter(Boolean);
      let count=0;
      for(const tile of gallery.children) {
        const part=metadata(tile.dataset.part);
        tile.hidden=(onlySaved&&!favorites.has(part.id))||(group!=='all'&&part.group!==group)||!matches(part,words);
        if(!tile.hidden) count++;
      }
      gallery.scrollTop=0;
      $('parts-no-match').hidden=count>0;
      $('parts-no-match').textContent=tr(onlySaved&&!favorites.size?'parts.noneSaved':'parts.empty');
    }
    for(const key of new Set(['all','recipes',...parts.map(part=>part.group)])) {
      const n=key==='all'?parts.length:parts.filter(p=>p.group===key).length;
      const opt=el('option','',tr('parts.'+key)+'  ('+n+')');
      opt.value=key;filters.append(opt);
    }
    filters.onchange=()=>{group=filters.value;filter();};
    saved.onclick=()=>{
      onlySaved=!onlySaved;
      saved.setAttribute('aria-pressed',onlySaved);
      filter();
    };
    search.oninput=filter;
    for(const [i,{id}] of parts.entries()) {
      const {recipe,at:previewTime}=metadata(id);
      const add=button('',()=>{
        const items=recipe??[{id}];
        if(stack.length+items.length>24) {status.textContent=tr('parts.layersLimit');return;}
        selected=stack.length;
        stack.push(...structuredClone(items));
        at=previewTime;
        showSelection();update();
      },'part-tile');
      const tile=el('div','part-card');tile.dataset.part=id;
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
      tile.append(add,star);
      gallery.append(tile);
    }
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
        const first=mode==='append'?base.layers.length:0;
        const groups=stack.map(({id})=>({name:label(id),count:metadata(id).layers}));
        apply(groupParts(candidate,first,groups),first);
        dialog.close();
      } catch(e) {fail(e);}
    };
    let last=performance.now(),handle;
    function paint(now) {
      if(!active()) return;
      if(candidate&&(dirty||playing&&now-last>=1000/30)) {
        if(playing&&!dirty) at=(at+previewStep(now,last))%candidate.duration;
        last=now;dirty=false;
        try {
          const cam=camera({yaw,pitch,zoom:1,ortho:false},candidate,544,306);
          render(simulation.frame(candidate.seed,at,cam),cam,544,306,false);
          seek.value=at;
          $('parts-seconds').textContent=at.toFixed(2)+' s';
        } catch(e) {fail(e);}
      }
      if(audition.enabled) audition.sync(candidate,0,at,1,playing&&!document.hidden);
      handle=requestAnimationFrame(paint);
    }
    dialog.addEventListener('close',()=>{
      cancelAnimationFrame(handle);
      audition.stop();
      canvas.onpointerdown=canvas.onpointermove=canvas.onlostpointercapture=canvas.onkeydown=null;
      root.remove();
    },{once:true});
    showSelection();update();
    handle=requestAnimationFrame(paint);
  };
}
