import {compatibility} from './export-compatibility.mjs';
import {exportCosts} from './export-cost.mjs';
import {planUpdate} from './export-plan.mjs';
import {recordingChanges} from './sound.mjs';
import {tr} from './i18n.mjs';

export function compatibilityPanel() {
  return `<details id="compat">
    <summary>${tr('compat.label')}</summary>
    <label>${tr('compat.target')}
      <select id="compat-target">
        <option value="unreal">Unreal Engine 5.8</option>
        <option value="builtin">Unity 6 · Built-in</option>
        <option value="urp">Unity 6 · URP</option>
        <option value="hdrp">Unity 6 · HDRP</option>
        <option value="godot">Godot 4.8 .NET</option>
        <option value="pixi3d">PixiJS 3D</option>
      </select>
    </label>
    <div id="compat-status" role="status" aria-live="polite"></div>
    <ul id="compat-list"></ul>
    <p>${tr('compat.scope')}</p>
    <button class="primary" id="compat-go" disabled></button>
  </details>`;
}

// No server calls, device probing, audio mixing or writes until the user
// explicitly starts an export. Share the manifest read with the ZIP action.
export function bindCompatibility({project,pipeline,sound,update,run,dialog,busy,targetChanged}) {
  const panel=dialog.querySelector('#compat');
  const target=panel.querySelector('select'),go=panel.querySelector('button');
  const status=panel.querySelector('#compat-status'),list=panel.querySelector('ul');
  let revision=0;
  const unity=()=>['builtin','urp','hdrp'].includes(target.value);
  const engine=()=>unity()?'unity':target.value;
  async function refresh() {
    const token=++revision;
    if(!panel.open||!panel.isConnected||busy()) return;
    go.disabled=true;
    const selected=target.selectedOptions[0].textContent;
    const pixi=engine()==='pixi3d';
    go.textContent=pixi?tr('compat.pixi3d-preview'):tr('compat.save',{target:selected});
    status.textContent=tr('compat.checking');
    status.className='';
    list.replaceChildren();
    try {
      const source=pixi?undefined:await update();
      if(token!==revision||busy()||!panel.open||!panel.isConnected) return;
      const plan=planUpdate([project],engine(),unity()?pipeline.value:null,source);
      exportCosts(plan.projects,plan.engine);
      const result=compatibility(plan,pixi?null:sound.preflight());
      for(const check of result.checks) {
        const row=document.createElement('li');
        row.dataset.code=check.code;
        row.className=check.level;
        row.textContent=check.message;
        list.append(row);
      }
      const review=result.checks.some(row=>row.level==='attention');
      status.textContent=tr(review?'compat.review':'compat.ready');
      status.className=review?'review':'ready';
      go.disabled=false;
    } catch(error) {
      if(token!==revision||busy()||!panel.open||!panel.isConnected) return;
      status.className='blocked';
      status.textContent=tr('compat.blocked')+' · '+error.message;
    }
  }
  panel.ontoggle=refresh;
  go.onclick=()=>run(engine());
  function select() {
    targetChanged(engine());
    refresh();
  }
  pipeline.addEventListener('change',()=>{target.value=pipeline.value;select();});
  target.onchange=()=>{
    if(unity()) {
      pipeline.value=target.value;
      pipeline.dispatchEvent(new Event('change'));
    } else select();
  };
  recordingChanges.addEventListener('change',refresh);
  dialog.addEventListener('close',()=>recordingChanges.removeEventListener('change',refresh),{once:true});
  return {refresh,controls:[target,go]};
}
