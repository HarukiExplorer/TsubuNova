import {moviePanel,movieButton} from '../web/movie-panel.mjs';
import {tr,language} from '../web/i18n.mjs';
import {bundleButton,bundlePanel} from '../web/bundle-panel.mjs';
import {cardPanel} from '../web/card-panel.mjs';
import {handoffHint} from '../web/capabilities.mjs';
import {icon} from '../web/icons.mjs';

const $=id=>document.getElementById(id);
const releases='https://github.com/HarukiExplorer/tsubunova/releases/latest';

// One worker per requested frame. Scrubbing or closing the dialog cancels
// both the pending download of the kernel and the CPU rendering work.
function renderCard(project,view,signal) {
  return new Promise((resolve,reject)=>{
    const worker=new Worker('/card.js',{type:'module'});
    function finish() {
      worker.terminate();
      signal.removeEventListener('abort',abort);
    }
    function abort() {finish();reject(signal.reason);}
    function fail() {finish();reject(Error(tr('demo.cardError')));}
    signal.addEventListener('abort',abort,{once:true});
    worker.onerror=worker.onmessageerror=fail;
    worker.onmessage=({data})=>{
      if(!(data instanceof Blob)) return fail();
      finish();resolve(data);
    };
    worker.postMessage({project,view,language:language()});
  });
}

export function bindDemo({modal,notice,download,current,shot,shots,load}) {
  const ai=document.querySelector('section.ai');
  ai.insertAdjacentHTML('beforebegin',`
    <section class="demo">
      <div class="heading">
        <h2 data-i18n="demo.name"></h2>
        <a href="${releases}" target="_blank" rel="noopener noreferrer"><span data-i18n="demo.download"></span> ↗</a>
      </div>
      <label class="select"><select id="sample" data-i18n-aria-label="demo.sample">
        <option value="" disabled selected data-i18n="demo.sample"></option>
        <option value="weave">Aurora Weave</option>
        <option value="blade" data-i18n="part.moon-cut"></option>
        <option value="beam" data-i18n="part.ion-gate"></option>
        <option value="shader">Astral Bloom</option>
        <option value="relay">Pulse Relay</option>
        <option value="cascade">Ember Cascade</option>
        <option value="garden">Moon Garden</option>
        <option value="stone">Crystal Vein</option>
        <option value="helix">Azure Helix</option>
      </select></label>
      <p data-i18n="demo.start"></p>
    </section>`);
  const sample=$('sample');
  sample.onchange=async()=>{
    sample.disabled=true;
    try {await load(sample.value);}
    catch {notice(tr('demo.loadError'));}
    finally {sample.disabled=false;sample.value='';}
  };
  // Keep the same handoff format and validation as the local editor. The
  // artist chooses whether to copy anything into a separate chat.
  ai.querySelector('.heading').remove();
  $('generate').querySelector('span').dataset.i18n='demo.prepare';
  const panel=document.createElement('details');
  panel.innerHTML='<summary>'+icon('stars',16)+'<span data-i18n="demo.chat"></span></summary>';
  panel.append(...ai.children);
  ai.append(panel);

  $('export').onclick=()=>{
    const project=structuredClone(current()),view=shot();
    const hint=handoffHint(project);
    modal(tr('export.choose'),`
      <p id="export-name"></p>
      <div class="targets">
        <button class="target" value="project"><span class="engine-icon">JSON</span>
          <span><strong>${tr('demo.project')}</strong><small>${hint?tr('compat.local'):tr('demo.resume')}</small></span>${icon('save')}</button>
        ${bundleButton(icon('export'))}
        ${movieButton(icon('export'))}
        <button class="target" value="card"><span class="engine-icon">PNG</span>
          <span><strong>${tr('card.title')}</strong><small>${tr('card.hint')}</small></span>${icon('export')}</button>
      </div>
      <p class="hint" id="handoff-note">${hint||tr('demo.local')}</p>
      <p class="privacy">${tr('demo.more')}</p>
      <a class="accent" href="${releases}" target="_blank" rel="noopener noreferrer">${tr('demo.download')} ↗</a>`);
    $('export-name').textContent=project.name;
    document.querySelector('.target[value=project]').onclick=()=>{
      $('save').click();$('dialog').close();
    };
    document.querySelector('.target[value=movie]').onclick=()=>moviePanel({project,view,slots:shots(),modal,download});
    document.querySelector('.target[value=bundle]').onclick=()=>
      bundlePanel({project,view,slots:shots(),modal,download,renderCard});
    document.querySelector('.target[value=card]').onclick=()=>
      cardPanel({project,view,modal,notice,download,renderCard});
  };
}
