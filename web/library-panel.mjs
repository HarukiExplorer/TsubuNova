import {tr,language} from './i18n.mjs';
import {partLibrary} from './part-library.mjs';
import {partSearch} from './parts.mjs';

const $=id=>document.getElementById(id);

export function libraryFields() {
  return `<div id="library-tools" hidden>
    <div class="library-line">
      <select id="library-folder" aria-label="${tr('library.folder')}"></select>
      <select id="library-tag" aria-label="${tr('library.tags')}"></select>
      <button id="library-clear" class="plain">${tr('library.clear')}</button>
    </div>
    <div id="library-tip">${tr('library.tip')}</div>
    <div id="library-edit" hidden>
      <strong id="library-name"></strong>
      <div class="library-line">
        <label>${tr('library.folder')}<input id="library-name-folder" autocomplete="off" list="library-folders" maxlength="48"></label>
        <datalist id="library-folders"></datalist>
        <label>${tr('library.tags')}<input id="library-name-tags" autocomplete="off" maxlength="400" placeholder="${tr('library.example')}"></label>
        <button id="library-save" class="primary">${tr('reuse.confirm')}</button>
        <button id="library-cancel" class="plain">${tr('main.cancel')}</button>
      </div>
    </div>
  </div>`;
}

// The library never modifies a part's project or its immutable recipe.
export function libraryPanel({storage,label,metadata,button,tell,filter,stop}) {
  const library=partLibrary(storage,id=>!!metadata(id));
  const toggle=$('parts-organize'),tools=$('library-tools'),edit=$('library-edit');
  const folder=$('library-folder'),tag=$('library-tag'),saved=$('parts-saved');
  const folderName=$('library-name-folder'),tags=$('library-name-tags');
  let editing,onlySaved=false;
  if(library.failed) tell(tr('library.storage'),true);

  function resetEdit() {
    editing=null;edit.hidden=true;$('library-tip').hidden=false;
  }
  function options(select,all,values) {
    const was=select.value;
    const map=new Map(values.filter(Boolean).map(v=>[v.toLowerCase(),v]));
    select.replaceChildren(new Option(tr(all),''));
    for(const [key,value] of [...map].sort((a,b)=>a[0].localeCompare(b[0],language())))
      select.add(new Option(value,key));
    select.value=map.has(was)?was:'';
    select.disabled=!map.size;
  }
  function refresh() {
    resetEdit();
    const notes=library.values();
    options(folder,'library.allFolders',notes.map(v=>v.folder));
    options(tag,'library.allTags',notes.flatMap(v=>v.tags));
    $('library-folders').replaceChildren(...Array.from(folder.options).slice(1).map(o=>new Option(o.text,o.text)));
  }
  function mark(organize,id) {
    const info=library.info(id);
    const hint=[info.folder,...info.tags].filter(Boolean).join(' · ');
    const text=tr('library.edit',{part:label(id)});
    organize.title=hint?text+' · '+hint:text;
    organize.setAttribute('aria-label',organize.title);
    organize.classList.toggle('has-labels',!!hint);
  }
  function attach(tile,id) {
    const star=button('',async()=>{
      try {await library.toggle(id);markStar();if(onlySaved) filter();}
      catch(e) {tell(e.message,true);}
    },'plain part-star part-favorite','favorite');
    function markStar() {
      const on=library.starred(id);
      star.setAttribute('aria-pressed',on);
      star.title=tr(on?'parts.unfavorite':'parts.favorite',{part:label(id)});
      star.setAttribute('aria-label',star.title);
    }
    markStar();star.disabled=!!storage.readOnly;
    const organize=button('',()=>{
      stop();tell();
      editing={id,organize};
      const info=library.info(id);
      $('library-name').textContent=label(id);
      folderName.value=info.folder;tags.value=info.tags.join(', ');
      edit.hidden=false;$('library-tip').hidden=true;
      folderName.focus();folderName.select();
    },'plain part-star part-organize','edit');
    mark(organize,id);organize.disabled=!!storage.readOnly;
    tile.append(star,organize);
  }
  $('library-save').onclick=async()=>{
    if(!editing) return;
    const {id,organize}=editing;
    try {
      await library.organize(id,folderName.value,tags.value.split(/[,，、]/));
      if(!tools.isConnected) return;
      mark(organize,id);refresh();filter();
      tell(tr('library.saved',{part:label(id)}));
      if(organize.offsetWidth) organize.focus();
      else toggle.focus();
    } catch(e) {tell(e.message,true);}
  };
  $('library-cancel').onclick=()=>{
    const focus=editing?.organize;resetEdit();tell();focus?.focus();
  };
  edit.onkeydown=e=>{
    if(e.key==='Enter'&&!e.isComposing&&e.target.tagName==='INPUT') {
      e.preventDefault();$('library-save').click();
    }
  };
  function clear() {
    folder.value=tag.value='';
    resetEdit();
  }
  function reset() {
    onlySaved=false;saved.setAttribute('aria-pressed','false');clear();
  }
  saved.onclick=()=>{
    onlySaved=!onlySaved;
    saved.setAttribute('aria-pressed',onlySaved);
    filter();
  };
  toggle.onclick=()=>{
    tools.hidden=!tools.hidden;
    toggle.setAttribute('aria-expanded',!tools.hidden);
    clear();filter();
  };
  $('library-clear').onclick=()=>{clear();filter();};
  folder.onchange=tag.onchange=()=>filter();

  function matcher(group,query) {
    const match=partSearch(query);
    const inAll=group==='all'&&(onlySaved||folder.value||tag.value||query.trim());
    return id=>{
      const mine=id.startsWith('mine-'),item=metadata(id);
      if(mine?group!=='mine'&&!inAll:group!=='all'&&group!==item.group) return false;
      if(onlySaved&&!library.starred(id)) return false;
      const info=library.info(id);
      if(folder.value&&info.folder.toLowerCase()!==folder.value) return false;
      if(tag.value&&!info.tags.some(s=>s.toLowerCase()===tag.value)) return false;
      return match(mine?label(id):item,[info.folder,...info.tags].join(' '));
    };
  }
  refresh();
  return {attach,refresh,matcher,reset,closeEdit:resetEdit,get starredOnly(){return onlySaved;}};
}
