import {tr} from './i18n.mjs';
import {makeBundle,recordingIds} from './bundle.mjs';

const $=id=>document.getElementById(id);
export const bundleButton=(icon='')=>`<button value="bundle" class="target">
  <span class="engine-icon">ZIP</span><span><strong>${tr('bundle.title')}</strong>
  <small>${tr('bundle.hint')}</small></span>${icon}</button>`;

function promptBundle({modal,project,count,marks,opening,run}) {
  const title=tr(opening?'bundle.open':'bundle.title');
  if(count) return modal(title,`<p>${tr('bundle.needsAudio')}</p>`);
  modal(title,`<section id="bundle-panel">
    <h3 id="bundle-project"></h3>
    <p>${tr('bundle.summary',{layers:project.layers.length,count})}</p>
    ${marks?`<label><input id="bundle-views" type="checkbox"> ${tr(opening?'bundle.restore':'bundle.views')}</label>`:''}
    <p class="hint">${tr(opening?'bundle.openHint':'bundle.saveHint')}</p>
    <p id="bundle-status" role="status"></p>
    <div class="buttons"><button id="bundle-cancel">${tr('main.cancel')}</button>
      <button class="primary" id="bundle-go">${tr(opening?'bundle.open':'bundle.download')}</button></div>
  </section>`);
  $('bundle-project').textContent=project.name;
  const dialog=$('dialog'),go=$('bundle-go'),views=$('bundle-views'),status=$('bundle-status');
  const request=new AbortController();
  dialog.addEventListener('close',()=>request.abort(),{once:true});
  $('bundle-cancel').onclick=()=>dialog.close();
  go.onclick=async()=>{
    go.disabled=true;
    if(views) views.disabled=true;
    status.className='';status.textContent=tr('bundle.working');
    try {
      await run(!!views?.checked,request.signal);
      if(go.isConnected&&dialog.open) dialog.close();
    } catch(e) {
      if(!go.isConnected||!dialog.open) return;
      status.className='error';status.textContent=e.message;
      go.disabled=false;
      if(views) views.disabled=false;
    }
  };
}

export function bundlePanel({project,view,slots,modal,download,renderCard}) {
  promptBundle({modal,project,count:recordingIds(project).length,marks:slots.some(Boolean),opening:false,
    async run(include,signal) {
      const preview=await renderCard(project,view,signal);
      signal.throwIfAborted();
      const archive=await makeBundle(project,new Uint8Array(await preview.arrayBuffer()),include?slots:null);
      signal.throwIfAborted();
      download(archive,'.tsubunova',project.name);
    }
  });
}

export function openBundlePanel({project,view,views,audio},{modal,prepare,apply}) {
  promptBundle({modal,project,count:audio.length,marks:!!views,opening:true,
    async run(restore,signal) {
      prepare(project);
      signal.throwIfAborted();
      apply(project,view,restore?views:null);
    }
  });
}
