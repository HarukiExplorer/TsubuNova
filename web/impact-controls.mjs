import {tr} from './i18n.mjs';
import {surfaces,propagation,residues,responseDefaults} from './response-geometry.mjs';
import {buildResponse} from './response-builder.mjs';
import {factoryPreview,factoryProject,studyInfo} from './impact-studies.mjs';
import {stillImpact} from './impact-camera.mjs';

const $=id=>document.getElementById('impact-'+id);
const text=id=>tr('impact.'+id);
const pick=(id,choices)=>`<label>${text(id)}<select id="impact-${id}">${choices.map(
  v=>`<option value="${v}">${text(v)}</option>`).join('')}</select></label>`;
const knob=(id,min,max,step,defaultValue)=>`<label>${text(id)}<span class="impact-value">
  <input id="impact-${id}" type="range" min="${min}" max="${max}" step="${step}" value="${defaultValue}">
  <output id="impact-${id}-out"></output></span></label>`;

export const impactTab=()=>`<button id="impact-open" aria-expanded="false" aria-controls="impact-settings">${text('title')}</button>`;
export const impactMarkup=()=>`<section id="impact-settings" hidden>
  <p id="impact-target"></p>
  ${pick('material',surfaces)}
  ${pick('path',propagation)}
  ${pick('residue',residues)}
  <label>${text('normal')}<span id="impact-axis">${['x','y','z'].map(id=>
    `<input type="number" id="impact-${id}" aria-label="${text('normal')} ${id.toUpperCase()}" min="-1" max="1" step="any" required>`).join('')}</span></label>
  <div id="impact-legs">
    ${knob('distance',40,180,1,105)}
    ${knob('heading',-180,180,1,25)}
  </div>
  <label id="impact-fit" hidden><input id="impact-trim" type="checkbox"><span></span></label>
  <div class="impact-actions">
    <button id="impact-reset" class="plain">${text('restore')}</button>
    <button id="impact-add" class="primary">${text('build')}</button>
  </div>
  <div class="hint" id="impact-caption"></div>
  <hr>
  <h2>${text('camera')}</h2>
  ${knob('shake',0,100,5,0)}
  ${knob('flash',0,100,5,0)}
  ${knob('freeze',0,120,5,0)}
  <div class="hint">${text('cameraInfo')}</div>
  <div role="status" id="impact-message"></div>
</section>`;

export function bindImpact({memory,scene,replace,audition,edit}) {
  const saved=new Map(),directions=['x','y','z'];
  const tab=$('open'),panel=$('settings'),parent=panel.parentElement;
  const label=parent.querySelector('.heading h2'),message=$('message');
  const style=()=>memory.style??stillImpact();
  const output=k=>{
    $(k+'-out').value=$(k).value+(k==='distance'?' cm':k==='heading'?'°':k==='freeze'?' ms':'%');
  };
  function showStyle(value) {
    memory.style={...value};
    for(const k of ['shake','flash','freeze']) {
      $(k).value=Math.round(value[k]*(k==='freeze'?1000:100));
      output(k);
    }
  }
  showStyle(style());
  for(const k of ['shake','flash','freeze']) $(k).oninput=()=>{
    output(k);
    memory.style={...style(),[k]:$(k).valueAsNumber/(k==='freeze'?1000:100)};
    edit();
  };
  function routes() {
    $('legs').hidden=$('path').value==='none';
    $('heading').closest('label').hidden=$('path').value==='reflect';
    output('distance');output('heading');
  }
  function surface() {
    const normal=$('material').value==='metal'?[-.7,0,.7]:[0,0,1];
    directions.forEach((key,i)=>{$(key).value=normal[i];});
  }
  function fit(reuse=false) {
    const {id,branch,project}=scene();
    $('fit').hidden=true;
    $('trim').checked=false;
    if(!id||!project) return;
    try {
      const {trimmed}=factoryPreview(id,branch,{path:$('path').value,residue:$('residue').value},project.skill);
      if(!trimmed) return;
      $('fit').querySelector('span').textContent=tr('impact.trim',{count:trimmed});
      $('fit').hidden=false;
      $('trim').checked=reuse&&saved.get(id)?.branch===branch;
    } catch { /* Preview reports invalid routes without blocking other edits. */ }
  }
  $('material').onchange=surface;
  $('path').onchange=()=>{routes();fit();};
  $('residue').onchange=()=>fit();
  for(const k of ['heading','distance']) $(k).oninput=()=>output(k);
  function refresh(routeOnly=false) {
    const {id,branch,project}=scene();
    if(!project) return;
    const entry=saved.get(id),spec=entry?.options??studyInfo(id)?.options??responseDefaults();
    $('target').textContent=tr('skill.'+branch)+' · '+project.skill.routes[branch];
    if(routeOnly) {fit();return;}
    for(const k of ['material','path','residue','heading','distance']) $(k).value=spec[k];
    directions.forEach((key,i)=>{$(key).value=spec.normal[i];});
    $('reset').disabled=!entry;
    $('caption').textContent=text(id?'factory':'append')+(entry?' · '+tr('skill.'+entry.branch):'');
    message.textContent='';
    routes();fit(true);
  }
  tab.onclick=()=>{
    panel.hidden=!panel.hidden;
    parent.classList.toggle('show-impact',!panel.hidden);
    tab.setAttribute('aria-expanded',!panel.hidden);
    label.textContent=panel.hidden?tr('try.events'):text('title');
    tab.textContent=panel.hidden?text('title'):tr('try.events');
    if(!panel.hidden) refresh(true);
  };
  function run(restore) {
    const {id,branch,project}=scene();
    if(!project) return;
    try {
      const prior=saved.get(id);
      const original=id?null:prior?.original??structuredClone(project);
      let next;
      if(restore) {
        next=id?factoryProject(id):structuredClone(original);
        next.skill=structuredClone(project.skill);
        replace(next);
        saved.delete(id);
      } else {
        if(directions.some(k=>!$(k).validity.valid)) throw Error(text('invalid'));
        const options={material:$('material').value,path:$('path').value,residue:$('residue').value,
          normal:directions.map(k=>$(k).valueAsNumber),heading:$('heading').valueAsNumber,
          distance:$('distance').valueAsNumber};
        if(id) {
          const {project:draft,trimmed}=factoryPreview(id,branch,options,project.skill);
          if(trimmed&&!$('trim').checked) throw Error(text('confirm'));
          next=draft;
        } else next=buildResponse({...original,skill:project.skill},branch,options);
        replace(next);
        saved.set(id,{original,options,branch});
      }
      refresh();
      message.textContent=restore?text('restored'):tr('impact.changed',{count:next.layers.length});
      audition();
    } catch(e) {message.textContent=e.message;}
  }
  $('add').onclick=()=>run(false);
  $('reset').onclick=()=>run(true);
  return {refresh,style,showStyle};
}
