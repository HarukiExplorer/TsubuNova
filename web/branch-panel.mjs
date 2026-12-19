import {tr} from './i18n.mjs';
import {timeline} from './timing.mjs';
import {branchIndices,selectionStart,extractSelection,localLimit} from './part-reuse.mjs';
import {openLibrary} from './part-store.mjs';

// Editing this form never rewires the source. It only creates a shelf entry.
// The existing Parts renderer previews it before the artist can apply it.
export function saveSelection(p,root,indices,{el,button,modal,openParts}) {
  const chosen=new Set(indices??branchIndices(p,root));
  const times=timeline(p.layers);
  const initial=p.layers[root].name;
  modal(tr('branch.title'));
  const form=el('form','branch-save'),name=el('input'),list=el('div','branch-list');
  name.id='branch-name';name.maxLength=48;name.required=true;name.value=initial;
  name.setAttribute('aria-label',tr('reuse.name'));
  const summary=el('div','branch-summary'),error=el('div','error'),footer=el('div','buttons');
  const submit=button(tr('branch.save'),null,'primary','save');
  submit.id='branch-save';error.setAttribute('role','alert');
  summary.setAttribute('role','status');
  let shelf,saving=false;
  openLibrary().then(result=>{
    shelf=result;
    if(result.readOnly) error.textContent=tr('reuse.unavailable');
    refresh();
  });
  const rows=p.layers.map((layer,i)=>{
    const row=el('label'),box=el('input'),stamp=el('time');
    box.type='checkbox';box.checked=chosen.has(i);
    box.onchange=()=>{if(box.checked) chosen.add(i);else chosen.delete(i);refresh();};
    const title=el('span','',layer.name);
    title.title=layer.name;
    const origin=el('small');
    row.append(box,title,origin,stamp);list.append(row);
    return {stamp,row,origin};
  });
  function refresh() {
    const first=selectionStart(times,[...chosen]);
    for(const [i,{stamp,row,origin}] of rows.entries()) {
      const selected=chosen.has(i);
      const layer=p.layers[i];
      const parent=layer.trigger;
      row.classList.toggle('included',selected);
      const offset=selected?(times[i].delay??0)-first:0;
      stamp.textContent=selected?'+'+offset.toFixed(3)+' s':'—';
      origin.textContent=selected&&chosen.has(parent)?'↳ '+p.layers[parent].name:'';
      origin.title=origin.textContent;
    }
    const roots=[...chosen].filter(i=>!chosen.has(p.layers[i].trigger)).length;
    summary.textContent=tr('branch.timing',{count:chosen.size,roots});
    submit.disabled=!chosen.size||!shelf||shelf.readOnly||saving;
  }
  form.onsubmit=async e=>{
    e.preventDefault();
    if(submit.disabled) return;
    saving=true;refresh();
    try {
      const entries=shelf.entries;
      if(entries.length>=localLimit) throw Error(tr('reuse.full'));
      const {project}=extractSelection(p,[...chosen],name.value.trim());
      const id='mine-'+crypto.randomUUID();
      await shelf.save([{id,project},...entries]);
      if(form.isConnected) openParts(id);
    } catch(e) {error.textContent=e instanceof DOMException?tr('reuse.storage'):e.message;saving=false;refresh();}
  };
  footer.append(submit);
  form.append(name,el('p','',tr('branch.hint')),list,summary,error,footer);
  document.getElementById('body').append(form);
  refresh();name.select();
}
