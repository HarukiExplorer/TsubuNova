import {tr} from './i18n.mjs';
import {colors,flatTone,toneLimits} from './tone.mjs';

const label=key=>tr('tone.'+key);

export function toneControls(root,{el,button,slider,params,disabled,update}) {
  const panel=el('details','tone-edit');
  panel.id='tone-edit';
  const summary=el('summary');
  const tools=el('div','tone-tools'),values=el('div');
  panel.append(summary,tools,values,el('div','hint',label('hint')));
  root.append(panel);
  const tone=()=>({...flatTone,...params.tone});
  const same=(a,b)=>Object.keys(flatTone).every(k=>a[k]===b[k]);
  function choose(value) {
    if(same(value,flatTone)) delete params.tone;
    else params.tone={...value};
    update();reflect();
  }
  const presets={flat:flatTone,...colors};
  function reflect() {
    const state=tone(),active=Object.keys(presets).find(k=>same(state,presets[k]));
    summary.textContent=label('title')+' · '+label(active??'custom');
    for(const b of tools.children) b.setAttribute('aria-pressed',String(b.value===active));
  }
  function draw() {
    values.replaceChildren();
    const state=tone();
    for(const [key,range] of Object.entries(toneLimits)) {
      const unit=key==='bass'||key==='treble'?'dB':key==='ratio'?':1':'×';
      const row=slider(state,key,[label(key),...range,unit],()=>choose(state));
      row.id='tone-'+key;
      for(const input of row.querySelectorAll('input')) input.disabled=disabled;
      values.append(row);
    }
    reflect();
  }
  for(const [key,value] of Object.entries(presets)) {
    const b=button(label(key),()=>{choose(value);draw();});
    b.value=key;b.disabled=disabled;
    tools.append(b);
  }
  draw();
}
