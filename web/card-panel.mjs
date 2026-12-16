import {tr} from './i18n.mjs';

export function cardPanel({project,view,modal,post,notice,download}) {
  const $=id=>document.getElementById(id);
  const dialog=$('dialog');
  modal(tr('card.title'),`
    <div id="card-editor">
      <div class="card-stage"><img id="card-preview" hidden alt=""><span id="card-state" role="status"></span></div>
      <div class="card-time">
        <label for="card-time">${tr('card.frame')}</label>
        <input type="range" id="card-time" min="0" step=".001">
        <output for="card-time" id="card-at"></output>
      </div>
      <p class="hint">${tr('card.privacy')}</p>
      <p class="hint">${tr('card.original')}</p>
      <div class="buttons">
        <button id="card-again">${tr('card.reset')}</button>
        <button id="card-download" class="primary" disabled>${tr('card.download')}</button>
      </div>
    </div>`);
  const image=$('card-preview'),time=$('card-time'),at=$('card-at');
  const state=$('card-state'),save=$('card-download');
  image.alt=project.name;
  time.max=project.duration;
  let url,blob,controller,timeout;
  function clear() {
    clearTimeout(timeout);
    controller?.abort();
    if(url) URL.revokeObjectURL(url);
    image.hidden=true;image.removeAttribute('src');state.className='';
    save.disabled=true;url=blob=null;
  }
  function render(seconds,delay=0) {
    clear();
    at.value=seconds.toFixed(3)+' s';
    state.textContent=tr('card.rendering');
    timeout=setTimeout(async()=>{
      controller=new AbortController();
      const {signal}=controller;
      try {
        const response=await post('export',{engine:'card',project,options:{...view,time:seconds}},signal);
        const next=await response.blob();
        if(signal.aborted||!image.isConnected||!dialog.open) return;
        url=URL.createObjectURL(next);
        image.src=url;image.hidden=false;state.textContent='';
        save.disabled=false;blob=next;
      } catch(e) {
        if(!signal.aborted) {state.className='error';state.textContent=e.message;}
      }
    },delay);
  }
  dialog.addEventListener('close',clear,{once:true});
  save.onclick=()=>{
    if(!blob) return;
    download(blob,'.tsubunova.png',project.name);
    dialog.close();notice(tr('card.saved'));
  };
  time.oninput=()=>render(time.valueAsNumber,160);
  const reset=()=>{time.value=view.time;render(view.time);};
  $('card-again').onclick=reset;
  reset();
}
