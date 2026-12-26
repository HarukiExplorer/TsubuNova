import {tr} from './i18n.mjs';
import {recordingLimit} from './recording.mjs';
import {stableModels} from './takes.mjs';
import {listFavorites,readFavorite,saveFavorite,deleteFavorite} from './sound-favorites.mjs';

const label=k=>tr('sfx.'+k);
export const shelfMarkup=()=>`<details id="sfx-favorites">
  <summary>${label('favorites')}</summary>
  <p class="hint">${label('favoriteInfo')}</p>
  <div class="mix-row">
    <button id="sfx-pin">${label('pin')}</button>
    <button id="sfx-refresh" class="plain">${label('refresh')}</button>
  </div>
  <div class="hint" id="sfx-saved" role="status"></div>
  <div id="sfx-library"></div>
</details>`;

export function bindFavorites({root,current,copy,alive}) {
  const $=id=>root.querySelector('#sfx-'+id);
  const panel=$('favorites'),rows=$('library'),pin=$('pin'),refresh=$('refresh'),info=$('saved');
  let active=false,busy=true,full;
  function update() {
    pin.disabled=active||busy||!current();
    refresh.disabled=active||busy;
    for(const b of rows.querySelectorAll('button'))
      b.disabled=active||busy||(full&&b.classList.contains('add'));
  }
  async function act(action) {
    if(active||busy) return;
    active=true;update();
    try {
      const message=await action?.();
      if(!alive()) return;
      const cards=await listFavorites();
      if(!alive()) return;
      info.className='hint';
      info.textContent=(message?message+' · ':'')+cards.length+' / '+recordingLimit;
      rows.replaceChildren();
      for(const {id,model,provider,seconds,prompt,seed} of cards) {
        const line=document.createElement('div'),title=document.createElement('span');
        const apply=document.createElement('button'),remove=document.createElement('button');
        const generator=provider==='stable'?stableModels[model]+' · '+seed:'ElevenLabs';
        title.textContent=generator+' · '+seconds+' s · '+prompt;
        title.title=title.textContent;line.className='mix-row';
        apply.textContent=label('recall');apply.className='add';
        apply.onclick=()=>act(async()=>{
          const value=await readFavorite(id);
          if(alive()) copy(value);
        });
        remove.textContent=tr('ui.remove');remove.className='plain';
        remove.onclick=()=>{if(confirm(label('unpin'))) act(()=>deleteFavorite(id).then(()=>''));};
        line.append(title,apply,remove);rows.append(line);
      }
    } catch(e) {
      if(alive()) {
        info.className='error';
        info.textContent=e?.message===label('shelfFull')?e.message:label('storage');
      }
    } finally {active=false;if(alive())update();}
  }
  pin.onclick=()=>act(async()=>{await saveFavorite(current());return label('pinned');});
  refresh.onclick=()=>act();
  panel.ontoggle=()=>{if(panel.open) act();};
  return (disabled,filled)=>{busy=disabled;full=filled;update();};
}
