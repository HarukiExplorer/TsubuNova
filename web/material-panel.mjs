import {tr} from './i18n.mjs';
import {materialNames,compatibleMaterial,materialSettings,identifyMaterial,materialRanges} from './materials.mjs';

const label=key=>tr('material.'+key);

export function bindMaterials({layer,source,adding,el,button,refresh}) {
  if(!compatibleMaterial(layer)) return ()=>{};
  const original=()=>({name:layer.name,shader:source.value,color:layer.color,endColor:layer.endColor});
  let before=original(),selection=identifyMaterial(layer),active=selection?.id;
  const values=selection?.values??{detail:1,cycles:1,power:1};
  const panel=el('section','material-picker'),head=el('div','material-heading');
  panel.id='material-picker';
  const reset=button(label('restore'),()=>{
    Object.assign(layer,before);source.value=before.shader;reset.disabled=true;
    selection=identifyMaterial(layer);active=selection?.id;
    Object.assign(values,selection?.values??{detail:1,cycles:1,power:1});
    preserve.checked=!!selection?.keepColors;
    reflect();refresh();
  },'plain');
  reset.id='material-reset';reset.disabled=true;
  head.append(el('strong','',label('title')),reset);
  const list=el('div','material-samples'),controls=el('div','material-controls');
  const line=el('label','material-preserve'),preserve=el('input');
  preserve.type='checkbox';preserve.id='material-preserve';preserve.checked=!!selection?.keepColors;
  preserve.onchange=update;
  line.append(preserve,document.createTextNode(label('keep')));
  for(const [i,id] of materialNames.entries()) {
    const item=button('',()=>{
      if(!active) before=original();
      active=id;update();
    },'material-sample');
    item.value=id;
    const icon=el('i');
    icon.style.backgroundSize=materialNames.length*100+'% 200%';
    icon.style.backgroundPosition=(100*i/(materialNames.length-1))+'% '+(layer.motion==='rock'?'100%':'0%');
    item.append(icon,el('span','',label(id)));list.append(item);
  }
  const fields=[];
  for(const [key,[min,max,step]] of Object.entries(materialRanges)) {
    const row=el('label'),bar=el('input'),value=el('output');
    bar.id='material-'+key;
    Object.assign(bar,{type:'range',min,max,step});
    bar.setAttribute('aria-label',label(key));
    bar.oninput=()=>{values[key]=bar.valueAsNumber;update();};
    row.append(document.createTextNode(label(key)),value,bar);controls.append(row);
    fields.push({key,bar,value});
  }
  function reflect() {
    for(const card of list.children) card.setAttribute('aria-pressed',String(card.value===active));
    controls.hidden=line.hidden=!active;
    for(const {key,bar,value} of fields) {
      bar.value=values[key];
      bar.style.setProperty('--val',100*(bar.valueAsNumber-bar.min)/(bar.max-bar.min)+'%');
      value.value=bar.value+(key==='cycles'?'':'×');
    }
  }
  function update() {
    if(!active) return;
    const style=materialSettings(active,layer.motion,values);
    source.value=style.shader;
    const palette=preserve.checked?before:style;
    layer.color=palette.color;layer.endColor=palette.endColor;
    if(adding) layer.name=label(active);
    reset.disabled=false;
    reflect();refresh();
  }
  panel.append(head,list,controls,line);
  source.parentElement.querySelector('label[for=source]').before(panel);
  reflect();
  return ()=>{
    if(!active) return;
    active=undefined;reflect();
  };
}
