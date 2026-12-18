import {tr} from './i18n.mjs';
import {soundJob} from './sound.mjs';
import {makeBundle,recordingIds} from './bundle.mjs';

const $=id=>document.getElementById(id);
export const bundleButton=(icon='')=>`<button value="bundle" class="target">
  <span class="engine-icon">ZIP</span><span><strong>${tr('bundle.title')}</strong>
  <small>${tr('bundle.hint')}</small></span>${icon}</button>`;

function promptBundle({modal,project,count,marks,opening,run}) {
  const title=tr(opening?'bundle.open':'bundle.title');
  modal(title,`<section id="bundle-panel">
    <h3 id="bundle-project"></h3>
    <p>${tr('bundle.summary',{layers:project.layers.length,count})}</p>
    ${count&&!opening?`<label><input id="bundle-audio" type="checkbox"> ${tr('bundle.consent')}</label>`:''}
    ${marks?`<label><input id="bundle-views" type="checkbox"> ${tr(opening?'bundle.restore':'bundle.views')}</label>`:''}
    <p class="hint">${tr(opening?'bundle.openHint':'bundle.saveHint')}</p>
    <p id="bundle-status" role="status"></p>
    <div class="buttons"><button id="bundle-cancel">${tr('main.cancel')}</button>
      <button class="primary" id="bundle-go">${tr(opening?'bundle.open':'bundle.download')}</button></div>
  </section>`);
  $('bundle-project').textContent=project.name;
  const dialog=$('dialog'),go=$('bundle-go'),audio=$('bundle-audio'),views=$('bundle-views'),status=$('bundle-status');
  const request=new AbortController();
  dialog.addEventListener('close',()=>request.abort(),{once:true});
  $('bundle-cancel').onclick=()=>dialog.close();
  if(audio) {
    go.disabled=true;
    audio.onchange=()=>{go.disabled=!audio.checked;};
  }
  go.onclick=async()=>{
    go.disabled=true;
    // Import commits a validated batch in the worker. Do not offer a cancel
    // button that could leave those clips installed without the project.
    const guard=e=>{if(e.target===dialog){e.preventDefault();e.stopImmediatePropagation();}};
    if(opening) {
      $('bundle-cancel').disabled=true;$('close').disabled=true;
      dialog.addEventListener('cancel',guard,true);
      dialog.addEventListener('click',guard,true);
    }
    for(const field of [audio,views]) if(field) field.disabled=true;
    status.className='';status.textContent=tr('bundle.working');
    try {
      await run(!!views?.checked,request.signal);
      if(go.isConnected&&dialog.open) dialog.close();
    } catch(e) {
      if(!go.isConnected||!dialog.open) return;
      status.className='error';status.textContent=e.message;
      go.disabled=false;
      for(const field of [audio,views]) if(field) field.disabled=false;
    } finally {
      if(opening) {
        dialog.removeEventListener('cancel',guard,true);
        dialog.removeEventListener('click',guard,true);
        $('close').disabled=false;
        if(go.isConnected) $('bundle-cancel').disabled=false;
      }
    }
  };
}

export function bundlePanel({project,view,slots,modal,download,renderCard}) {
  promptBundle({modal,project,count:recordingIds(project).length,marks:slots.some(Boolean),opening:false,
    async run(include,signal) {
      const preview=await renderCard(project,view,signal);
      signal.throwIfAborted();
      const archive=await makeBundle(project,new Uint8Array(await preview.arrayBuffer()),include?slots:null,id=>{
        signal.throwIfAborted();
        return soundJob('original',null,{id});
      });
      signal.throwIfAborted();
      download(archive,'.tsubunova',project.name);
    }
  });
}

export function openBundlePanel({project,view,views,audio},{modal,prepare,apply}) {
  promptBundle({modal,project,count:audio.length,marks:!!views,opening:true,
    async run(restore,signal) {
      prepare(project);
      if(audio.length) await soundJob('import-clips',null,{audio});
      signal.throwIfAborted();
      apply(project,view,restore?views:null);
    }
  });
}
