import {language,tr} from './i18n.mjs';
import {capabilityCode,diagnose,handoffHint} from './capabilities.mjs';
import {createReview} from './mcp-review.mjs';
import {icon} from './icons.mjs';

export function bindMcp(options) {
  const {$,modal,notice,button,el,dialog,post,current,replace,snapshot}=options;
  const review=createReview(options);
  $('mcp').onclick=()=>{
    modal(tr('main.mcp'),`
      <div id="mcp-list">
      <p>${tr('main.mcpIntro')}</p>
      <details id="mcp-diagnostics">
        <summary>${tr('compat.title')} · <code>${capabilityCode}</code></summary>
        <p>${tr('compat.check')}</p>
        <label>${tr('compat.enter')}<input type="text" id="mcp-code" maxlength="180" autocomplete="off" spellcheck="false"></label>
        <p class="hint" id="mcp-result" role="status"></p>
      </details>
      <p class="hint" id="mcp-needed" hidden></p>
      <button id="share-project" class="primary">${tr('main.shareProject')}</button>
      <p class="error" id="mcp-error" role="alert"></p>
      <div class="heading"><h2 id="saved-title">${tr('main.sharedProjects')}</h2><button id="refresh" class="plain">${tr('main.refresh')}</button></div>
      <label id="mcp-auto"><input type="checkbox" id="mcp-watch"> ${tr('review.watch')}</label>
      <div id="shared"></div><div id="pages" class="buttons"></div></div>
      <div id="mcp-review" hidden></div>`);
    const panel=$('mcp-review'),list=$('mcp-list'),watch=$('mcp-watch');
    const root=$('shared'),issue=$('mcp-error'),pages=$('pages'),share=$('share-project'),heading=$('saved-title');
    const hint=handoffHint(current());
    if(hint) {
      $('mcp-needed').textContent=hint;
      $('mcp-needed').hidden=false;
    }
    $('mcp-code').oninput=e=>{$('mcp-result').textContent=diagnose(e.target.value);};
    let generation=0,timer,page=0,previous;
    const active=()=>dialog.open&&root.isConnected&&!list.hidden;
    function poll() {
      clearTimeout(timer);
      if(watch.checked&&active()&&!page) timer=setTimeout(()=>{
        if(!active()) return;
        if(document.hidden||root.contains(document.activeElement)) poll();
        else refresh(0,null,true);
      },3500);
    }
    dialog.addEventListener('close',()=>{clearTimeout(timer);generation++;},{once:true});
    watch.onchange=poll;
    async function read(path) {
      const r=await fetch('/api/mcp'+path,{headers:{'Accept-Language':language()}});
      const data=await r.json();
      if(!r.ok) throw Error(data.error||tr('main.loadMcp'));
      return data;
    }
    async function refresh(offset=0,selectedId,automatic=false) {
      if(!active()) return;
      clearTimeout(timer);
      const key=++generation;
      issue.textContent='';
      try {
        const {saved,totalSaved,nextOffset}=await read('?offset='+offset);
        if(key!==generation||!active()) return;
        const signature=JSON.stringify([offset,saved,totalSaved,nextOffset]);
        if(automatic&&(!watch.checked||previous===signature||root.contains(document.activeElement))) return;
        previous=signature;page=offset;
        watch.disabled=page!==0;
        root.replaceChildren();pages.replaceChildren();
        heading.textContent=tr('main.sharedProjects')+' ('+totalSaved+')';
        if(!saved.length) root.append(el('p','',tr('main.empty')));
        if(selectedId) {
          const found=saved.findIndex(r=>r.id===selectedId);
          if(found===-1) saved.unshift({id:selectedId,name:current().name});
          else saved.unshift(...saved.splice(found,1));
        }
        for(const item of saved) {
          const row=el('div','shared-row'+(item.id===selectedId?' current':''));
          const info=el('div','shared-info');
          const name=el('strong','',item.invalid?tr('main.invalid'):item.name);
          const code=el('code','',item.id);
          info.append(name,code);
          if(item.savedAt) name.title=new Date(item.savedAt).toLocaleString(language());
          const copy=button('',async()=>{
            try {await navigator.clipboard.writeText(item.id);copy.innerHTML=icon('check');}
            catch {issue.textContent=tr('main.manualCopy');}
          },'plain','duplicate');
          copy.title=tr('main.copyId');
          const back=()=>{
            panel.hidden=true;panel.replaceChildren();list.hidden=false;
            inspect.focus();poll();
          };
          async function load(compare) {
            const request=++generation;
            clearTimeout(timer);
            try {
              const p=await read('/'+item.id);
              if(request!==generation||!active()) return;
              if(compare) {
                list.hidden=true;panel.hidden=false;
                await review({panel,base:current(),next:p,revision:snapshot(),back});
              } else {
                replace(p);dialog.close();notice(tr('main.mcpOpened'));
              }
            } catch(e) {
              if(request===generation&&root.isConnected) {
                if(list.hidden) back();
                issue.textContent=e.message;poll();
              }
            }
          }
          const inspect=button(tr('review.inspect'),()=>load(true),'mcp-inspect');
          const open=button(tr('ui.open'),()=>load(false));
          open.disabled=inspect.disabled=!!item.invalid;
          row.append(info,copy,inspect,open);root.append(row);
        }
        root.scrollTop=0;
        if(offset) pages.append(button(tr('main.previous'),()=>refresh(Math.max(0,offset-12))));
        if(nextOffset!=null) pages.append(button(tr('main.next'),()=>refresh(nextOffset)));
      } catch(e){if(key===generation&&active()) issue.textContent=e.message;}
      finally {if(key===generation) poll();}
    }
    share.onclick=async()=>{
      share.disabled=true;
      try {
        const {id}=await (await post('mcp',current())).json();
        await refresh(0,id);
        share.textContent=tr('main.shared');
      } catch(e){issue.textContent=e.message;share.disabled=false;}
    };
    $('refresh').onclick=()=>refresh();
    refresh();
  };
}
