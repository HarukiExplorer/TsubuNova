import {formats,hasFormat} from './formats.mjs';
import {tr} from './i18n.mjs';
import {globalLimits} from './project.mjs';

// Slots are local unless explicitly included in a view file or portable project.
// Keep only the five values needed to reproduce a shot, in radians and seconds.
export const viewsKey='tsubunova.views.1';
const count=3,halfPi=Math.PI/2;
const angle=x=>Math.atan2(Math.sin(x),Math.cos(x));
const within=(x,min,max)=>Number.isFinite(x)&&x>=min&&x<=max;

export function captureView({yaw,pitch,zoom,ortho},time) {
  if(!Number.isFinite(yaw)||!within(pitch,-halfPi,halfPi)||!within(zoom,.1,12)||
      typeof ortho!=='boolean'||!within(time,0,globalLimits.duration[2])) return null;
  return {yaw:Math.abs(yaw)<=Math.PI?yaw:angle(yaw),pitch,zoom,ortho,time};
}

const cleanSlot=row=>row&&typeof row==='object'?captureView(row,row.time):null;
export const maxViewBytes=2048;

export function readViews(data) {
  const empty=()=>Array(count).fill(null);
  if(typeof data!=='string'||data.length>maxViewBytes) return empty();
  try {
    const rows=JSON.parse(data);
    if(!Array.isArray(rows)||rows.length!==count) return empty();
    return rows.map(cleanSlot);
  } catch {return empty();}
}

// Unlike browser recovery, a file must be entirely valid before it replaces
// any saved view. Whitelist numeric camera fields in both directions.
export function parseViewFile(text) {
  const invalid=()=>{throw Error(tr('views.invalid'));};
  if(typeof text!=='string'||new TextEncoder().encode(text).length>maxViewBytes) invalid();
  let data;
  try {data=JSON.parse(text);} catch {invalid();}
  if(!hasFormat(data,formats.views)||!Array.isArray(data.slots)||
      data.slots.length!==count) invalid();
  const slots=data.slots.map(cleanSlot);
  if(!slots.some(Boolean)||slots.some((slot,i)=>!slot&&data.slots[i]!==null)) invalid();
  return slots;
}

export function serializeViews(slots) {
  return JSON.stringify({...formats.views,slots:slots.map(cleanSlot)},null,2)+'\n';
}

// The bundled path was authored for the six-second Moon Garden loop.
// Scale the example only. User-authored marks always keep their exact times.
export function sampleViews(text,duration) {
  return parseViewFile(text).map(slot=>({...slot,time:slot.time*(duration/6)}));
}

// Resolve in chronological order, leaving the artist's shortcut order intact.
export function cameraMove(rows,duration) {
  const keys=rows.filter(Boolean).sort((a,b)=>a.time-b.time);
  if(keys.length<2) return {reason:'views.needTwo'};
  if(keys.at(-1).time>duration) return {reason:'views.tooLong'};
  if(keys.some(k=>k.ortho!==keys[0].ortho)) return {reason:'views.projection'};
  if(keys.some((k,i)=>i&&k.time-keys[i-1].time<.05-1e-9)) return {reason:'views.spacing'};
  return {keys};
}

// Ease into each mark, travel across the short arc past ±180°, and use a
// constant proportional change in magnification instead of a linear zoom.
export function viewAt(keys,time) {
  if(time<=keys[0].time) return keys[0];
  const i=keys.findIndex(k=>k.time>=time);
  if(i<0) return keys.at(-1);
  const a=keys[i-1],b=keys[i];
  if(time===b.time) return b;
  const u=(time-a.time)/(b.time-a.time),s=u*u*(3-2*u);
  return {
    time,ortho:a.ortho,
    yaw:angle(a.yaw+angle(b.yaw-a.yaw)*s),
    pitch:a.pitch+(b.pitch-a.pitch)*s,
    zoom:Math.min(12,Math.max(.1,a.zoom*(b.zoom/a.zoom)**s))
  };
}

export function viewShortcut(e) {
  if(e.ctrlKey||e.metaKey||e.altKey||e.isComposing) return null;
  const digit=e.code?.match(/^Digit([123])$/)?.[1]??e.key;
  return /^[123]$/.test(digit)?{index:Number(digit)-1,save:e.shiftKey}:null;
}

export function bindViews({button,el,notice,download,current,duration,recall}) {
  const $=id=>document.getElementById(id);
  const toggle=$('views'),panel=$('view-panel'),marks=$('view-marks');
  let slots=readViews(),previous;
  try {slots=readViews(localStorage.getItem(viewsKey));} catch {}

  function refresh() {
    const length=duration();
    marks.replaceChildren();
    for(const slot of slots) if(slot&&slot.time<=length) {
      const tick=el('i');
      tick.style.left=slot.time/length*100+'%';
      marks.append(tick);
    }
    toggle.classList.toggle('has-views',slots.some(Boolean));
    if(!panel.hidden) render();
  }
  function show(open,focus=false) {
    panel.hidden=!open;
    toggle.setAttribute('aria-expanded',open);
    if(open) render();
    if(focus) (open?panel.querySelector('.view-slot'):toggle).focus({preventScroll:true});
  }
  function commit(next,index,action) {
    const undo=action==='views.undone';
    previous=undo?null:slots;
    slots=next;
    let saved=true;
    try {localStorage.setItem(viewsKey,JSON.stringify(slots));}
    catch {saved=false;}
    refresh();
    if(!panel.hidden) panel.querySelectorAll('.view-slot')[index].focus({preventScroll:true});
    const status=saved?tr(action??(slots[index]?'views.saved':'views.removed'),{n:index+1}):tr('views.temporary');
    if(panel.hidden) notice(status,saved?1300:3500);
    else $('view-status').textContent=status;
  }
  function change(index,slot) {
    const next=slots.slice();
    next[index]=slot;
    commit(next,index);
  }
  function save(i) {
    const slot=current();
    if(slot) change(i,slot);
  }
  function jump(i) {
    const slot=slots[i];
    if(!slot) return show(true,true);
    show(false,true);
    recall({...slot,time:Math.min(duration(),slot.time)});
    if(slot.time>duration()) notice(tr('views.clamped'));
  }
  function tool(title,symbol,action) {
    const b=button('',action,'plain',symbol);
    b.title=title;
    b.setAttribute('aria-label',title);
    return b;
  }
  function render() {
    const heading=el('div','view-heading');
    heading.append(el('strong','',tr('views.name')));
    if(previous) heading.append(button(tr('views.undo'),()=>commit(previous,0,'views.undone'),'plain','undo'));
    const saveFile=tool(tr('views.download'),'export',()=>{
      download(new Blob([serializeViews(slots)],{type:'application/json'}),'.views.json');
    });
    saveFile.disabled=!slots.some(Boolean);
    heading.append(saveFile);
    heading.append(tool(tr('views.close'),'close',()=>show(false,true)));
    panel.replaceChildren(heading);
    const degrees=x=>Math.round(x*180/Math.PI)+'°';
    for(const [i,slot] of slots.entries()) {
      const row=el('div','view-row'),n=i+1;
      const b=button('',()=>slot?jump(i):save(i),'view-slot');
      b.append(el('kbd','',String(n)));
      b.setAttribute('aria-label',tr(slot?'views.open':'views.save',{n}));
      b.title=tr(slot?'views.open':'views.save',{n});
      row.append(b);
      if(slot) {
        const label=el('span','view-label');
        const name=tr(slot.ortho?'ui.ortho':'ui.perspective');
        const timing=slot.time.toFixed(2)+' s';
        const info=degrees(slot.yaw)+' / '+degrees(slot.pitch)+' · '+slot.zoom.toFixed(2)+'×';
        label.append(el('span','',timing+' · '+name),el('small','',info));
        b.setAttribute('aria-description',[timing,name,info].join(', '));
        b.append(label);
        row.append(tool(tr('views.replace',{n}),'save',()=>save(i)),
          tool(tr('views.remove',{n}),'trash',()=>change(i,null)));
      } else b.append(el('span','',tr('views.empty')));
      panel.append(row);
    }
    const {keys,reason}=cameraMove(slots,duration());
    const play=button(tr('views.play'),()=>{
      if(!keys) return;
      show(false,true);
      recall(keys[0],keys);
    },'view-play','play');
    play.disabled=!keys;
    const empty=!slots.some(Boolean);
    const example=button(tr('views.example'),async()=>{
      example.disabled=true;
      try {
        const response=await fetch('/examples/MoonGarden.views.json');
        if(!response.ok) throw Error();
        const text=await response.text();
        // A manual save or a storage event can replace this panel while loading.
        if(example.isConnected&&!panel.hidden&&!slots.some(Boolean))
          commit(sampleViews(text,duration()),0,'views.loaded');
      } catch {
        if(example.isConnected) status.textContent=tr('views.unavailable');
      } finally {example.disabled=false;}
    },'view-play','orbit');
    const hint=el('p','view-hint',tr(reason??'views.ready'));
    const status=el('p','view-status');
    status.id='view-status';status.setAttribute('role','status');
    panel.append(empty?example:play,hint,el('p','view-keys',tr('views.shortcuts')),status);
  }
  toggle.onclick=()=>show(panel.hidden,true);
  for(const type of ['pointerdown','focusin']) document.addEventListener(type,e=>{
    if(!panel.hidden&&!panel.contains(e.target)&&!toggle.contains(e.target)) show(false);
  });
  window.addEventListener('storage',e=>{
    if(e.key!==viewsKey&&e.key!==null) return;
    slots=readViews(e.newValue);previous=null;
    refresh();
  });
  document.addEventListener('tsubunova:language',refresh);
  function keydown(e) {
    if(e.ctrlKey||e.metaKey||e.altKey||e.isComposing) return false;
    const slot=viewShortcut(e);
    if(slot) {
      if(!e.repeat) slot.save?save(slot.index):jump(slot.index);
    } else if(e.key.toLowerCase()==='v') {
      if(!e.repeat) show(panel.hidden,true);
    } else if(!panel.hidden&&e.key==='Escape') show(false,true);
    else return false;
    e.preventDefault();return true;
  }
  function load(text) {
    const rows=parseViewFile(text);
    show(true);
    commit(rows,0,'views.loaded');
  }
  return {refresh,keydown,load,snapshot:()=>structuredClone(slots),get open(){return !panel.hidden;}};
}
