import {language,tr} from './i18n.mjs';
import {capabilityCode,diagnose,handoffHint} from './capabilities.mjs';
import {icon} from './icons.mjs';

export function bindMcp({$,modal,notice,button,el,dialog,post,current,replace}) {
  $('mcp').onclick=()=>{
    modal(tr('main.mcp'),`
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
      <div id="shared"></div><div id="pages" class="buttons"></div>`);
    const root=$('shared'),issue=$('mcp-error'),pages=$('pages'),share=$('share-project'),heading=$('saved-title');
    const hint=handoffHint(current());
    if(hint) {
      $('mcp-needed').textContent=hint;
      $('mcp-needed').hidden=false;
    }
    $('mcp-code').oninput=e=>{$('mcp-result').textContent=diagnose(e.target.value);};
    let generation=0;
    async function read(path) {
      const r=await fetch('/api/mcp'+path,{headers:{'Accept-Language':language()}});
      const data=await r.json();
      if(!r.ok) throw Error(data.error||tr('main.loadMcp'));
      return data;
    }
    async function refresh(offset=0,selectedId) {
      const key=++generation;
      issue.textContent='';
      try {
        const {saved,totalSaved,nextOffset}=await read('?offset='+offset);
        if(key!==generation||!root.isConnected) return;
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
          const open=button(tr('ui.open'),async()=>{
            try {
              const p=await read('/'+item.id);
              if(dialog.open&&root.isConnected) {replace(p);dialog.close();notice(tr('main.mcpOpened'));}
            } catch(e){issue.textContent=e.message;}
          });
          open.disabled=!!item.invalid;
          row.append(info,copy,open);root.append(row);
        }
        root.scrollTop=0;
        if(offset) pages.append(button(tr('main.previous'),()=>refresh(Math.max(0,offset-12))));
        if(nextOffset!=null) pages.append(button(tr('main.next'),()=>refresh(nextOffset)));
      } catch(e){issue.textContent=e.message;}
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
