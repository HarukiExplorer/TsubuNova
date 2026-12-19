import {recoveries,recoveryLimit} from './drafts.mjs';
import {tr,language} from './i18n.mjs';
import {validate,serializeProject} from './project.mjs';

const prefix='tsubunova.snapshot.1.';
const capacity=32;
const owned=k=>typeof k==='string'&&k.startsWith(prefix)&&/^[a-f0-9-]{36}$/.test(k.slice(prefix.length));
// A single write per snapshot, independent of autosave and other open editor tabs.
export function snapshots(storage) {
  function list() {
    const items=[];
    for(let i=0;i<storage.length;i++) {
      const key=storage.key(i);
      if(!owned(key)) continue;
      try {
        const {at,title,project}=JSON.parse(storage.getItem(key));
        if(!Number.isSafeInteger(at)||!Number.isFinite(new Date(at).getTime())||
          typeof title!=='string'||title.length>48||!title.trim()) throw Error();
        items.push({key,at,title,project:validate(project)});
      } catch {items.push({key,at:0});}
    }
    return items.sort((a,b)=>b.at-a.at);
  }
  return {list,
    save(title,project) {
      title=title.trim().slice(0,48)||project.name;
      if(list().length>=capacity) throw Error(tr('snap.full'));
      const key=prefix+crypto.randomUUID();
      storage.setItem(key,JSON.stringify({at:Date.now(),title,project:validate(project)}));
      return key;
    },
    remove(key) {
      if(!owned(key)) throw Error(tr('snap.invalid'));
      storage.removeItem(key);
    }
  };
}
export function bindProjects({modal,button,el,download,current,open,pin,notice,conflict,resume}) {
  const $=id=>document.getElementById(id);
  $('projects').onclick=()=>{
    modal(tr('snap.title'));
    const body=$('body'),name=el('input'),list=el('div','snapshot-list');
    const header=el('form','snapshot-form'),error=el('p','error');
    name.value=current().name;name.maxLength=48;name.setAttribute('aria-label',tr('snap.label'));
    header.append(name,button(tr('snap.save'),null,'primary','bookmark'));
    error.setAttribute('role','alert');
    if(conflict()) {
      const warning=el('div','draft-conflict');
      const latest=button(tr('draft.resume'),()=>run(()=>{resume();$('dialog').close();}));
      latest.id='draft-resume';
      warning.append(el('span','',tr('draft.explain')),latest);
      body.append(warning);
    }
    body.append(header,el('p','',tr('snap.hint')),error,list);
    function run(action) {
      error.textContent='';
      try {action(snapshots(localStorage));}
      catch(e) {error.textContent=e instanceof DOMException?tr('snap.storage'):e.message;}
    }
    function render(store) {
      list.replaceChildren();
      const recent=el('details','recent-drafts');
      recent.append(el('summary','',tr('draft.history',{count:recoveryLimit})));
      const history=recoveries(localStorage);
      if(history.length) list.append(recent);
      const entries=store.list();
      if(!entries.length) list.append(el('p','',tr('snap.empty')));
      for(const {key,title,at,project:p} of [...history,...entries]) {
        const row=el('div','snapshot-row'),info=el('div'),actions=el('div');
        info.append(el('strong','',title??tr('snap.invalid')));
        if(p) {
          const stamp=new Date(at).toLocaleString(language());
          info.append(el('small','',stamp+' · '+p.layers.length+' '+tr('ui.layers')+' · '+p.duration+' s'));
          actions.append(button(tr('snap.open'),()=>run(()=>{open(p);$('dialog').close();})),
            button(tr('tracks.compare'),()=>{pin(p,true);$('dialog').close();}),
            button('',()=>download(new Blob([serializeProject(p)],{type:'application/json'}),'.tsubunova.json',title),'plain','save'));
          actions.lastChild.title=tr('ui.save');
        }
        if(history.some(item=>item.key===key)) {
          row.append(info,actions);recent.append(row);continue;
        }
        const del=button('',()=>run(s=>{
          if(confirm(tr('snap.confirm',{name:title??tr('snap.invalid')}))) {
            s.remove(key);render(s);notice(tr('snap.removed'));
          }
        }),'plain','trash');
        del.title=tr('snap.delete');
        actions.append(del);row.append(info,actions);list.append(row);
      }
    }
    header.onsubmit=e=>{e.preventDefault();run(s=>{s.save(name.value,current());render(s);notice(tr('snap.saved'));});};
    run(render);name.select();
  };
}
