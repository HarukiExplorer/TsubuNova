import {localLimit,shelfLimit} from './part-reuse.mjs';
import {variationTime} from './variations.mjs';
import {partAtlas} from './parts.mjs';
import {tr,language} from './i18n.mjs';
import {soundJob} from './sound.mjs';
import {packLimit,packRecordings,makePartPack,readPartPack,installPartPack} from './part-pack.mjs';

const $=id=>document.getElementById(id);
const fields={title:64,author:64,license:128,credits:512};

export function packActions() {
  return `<button id="pack-create" class="plain" disabled>${tr('pack.create')}</button>
    <button id="pack-open" class="plain">${tr('pack.open')}</button>
    <input id="pack-file" type="file" accept=".zip,application/zip" hidden>`;
}

// Use the gallery's renderer. One still at a time, without seeking a draft
// or starting sound. The text and checkboxes work even without a renderer.
async function drawCovers(dialog,list,items,thumbnail,signal) {
  let draw;
  try {draw=await thumbnail();} catch {return;}
  if(signal.aborted||!dialog.open||!list.isConnected) return;
  const rows=Array.from(list.children);
  const queue=new Set();
  let frame;
  function next() {
    frame=null;
    if(signal.aborted||!queue.size||!dialog.open||!list.isConnected) return;
    const row=queue.values().next().value;
    queue.delete(row);
    const {project}=items[rows.indexOf(row)];
    const canvas=row.querySelector('canvas');
    try {
      draw(project,variationTime(project),canvas);
      canvas.hidden=false;
    } catch {canvas.hidden=true;}
    observer.unobserve(row);
    if(queue.size) frame=requestAnimationFrame(next);
  }
  const observer=new IntersectionObserver(changes=>{
    if(signal.aborted) return;
    for(const {target,isIntersecting} of changes) {
      if(isIntersecting) queue.add(target);
      else queue.delete(target);
    }
    if(queue.size&&!frame) frame=requestAnimationFrame(next);
  },{root:list,rootMargin:'150px'});
  for(const row of rows) observer.observe(row);
  signal.addEventListener('abort',()=>{
    observer.disconnect();
    cancelAnimationFrame(frame);
  },{once:true});
}

// Keep the existing stack, orbit and playhead intact underneath this dialog.
export function bindPartPacks({root,active,entries,add,download,tell,el,pause,thumbnail}) {
  const create=$('pack-create'),open=$('pack-open'),input=$('pack-file');
  const dialog=el('dialog');dialog.id='part-pack';
  dialog.setAttribute('aria-labelledby','pack-heading');
  root.append(dialog);
  let busy=false,covers;
  dialog.oncancel=e=>{if(busy) e.preventDefault();};
  // The native close event is queued. It can arrive after the same dialog
  // has opened again, when a new set of covers is already waiting to draw.
  dialog.onclose=()=>{
    if(dialog.open) return;
    covers?.abort();
    dialog.replaceChildren();
  };

  function show(pack) {
    const importing=!!pack;
    const items=importing?pack.entries:entries();
    if(!items.length) return;
    covers?.abort();
    covers=new AbortController();
    pause();
    dialog.innerHTML=`<h2 id="pack-heading">${tr(importing?'pack.open':'pack.create')}</h2>
      <fieldset>
        <div id="pack-meta"></div>
        <label class="pack-all"><input type="checkbox" id="pack-all"> ${tr('pack.all')}
          <span id="pack-count"></span></label>
        <div id="pack-items"></div>
        <details id="pack-sources" hidden><summary>${tr('pack.origins')}</summary></details>
        <p class="hint" id="pack-notice"></p>
        <label id="pack-opt" hidden><input id="pack-audio" type="checkbox">
          <span>${tr(importing?'pack.link':'pack.permission')}</span></label>
      </fieldset>
      <div id="pack-status" role="status"></div>
      <div class="buttons"><button id="pack-close">${tr('main.cancel')}</button>
        <button class="primary" id="pack-go">${tr(importing?'pack.add':'pack.save')}</button></div>`;
    const meta=$('pack-meta'),list=$('pack-items'),all=$('pack-all'),go=$('pack-go');
    const audio=$('pack-audio'),cancel=$('pack-close'),status=$('pack-status');
    for(const [key,limit] of Object.entries(fields)) {
      if(importing&&!pack.info[key]) continue;
      const label=el(importing?'div':'label','',tr(importing&&key==='credits'?'pack.note':'pack.'+key));
      const value=el(importing?'span':'input');
      value.id='pack-'+key;
      if(importing) value.textContent=pack.info[key];
      else {
        value.maxLength=limit;
        value.autocomplete='off';
        value.required=key!=='credits';
      }
      label.append(value);meta.append(label);
    }
    const sources=$('pack-sources'),groups=new Map();
    const checks=items.map(({project,credit})=>{
      const row=el('label'),box=el('input'),text=el('span','',project.name);
      box.type='checkbox';box.checked=importing;box.onchange=refresh;
      const canvas=el('canvas');
      canvas.setAttribute('aria-hidden','true');canvas.hidden=true;
      canvas.width=partAtlas.width;canvas.height=partAtlas.height;
      text.append(el('small','',tr('parts.summary',{layers:project.layers.length,
        count:project.layers.reduce((n,l)=>n+(l.enabled?l.count:0),0).toLocaleString(language()),
        seconds:+project.duration.toFixed(2)})));
      const key=JSON.stringify(credit);
      if(credit&&key!==JSON.stringify(pack?.info)) {
        if(!groups.has(key)) {
          const number=groups.size+1;
          groups.set(key,number);
          const note=[credit.title,credit.author,credit.license,credit.credits].filter(Boolean).join(' · ');
          sources.append(el('p','','['+number+'] '+note));
        }
        text.prepend(el('b','','['+groups.get(key)+'] '));
      }
      row.append(box,canvas,text);list.append(row);
      if(project.layers.some(l=>l.sfx?.sample)) row.append(el('i','','WAV'));
      return box;
    });
    sources.hidden=!groups.size;
    sources.open=importing&&!!groups.size;
    const selection=()=>items.filter((_,i)=>checks[i].checked);
    const originals=ids=>pack.audio.filter(item=>ids.includes(item.expected));
    function refresh() {
      const chosen=selection(),n=chosen.length,ids=packRecordings(chosen);
      const supplied=importing?originals(ids).length:ids.length;
      const max=Math.min(items.length,shelfLimit);
      for(const box of checks) box.disabled=n>=max&&!box.checked;
      all.checked=n===max;
      all.indeterminate=n>0&&!all.checked;
      $('pack-count').textContent=n+' / '+max;
      $('pack-notice').textContent=tr(importing?'pack.readHint':'pack.writeHint',{n:ids.length,count:supplied});
      $('pack-opt').hidden=!supplied;
      // Changing the selection invalidates consent for its original files.
      audio.checked=false;
      status.textContent='';
      go.disabled=!n;
    }
    if(items.length>shelfLimit) all.nextSibling.textContent=' '+tr('pack.first',{n:shelfLimit})+' ';
    all.onchange=()=>{
      for(const [i,box] of checks.entries()) box.checked=all.checked&&i<shelfLimit;
      refresh();
    };
    cancel.onclick=()=>dialog.close();
    go.onclick=async()=>{
      const chosen=selection();
      if(busy||!chosen.length) return;
      for(const field of meta.querySelectorAll('input')) if(!field.reportValidity()) return;
      const includeAudio=audio.checked;
      busy=true;go.disabled=cancel.disabled=dialog.querySelector('fieldset').disabled=true;
      status.className='';status.textContent=tr('bundle.working');
      try {
        if(importing) {
          const selected={entries:chosen,audio:originals(packRecordings(chosen))};
          const result=await installPartPack(selected,entries(),{includeAudio,job:soundJob,capacity:localLimit,
            save:parts=>{
              if(!active()||!dialog.open) throw Error(tr('reuse.storage'));
              return add(parts);
            }});
          tell(tr('pack.imported',result));
        } else {
          const info=Object.fromEntries(Object.keys(fields).map(k=>[k,$('pack-'+k).value]));
          const blob=await makePartPack(chosen,info,{includeAudio,getOriginal:id=>soundJob('original',null,{id})});
          if(!active()||!dialog.open) return;
          download(blob,'.tsubunova-pack.zip',info.title.trim());
          tell(tr('pack.downloaded',{n:chosen.length}));
        }
        dialog.close();
      } catch(e) {status.className='error';status.textContent=e.message;}
      finally {
        busy=false;go.disabled=cancel.disabled=false;
        if(dialog.open) dialog.querySelector('fieldset').disabled=false;
      }
    };
    refresh();
    dialog.showModal();drawCovers(dialog,list,items,thumbnail,covers.signal);
  }
  create.onclick=()=>show();
  open.onclick=()=>input.click();
  input.onchange=()=>{const file=input.files[0];input.value='';load(file);};
  async function load(file) {
    if(!file||busy||open.disabled||dialog.open) return;
    create.disabled=open.disabled=true;
    tell(tr('bundle.working'));
    try {
      if(file.size>packLimit) throw Error(tr('pack.invalid'));
      const pack=await readPartPack(new Uint8Array(await file.arrayBuffer()));
      if(active()) {tell();show(pack);}
    } catch(e) {if(active()) tell(e.message,true);}
    finally {open.disabled=false;create.disabled=!entries().length;}
  }
  return {load,get open(){return dialog.open;},refresh(){create.disabled=open.disabled||!entries().length;}};
}
