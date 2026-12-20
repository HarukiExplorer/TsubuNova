import {tr} from './i18n.mjs';
import {members} from './editing.mjs';
import {carriesTravel} from './timing.mjs';
import {times} from './pose.mjs';
import {poseTargets,pathEdit,transformEdit,worldControls,unit,dragCommand,snapPoints} from './manipulation.mjs';
import {drawGizmo} from './gizmo-draw.mjs';

const shortcuts={w:'move',e:'rotate',r:'scale',p:'path'};
export function bindGizmo({$,el,button,current,selected,marked,preview,commit,invalidate,
  clock,orbitMode,updatePlay,notice}) {
  const toggle=$('gizmo'),root=$('gizmo-overlay'),art=$('gizmo-guide'),tools=$('gizmo-tools');
  const caption=el('div','gizmo-caption'),readout=el('output','gizmo-readout');
  const buttons={},knobs=new Map(),pointList=el('select','gizmo-points');
  let active=false,mode='move',point=3,drag,frame;
  const settings={group:false,snap:false,magnet:false,range:false};
  const blocked=()=>document.body.classList.contains('simple-view')||$('stage').classList.contains('comparing');
  const indices=()=>settings.group&&mode!=='path'?(marked().length?marked():members(current(),selected())):[selected()];
  const coords=e=>{const b=root.getBoundingClientRect();return [e.clientX-b.left,e.clientY-b.top];};
  const rounded=n=>Number(n.toFixed(2)).toString();
  const localText=p=>p.map(rounded).join('  ')+' cm';
  function add(key,fn) {
    const b=button('',fn,'gizmo-tool',key==='path'?'curve3d':key==='group'?'layer':key==='range'?'box':key);
    b.id='gizmo-'+key;
    tools.append(b);buttons[key]=b;
  }
  for(const m of Object.values(shortcuts)) add(m,()=>show(m));
  pointList.id='gizmo-point';tools.append(pointList);
  pointList.onchange=()=>{point=+pointList.value;invalidate();};
  tools.append(el('i','gizmo-divider'));
  for(const k of Object.keys(settings)) add(k,()=>{
    settings[k]=!settings[k];refresh();invalidate();
  });
  add('floor',()=>{
    if(!frame) return;
    applyKey({move:[0,0,-frame.center[2]]});
  });
  tools.append(caption,readout);
  function label(b,name) {
    b.title=name;b.setAttribute('aria-label',name);
  }
  function refresh() {
    label(toggle,tr('gizmo.title')+' (W)');
    for(const [key,m] of Object.entries(shortcuts)) {
      label(buttons[m],tr('gizmo.'+m)+' ('+key.toUpperCase()+')');
      buttons[m].setAttribute('aria-pressed',m===mode);
    }
    caption.textContent=tr('gizmo.'+mode);
    for(const [key,value] of Object.entries(settings)) {
      label(buttons[key],tr('gizmo.'+key));
      buttons[key].setAttribute('aria-pressed',value);
    }
    label(buttons.floor,tr('gizmo.floor'));
    label(pointList,tr('gizmo.point'));
    pointList.replaceChildren(...['travel.from','path.start','path.end','travel.to'].map((key,i)=>
      new Option(['A','1','2','B'][i]+' · '+tr(key),String(i))));
    pointList.value=String(point);
    pointList.hidden=mode!=='path';
    buttons.group.disabled=mode==='path';
    buttons.floor.disabled=!['move','path'].includes(mode);
  }
  function show(value) {
    if(drag) finish(false);
    active=!!value&&!blocked();
    if(active) {mode=value;orbitMode(false);refresh();}
    toggle.setAttribute('aria-pressed',active);
    root.hidden=tools.hidden=!active;
    frame=null;invalidate();
  }
  toggle.onclick=()=>show(active?null:mode);
  document.addEventListener('tsubunova:language',()=>{refresh();invalidate();});
  $('mode-simple').addEventListener('click',()=>show(null));
  $('track-rows').addEventListener('change',invalidate);
  $('track-rows').addEventListener('click',invalidate);
  $('pick-none').addEventListener('click',invalidate);

  function edit(d,command) {
    return d.mode==='path'?pathEdit(d.base,d.index,d.point,command.move):transformEdit(d.base,d.indices,command);
  }
  function applyKey(cmd) {
    if(!frame||drag||frame.base!==current()||selected()!==frame.index) return;
    try {commit(edit(frame,cmd));}
    catch(e) {notice(e.message);}
  }
  function start(e,node) {
    if(drag||!frame||e.button!==0||frame.base!==current()||selected()!==frame.index) return;
    const {axis,point:k}=node.handle;
    if(k!==undefined) {point=k;pointList.value=String(k);}
    const center=k===undefined?frame.center:worldControls(frame.layer)[point];
    drag={...frame,center,axis,point,start:coords(e),node,pointer:e.pointerId,playing:clock.playing};
    node.setPointerCapture(e.pointerId);
    node.focus({preventScroll:true});
    e.preventDefault();e.stopPropagation();
    clock.playing=false;orbitMode(false);updatePlay();invalidate();
    root.classList.add('dragging');
  }
  function move(e) {
    const d=drag;
    if(!d||d.pointer!==e.pointerId) return;
    const xy=coords(e);
    if(Math.hypot(xy[0]-d.start[0],xy[1]-d.start[1])<2) {
      if(d.next) {d.next=null;preview(d.base);}
      d.error='';return;
    }
    const cmd=dragCommand(d,xy,settings.snap!==e.shiftKey?10:0,settings.magnet?d.targets:[]);
    if(!cmd) return;
    try {
      d.next=edit(d,cmd);
      d.error='';
      d.value=cmd.turn!==undefined?rounded(cmd.turn)+'°':cmd.scale!==undefined?'× '+rounded(cmd.scale):'';
      preview(d.next);
    } catch(error) {
      if(d.next) {d.next=null;preview(d.base);}
      d.error=error.message;invalidate();
    }
  }
  function finish(save) {
    const d=drag;
    if(!d) return;
    drag=null;
    root.classList.remove('dragging');
    if(d.node.hasPointerCapture(d.pointer)) d.node.releasePointerCapture(d.pointer);
    clock.playing=d.playing;updatePlay();
    if(current()!==d.base) {invalidate();return;}
    if(save&&d.next&&!d.error&&selected()===d.index) {
      try {commit(d.next);return;}
      catch(error) {notice(error.message);}
    }
    if(save&&d.error) notice(d.error);
    preview(current());
  }
  function keyMove(e,node) {
    if(!frame||drag||!['ArrowUp','ArrowRight','ArrowDown','ArrowLeft'].includes(e.key)) return;
    e.preventDefault();e.stopPropagation();
    const {axis,point:k}=node.handle;
    const sign=e.key==='ArrowUp'||e.key==='ArrowRight'?1:-1;
    const snap=settings.snap!==e.shiftKey;
    if(k!==undefined) {point=frame.point=k;pointList.value=String(k);}
    if(mode==='rotate') applyKey({axis:axis??2,turn:(snap?15:1)*sign});
    else if(mode==='scale') applyKey({scale:1+(snap?.1:.01)*sign});
    else applyKey({move:times(unit(axis??(e.key==='ArrowRight'||e.key==='ArrowLeft'?0:2)),(snap?10:1)*sign)});
  }
  function handle(key,p,text,color,meta) {
    let b=knobs.get(key);
    if(!b) {
      b=button('',null,'gizmo-knob');
      b.dataset.knob=key;
      b.onpointerdown=e=>start(e,b);
      b.onpointermove=move;
      b.onpointerup=e=>{if(drag?.pointer===e.pointerId) {move(e);finish(true);}};
      b.onlostpointercapture=b.onpointercancel=e=>{if(drag?.pointer===e.pointerId) finish(false);};
      b.onkeydown=e=>keyMove(e,b);
      root.append(b);knobs.set(key,b);
    }
    b.handle=meta;b.shown=true;b.hidden=false;
    if(b.textContent!==text) b.textContent=text;
    label(b,tr('gizmo.'+mode)+(text?' · '+text:'')+' · '+tr('gizmo.keys'));
    b.style.left=p[0]+'px';b.style.top=p[1]+'px';b.style.setProperty('--knob',color);
    b.classList.toggle('picked',meta.point===point||drag?.node===b);
  }
  function draw(cam) {
    if(!active) return;
    if(blocked()) {show(null);return;}
    const w=root.clientWidth,h=root.clientHeight;
    if(drag&&(current()!==drag.base||drag.index!==selected()||w!==drag.w||h!==drag.h)) finish(false);
    const project=drag?.next??current(),index=selected(),layer=project.layers[index],group=indices();
    for(const b of knobs.values()) b.shown=false;
    readout.classList.remove('issue');
    try {
      const {center:pivot}=poseTargets(project,group);
      if(mode==='path'&&!carriesTravel(layer)) throw Error(tr('travel.invalid'));
      const center=mode==='path'?worldControls(layer)[point]:pivot;
      const targets=settings.magnet?snapPoints(project,group):[];
      frame={cam,w,h,index,layer,center,mode,point,targets,range:settings.range,base:current(),indices:group};
      const visible=drawGizmo(art,frame,handle);
      const prefix=group.length>1?group.length+' ×  ':'';
      readout.textContent=drag?.error||(visible?prefix+(drag?.value||localText(center)):tr('gizmo.outside'));
      if(drag?.error) readout.classList.add('issue');
    } catch(e) {
      frame=null;
      art.getContext('2d').clearRect(0,0,w,h);
      readout.textContent=e.message;
      readout.classList.add('issue');
    }
    for(const b of knobs.values()) b.hidden=!b.shown&&drag?.node!==b;
  }
  function keydown(e) {
    if(blocked()||e.ctrlKey||e.metaKey||e.altKey||e.isComposing||e.target.matches('input,textarea,select,[contenteditable]')) return false;
    const key=e.key.toLowerCase();
    if(active&&key==='escape') {
      if(drag) finish(false);else show(null);
    } else if(Object.hasOwn(shortcuts,key)) show(shortcuts[key]);
    else return false;
    e.preventDefault();return true;
  }
  window.addEventListener('blur',()=>finish(false));
  refresh();
  return {draw,keydown,cancel:()=>finish(false)};
}
