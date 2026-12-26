import {tr} from './i18n.mjs';
import {stableModels} from './takes.mjs';

const label=key=>tr('sfx.'+key);

export const runtimeMarkup=()=>`
  <div class="mix-row">
    <button id="sfx-guide" aria-expanded="false" aria-controls="sfx-steps">${label('guide')}</button>
    <button id="sfx-diagnose" disabled>${label('diagnose')}</button>
    <div class="spacer"></div><button id="sfx-check" disabled>${label('check')}</button>
  </div>
  <div id="sfx-report" role="status" class="hint" hidden></div>
  <label class="mix-check"><input type="checkbox" id="sfx-warm" disabled> ${label('warm')}</label>
  <div class="mix-row" id="sfx-memory" hidden>
    <small id="sfx-loaded"></small><button id="sfx-unload" disabled>${label('unload')}</button>
  </div>`;

export function bindRuntime({root,request,model,notice}) {
  const $=id=>root.querySelector('#sfx-'+id);
  const diagnose=$('diagnose'),unload=$('unload'),keep=$('warm');
  const report=$('report'),memory=$('memory');
  let timer;
  function update({loaded,until}={}) {
    clearTimeout(timer);
    const remaining=until-Date.now();
    memory.hidden=!Object.hasOwn(stableModels,loaded)||!(remaining>0);
    if(memory.hidden) return;
    $('loaded').textContent=tr('sfx.loaded',{model:stableModels[loaded]});
    timer=setTimeout(()=>{memory.hidden=true;},Math.min(120000,remaining));
  }
  function display(d) {
    const row=text=>{
      const line=document.createElement('div');
      line.textContent=text;
      report.append(line);
    };
    report.hidden=false;
    report.replaceChildren();
    row(['Python '+d.python,'PyTorch '+(d.torch??'—'),'Stable Audio 3 '+(d.sdk??'—')].join(' · '));
    if(d.device==='cuda') {
      row([d.gpu,d.cuda?'CUDA '+d.cuda:null,tr('sfx.vram',{free:d.free,total:d.total})].filter(Boolean).join(' · '));
    } else row(d.device==='unknown'?label('noDevice'):d.device.toUpperCase()+' · '+label('noCuda'));
    row(stableModels[model()]+' · '+label(d.cached?'cached':'uncached'));
    row(label(!d.sdk||!d.torch?'needPackage':!d.cached?'needCache':'tryCheck'));
  }
  diagnose.onclick=()=>request('diagnose',{provider:'stable',model:model()},label('scanning'),data=>{
    display(data);notice();
  });
  unload.onclick=()=>request('unload',{provider:'stable'},'',status=>{
    update(status);keep.checked=false;notice(label('freed'));
  });
  keep.onchange=()=>{if(!keep.checked&&!memory.hidden) unload.click();};
  return {
    options:()=>keep.checked?{keep:true}:{},
    update,
    reset:()=>{report.hidden=true;report.replaceChildren();},
    busy:disabled=>{keep.disabled=diagnose.disabled=unload.disabled=disabled;},
    close:()=>clearTimeout(timer)
  };
}
