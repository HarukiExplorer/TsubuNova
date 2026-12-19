import {language,languageKey,setLanguage,tr,translatePage} from './i18n.mjs';
import {review,referenceSheet} from './review.mjs';
import {bindInspector,cleanName} from './inspector.mjs';
import {timeline,removeLayers,previewStep} from './timing.mjs';
import {createAudition,recordingChanges,recordingStatus} from './sound.mjs';
import {drawGuides} from './force-panel.mjs';
import {createHistory} from './history.mjs';
import {createDrafts} from './drafts.mjs';
import {bindTracks} from './tracks.mjs';
import {maxBundleBytes,readBundle} from './bundle.mjs';
import {openBundlePanel} from './bundle-panel.mjs';
import {maxCardBytes,parseCard} from './card.mjs';
import {bindProjects} from './projects.mjs';
import {editTargets,mergeEdit,protectLocked} from './editing.mjs';
import {bindViews,captureView,viewAt} from './views.mjs';
import {imageHeader} from './image-import.mjs';
import {bindMixer} from './mixer-panel.mjs';
import {bindCast} from './action-panel.mjs';
import {bindAssets} from './model-panel.mjs';
import {bindVariations} from './variant-panel.mjs';
import {bindParts} from './parts-editor.mjs';
import {saveSelection} from './branch-panel.mjs';
import {bindShaderEditor} from './shader-panel.mjs';
import {bindLive} from './live-panel.mjs';
import {effectId,validEffectId} from './effect-id.mjs';
import {bindDialogs} from './dialogs.mjs';
import {icon,decorate} from './icons.mjs';
import {kernel,camera,createRenderer} from './renderer.mjs';
import {presets,makeLayer} from './presets.mjs';
import {lookDefaults,requireShader,globalLimits,total,validate,validatedSnapshot,parseProject,handoff,serializeProject} from './project.mjs';

const $=id=>document.getElementById(id);
const el=(tag,cls,text)=>{
  const node=document.createElement(tag);
  node.className=cls||'';
  if(text!==undefined) node.textContent=text;
  return node;
};
function button(text,fn,cls='',symbol='') {
  const node=el('button',cls,text);
  if(symbol) node.insertAdjacentHTML('afterbegin',icon(symbol,16));
  node.onclick=fn;
  return node;
}
let timer;
function notice(message,ms=3400) {
  clearTimeout(timer);
  $('status').textContent=message;
  $('status').hidden=false;
  if(ms) timer=setTimeout(()=>$('status').hidden=true,ms);
}
try {setLanguage(localStorage.getItem(languageKey));} catch {}
// The static build defines import.meta.webDemo at compile time so neither
// a URL nor browser preferences can enable local server features.
const demo=location.hash.slice(1)||(import.meta.webDemo?'weave':'');
const examples={
  weave:['AuroraWeave','nodes.weavePrompt'],
  cascade:['EmberCascade','force.prompt'],
  relay:['PulseRelay','flow.prompt'],
  stone:['Stone','main.stonePrompt'],
  shader:['AstralBloom','main.shaderPrompt'],
  helix:['AzureHelix','main.helixPrompt'],
  garden:['MoonGarden','main.gardenPrompt']
};
if(import.meta.webDemo) {
  document.body.inert=true;
  const {bindDemo}=await import('../demo/editor.mjs');
  bindDemo({modal,notice,download,shots:()=>views.snapshot(),current:()=>project,shot:()=>captureView(view,time),load:loadSample});
}
translatePage();
decorate();
const canvas=$('view');
let core, draw, bytes;
try {
  bytes=await (await fetch('/tsubunova.wasm')).arrayBuffer();
  core=await kernel(bytes);
  draw=createRenderer(canvas,core);
} catch(e) {
  if(import.meta.webDemo) document.body.inert=false;
  notice(tr('main.init',{error:e.message}),0);
  throw e;
}
async function readSample(id) {
  if(!Object.hasOwn(examples,id)) return null;
  const response=await fetch('/examples/'+examples[id][0]+'.tsubunova.json');
  if(!response.ok) throw Error(tr('demo.loadError'));
  return validate(await response.json());
}
function usePrompt(id) {
  const unchanged=!defaultPrompt||$('prompt').value===tr(defaultPrompt);
  defaultPrompt=Object.hasOwn(examples,id)?examples[id][1]:'ui.defaultPrompt';
  if(unchanged) $('prompt').value=tr(defaultPrompt);
  $('custom-shader').checked=['stone','shader','weave'].includes(id);
}
async function loadSample(id) {
  const before=snapshot();
  const next=await readSample(id);
  if(!next||dialog.open||snapshot()!==before) return;
  details.select(id==='cascade'?'forces':'basic');
  replace(next);
  if(id==='relay') openRelay();
  usePrompt(id);
  repeatPreview=true;
  $('loop').setAttribute('aria-pressed','true');
}
let defaultPrompt,example;
try {example=await readSample(demo);}
catch {notice(tr('demo.loadError'));}
usePrompt(demo);
const presetTitle=p=>tr('preset.'+p.name.toLowerCase().replaceAll(' ','-'));
$('language').onchange=()=>{
  const followExample=$('prompt').value===tr(defaultPrompt);
  setLanguage($('language').value);
  try {localStorage.setItem(languageKey,language());} catch {}
  translatePage();
  if(followExample) $('prompt').value=tr(defaultPrompt);
  for(const [i,card] of [...$('cards').children].entries())
    card.querySelector('span').textContent=presetTitle(cards[i]);
  if(document.body.classList.contains('wide')) $('fullscreen').title=tr('main.collapse');
  if($('generate').hasAttribute('aria-busy')) $('generate').textContent=tr('main.generating');
  $('status').hidden=true;
  renderCount();renderLayers();inspector();updatePlay();showSound();scheduleAngleCheck();
  document.dispatchEvent(new Event('tsubunova:language'));
};
const cards=presets;
let project=structuredClone(example||presets[0]),selected=0;
const storage='tsubunova.studio.1'+(example?'.'+demo:'');
let repeatPreview=!!example;
const drafts=createDrafts(storage);
try {
  // If navigation timing is unavailable, favor the recoverable tab copy.
  const navigation=performance.getEntriesByType?.('navigation')?.[0];
  project=drafts.load(!navigation||navigation.type==='reload'||navigation.type==='back_forward')??project;
  selected=Math.min(selected,project.layers.length-1);
} catch { notice(tr('main.restore')); }

let time=Math.min(.3,project.duration),playing=true,grid=true,dirty=true;
const initialCamera=()=>({yaw:.46,pitch:.27,zoom:1,ortho:false});
let view=initialCamera();
function thumbnails() {
  $('preset-count').textContent=String(cards.length).padStart(2,'0');
  for(const [index,p] of cards.entries()) {
    const item=button('',()=>replace(structuredClone(p)),'card');
    const img=el('div','card-preview');
    img.style.backgroundPositionY=index*100/Math.max(1,cards.length-1)+'%';
    const check=el('i');
    check.innerHTML=icon('check',12);
    item.append(img,el('span','',presetTitle(p)),check);
    $('cards').append(item);
  }
}
thumbnails();

const snapshot=()=>serializeProject(project);
const cardSnapshots=cards.map(serializeProject);
const revisions=createHistory(snapshot(),drafts.save,()=>notice(tr('main.autosave')));
function draftStatus() {
  const badge=$('draft-status'),wav=recordingStatus(project);
  badge.dataset.state=drafts.status;
  badge.toggleAttribute('data-missing',wav==='missing');
  badge.textContent=tr('draft.'+drafts.status)+(wav?' · '+tr('draft.'+wav):'');
  badge.title=wav==='missing'?tr('sound.missing'):wav?tr('draft.audio'):tr('draft.hint');
}
$('draft-status').onclick=()=>$('projects').click();
document.addEventListener('tsubunova:language',draftStatus);
recordingChanges.addEventListener('change',draftStatus);
window.addEventListener('storage',e=>{
  if(e.key!==storage&&e.key!==null) return;
  drafts.check();draftStatus();
});
historyControls();
let angleTimer,angleRequest;
const scheduleAngleCheck=import.meta.webDemo?()=>{}:checkAngles;
function checkAngles() {
  clearTimeout(angleTimer);
  angleRequest?.abort();
  const button=$('quality');
  delete button.dataset.angles;
  button.title=tr('ui.qualityTitle');
  button.removeAttribute('aria-description');
  // Use only committed edits. Scrubbing, dragging and rendering do not
  // trigger more checks, and a stale result cannot replace a newer one.
  angleTimer=setTimeout(async()=>{
    const request=angleRequest=new AbortController();
    const before=snapshot();
    try {
      const result=await (await post('check-angles',project,request.signal)).json();
      if(request.signal.aborted||snapshot()!==before) return;
      const issue=result.warnings[0];
      button.dataset.angles=issue?'warn':'ok';
      button.title=issue?.message??tr('surface.checked',{ratio:(result.retention*100).toFixed(1)});
      button.setAttribute('aria-description',button.title);
      if(issue&&!dialog.open) notice(issue.message,6200);
    } catch(error) {
      if(request.signal.aborted||snapshot()!==before) return;
      button.title=tr('surface.failed',{error:error.message});
      button.setAttribute('aria-description',button.title);
    }
  },650);
}
function historyControls() {
  draftStatus();
  $('undo').disabled=!revisions.canUndo;
  $('redo').disabled=!revisions.canRedo;
  for(const [i,card] of [...$('cards').children].entries())
    card.classList.toggle('active',cardSnapshots[i]===revisions.current);
}
function record() {
  // Inspector controls preview in place. Restore the last committed snapshot
  // if releasing a slider would alter a locked descendant or exceed a limit.
  try {
    const text=validatedSnapshot(project);
    if(project.layers.some(l=>l.locked)) protectLocked(JSON.parse(revisions.current),project);
    publish(text);
  } catch(e) {
    restore(JSON.parse(revisions.current));
    notice(e.message);
  }
}
function publish(next) {
  if(!revisions.push(next)) return;
  historyControls();labels();tracks.render();scheduleAngleCheck();
}
function restore(previous) {
  if(!previous) return;
  tracks.reset();project=previous;
  selected=Math.min(selected,project.layers.length-1);
  time=Math.min(time,project.duration);
  historyControls();update();scheduleAngleCheck();
}
$('undo').onclick=()=>restore(revisions.undo());
$('redo').onclick=()=>restore(revisions.redo());
function replace(p) {
  const next=validatedSnapshot(p);draw.prepare(p);
  tracks.reset();repeatPreview=false;project=p;lodDistance=0;
  selected=Math.max(0,p.layers.findIndex(l=>l.enabled&&l.motion==='shader'));
  time=0;playing=true;
  resetCamera();
  publish(next);update();
  $('layers').children[selected]?.scrollIntoView({block:'nearest'});
}
function resetCamera() {
  view=initialCamera();
  $('angle').value='diagonal';orbitMode(false);
  $('projection').value='perspective';
  dirty=true;
}
let revision=0,displayed=project,lodDistance=0;
function preview(p) {
  revision++;
  displayed=tracks.shown(p);
  core.set(displayed);renderCount();
  dirty=true;
}
function sync() {
  timing();
  preview(project);
}
function choose(i,cue) {
  selected=i;
  if(cue) details.select('animation');
  renderLayers();inspector(cue);
  $('layers').children[i]?.scrollIntoView({block:'nearest'});
}
function commit(p,i=selected) {
  const next=validatedSnapshot(p);
  protectLocked(project,p);
  selected=i;project=p;
  publish(next);update();
}
function seek(t) {
  cancelMove();time=Math.min(project.duration,Math.max(0,t));playing=false;updatePlay();dirty=true;
}
const tracks=bindTracks({current:()=>project,selected:()=>selected,button,el,notice,
  select:choose,commit,preview,seek,savePart:(index,indices)=>
    saveSelection(project,index,indices,{el,button,modal,openParts})});
let referenceA,pair,comparing=false,comparisonId=0;
function labels() {
  $('label-a').textContent='A · '+(referenceA?.name??'');
  $('label-b').textContent='B · '+project.name;
}
async function compare(on) {
  const id=++comparisonId;
  try {
    if(on) {
      referenceA??=revisions.previous()??structuredClone(project);
      if(!pair) {
        const other=await kernel(bytes);
        if(id!==comparisonId) return;
        pair={core:other,draw:createRenderer($('baseline'),other)};
      }
      pair.draw.prepare(referenceA);pair.core.set(referenceA);labels();
    }
  } catch(e) {notice(e.message);on=false;}
  comparing=on;
  $('baseline').hidden=$('compare-labels').hidden=!on;
  $('stage').classList.toggle('comparing',on);
  $('compare').setAttribute('aria-pressed',on);
  revision++;dirty=true;
}
function pin(p,show=comparing) {
  referenceA=structuredClone(p);
  notice(tr('tracks.pinned',{name:p.name}));
  if(show||comparing) compare(show);
}
$('pin-a').onclick=()=>pin(project);
$('compare').onclick=()=>compare(!comparing);
function acceptEdit(p,base) {
  if(!base) {replace(p);return;}
  validate(p);draw.prepare(p);
  if(!comparing) pin(base);
  tracks.reset();
  time=Math.min(time,p.duration);
  commit(p,Math.min(selected,p.layers.length-1));
}
function renderCount() {
  const count=displayed.layers.reduce((n,l)=>l.enabled?n+l.count:n,0);
  if(!displayed.lod) lodDistance=0;
  const kept=lodDistance>0?core.lodCount(lodDistance):count;
  const label=(kept<count?kept.toLocaleString(language())+' / ':'')+count.toLocaleString(language());
  $('count').textContent=tr('main.count',{count:label})+
    (lodDistance>0?' · LOD '+lodDistance.toFixed(1)+' m':'');
}
function update() {
  $('name').value=project.name;
  $('loop').setAttribute('aria-pressed',project.loop||repeatPreview);
  $('end').textContent=project.duration.toFixed(2)+' s';
  $('scrub').max=project.duration;
  cancelMove();
  views.refresh();labels();
  sync();renderLayers();inspector();renderTimeline();updatePlay();
}
function timing() {
  const l=timeline(project.layers)[selected], start=l.delay??0;
  const oneShot=!['vortex','orbit','drift','rain','fountain'].includes(l.motion);
  const length=Math.max(0,Math.min(project.duration-start,oneShot?l.life+(l.motion==='volume'?l.linger??0:0):project.duration));
  Object.assign($('layer-window').style,{left:Math.min(100,100*start/project.duration)+'%',width:100*length/project.duration+'%',background:l.color});
}
function renderLayers() {
  timing();tracks.render();
  $('layers').replaceChildren();
  $('amount').textContent=project.layers.length;
  $('remove').disabled=project.layers.length===1||!!project.layers[selected].locked;
  $('duplicate').disabled=project.layers.length>=24||total(project)+project.layers[selected].count>8192;
  $('add').disabled=project.layers.length>=24||total(project)>=8192;
  $('add-shader').disabled=$('add').disabled;
  const max3d=project.layers.filter(l=>['rock','volume','debris'].includes(l.motion)).length>=6;
  $('add-rock').disabled=$('add-volume').disabled=$('add').disabled||max3d;
  project.layers.forEach((layer,i)=>{
    const row=el('div','layer'+(i===selected?' active':'')+(layer.enabled?'':' muted'));
    const title=button('',()=>choose(i),'layer-name',layer.locked?'lock':layer.motion);
    title.children[0].style.color=layer.color;
    title.append(el('span','',layer.name));
    title.title=layer.group?layer.group+' / '+layer.name:layer.name;
    const show=button('',()=>{
      layer.enabled=!layer.enabled;
      record();renderLayers();sync();
    },'plain',layer.enabled?'eye':'hidden');
    show.disabled=!!layer.locked;
    show.title=tr(layer.enabled?'main.hide':'main.show',{name:layer.name});
    row.append(title,el('small','',layer.motion==='rock'?'3D':layer.count.toLocaleString(language())),show);
    $('layers').append(row);
  });
}
function addLayer(copy) {
  const l=copy ? structuredClone(project.layers[selected]) :
    makeLayer(tr('main.newLayer'),'drift','#ffc172','#ff6542',{count:Math.min(8192-total(project),120)});
  if(copy) {l.name=tr('main.copy',{name:l.name.slice(0,43)});delete l.locked;}
  try {validate({...project,layers:[...project.layers,l]});} catch(e) {notice(e.message);return;}
  selected=project.layers.push(l)-1;
  record();update();
  $('layers').scrollTop=$('layers').scrollHeight;
}
function addSpatial(motion) {
  const stone=motion==='rock';
  const layer=makeLayer(stone?tr('motion.rock'):tr('motion.fireball'),motion,stone?'#ff822b':'#ffcb7e','#ec3610',{
    count:stone?1:Math.min(1024,8192-total(project)),size:Math.round(Math.min(90,project.span*(stone?.17:.071))*10)/10,
    spread:.65,radius:0,height:0,offset:project.focus,life:Math.min(project.duration,20),turns:stone?1:.78
  });
  const candidate={...project,layers:[...project.layers,layer]};
  if(!stone&&!candidate.look) candidate.look={...lookDefaults};
  try {validate(candidate);} catch(e) {notice(e.message);return;}
  project=candidate;
  selected=project.layers.length-1;
  time=0;playing=true;record();update();
  $('layers').scrollTop=$('layers').scrollHeight;
}
$('add-rock').onclick=()=>addSpatial('rock');
$('add-volume').onclick=()=>addSpatial('volume');
$('add').onclick=()=>addLayer(false);
$('duplicate').onclick=()=>addLayer(true);
$('remove').onclick=()=>{
  if(project.layers[selected].locked) return;
  const removed=[selected],next={...project,layers:removeLayers(project.layers,removed)};
  try {
    protectLocked(project,validate(next),removed);
    tracks.reset();project=next;
    selected=Math.min(selected,project.layers.length-1);
    publish(snapshot());update();
  } catch(e) {notice(e.message);}
};
function slider(obj,key,[label,min,max,step,unit,barMax=max],onInput,onEnd,fallback=0) {
  const row=el('div','params'), bar=el('input'), number=el('input');
  bar.type='range';number.type='number';
  const box=el('label','control-value');
  box.append(number);
  if(unit) box.append(el('small','',unit));
  row.append(el('span','',label),bar,box);
  for(const input of [bar,number]) {
    Object.assign(input,{min,max:input===bar?barMax:max,step,value:obj[key]??fallback});
    input.setAttribute('aria-label',input===bar?tr('main.slider',{label}):label);
  }
  const paint=()=>bar.style.setProperty('--val',100*(Math.min(barMax,obj[key]??fallback)-min)/(barMax-min)+'%');
  paint();
  bar.oninput=()=>{
    obj[key]=Number(bar.value);
    number.value=bar.value;
    paint();onInput?.();
  };
  bar.onchange=()=>onEnd?.();
  number.onchange=()=>{
    let value=number.value===''?obj[key]:Math.min(max,Math.max(min,number.valueAsNumber));
    if(!Number.isFinite(value)) value=obj[key]??fallback;
    obj[key]=step===1?Math.round(value):Number(value.toFixed(4));
    number.value=bar.value=obj[key];
    paint();onInput?.();onEnd?.();
  };
  number.onkeydown=e=>{if(e.key==='Enter')number.blur();};
  return row;
}
if(demo==='cascade') selected=Math.max(0,project.layers.findIndex(l=>l.physics));
const details=bindInspector({bytes,button,el,slider,notice,download,
  current:()=>({project,selected,lodDistance}),clock:()=>time,seek,
  invalidate:()=>{dirty=true;},
  setDistance:d=>{lodDistance=d;dirty=true;renderCount();},
  prepare:p=>draw.prepare(p),commit,sync,record,renderLayers,
  openAsset:(file,index)=>openAsset(file,index),editShader:index=>editShader(index)});
const inspector=details.render;
if(demo==='cascade') details.select('forces');
$('name').onchange=()=>{project.name=cleanName($('name').value,project.name);$('name').value=project.name;record();};
$('name').onkeydown=e=>{if(e.key==='Enter')$('name').blur();};

const audition=createAudition({changed:showSound,failed:e=>{
  const message=e?.message===tr('sound.missing')?e.message:tr('sound.error');
  const error=$('parts-sound-error');
  if(error&&dialog.open) error.textContent=message;
  else notice(message);
}});
function showSound() {
  const {enabled,pending}=audition;
  const error=$('parts-sound-error');
  if(error&&pending) error.textContent='';
  for(const b of document.querySelectorAll('.se-button')) {
    b.setAttribute('aria-label',tr('sound.preview'));
    b.setAttribute('aria-pressed',enabled);
    b.setAttribute('aria-busy',pending);
    b.title=tr(pending?'sound.loading':enabled?'sound.off':'sound.on');
    b.innerHTML=icon(enabled?'speaker':'muted',16)+'<span>SE</span>';
  }
}
function bindSound(b,start) {
  b.onclick=async()=>{
    if(await audition.toggle()&&b.isConnected) start();
  };
  showSound();
}
bindSound($('sound'),()=>{
  if(time>=project.duration) time=0;
  playing=true;dirty=true;updatePlay();
});
document.addEventListener('visibilitychange',()=>{if(document.hidden) audition.stop();});
window.addEventListener('pagehide',()=>audition.mute());
function updatePlay() {
  $('play').innerHTML=icon(playing?'pause':'play',16);
  $('play').setAttribute('aria-label',playing?tr('main.pause'):tr('main.play'));
}
function renderTimeline() {
  const root=$('ticks');
  root.replaceChildren();
  const max=Math.max(2,Math.floor(root.parentNode.clientWidth/52));
  const step=[.1,.2,.25,.5,1,2,3,5,10,15].find(n=>project.duration/n<=max);
  for(let i=0;i<=project.duration+.00001;i+=step) {
    const mark=el('span','',+i.toFixed(2)+'s');
    mark.style.left=(i/project.duration*100)+'%';root.append(mark);
  }
  root.parentNode.style.setProperty('--step',step/project.duration*10+'%');
}
function tickTime() {
  tracks.tick(time);
  details.tick(time);
  $('time').value=time.toFixed(2)+' s';
  $('scrub').value=time;
  $('progress').style.width=(time/project.duration*100)+'%';
}
$('scrub').oninput=e=>{cancelMove();playing=false;updatePlay();time=Number(e.target.value);dirty=true;};
$('restart').onclick=()=>{cancelMove();time=0;dirty=true;};
$('play').onclick=()=>{
  playing=!playing;
  if(playing&&time>=project.duration) time=0;
  updatePlay();
};
$('loop').onclick=()=>{
  project.loop=!(project.loop||repeatPreview);repeatPreview=false;
  $('loop').setAttribute('aria-pressed',project.loop);
  record();
};
$('grid').onclick=()=>{grid=!grid;$('grid').setAttribute('aria-pressed',grid);dirty=true;};
$('projection').onchange=e=>{cancelMove();view.ortho=e.target.value==='ortho';dirty=true;};
$('reset').onclick=resetCamera;
$('fullscreen').onclick=()=>{
  const wide=document.body.classList.toggle('wide');
  $('fullscreen').innerHTML=icon(wide?'compress':'expand');
  $('fullscreen').title=wide?tr('main.collapse'):tr('ui.expand');
  dirty=true;
};
const angles={front:[0,0],right:[-Math.PI/2,0],back:[Math.PI,0],left:[Math.PI/2,0],
  top:[0,Math.PI/2],bottom:[0,-Math.PI/2],diagonal:[.46,.27]};
let spinning=false,move;
if(import.meta.webDemo&&!matchMedia('(prefers-reduced-motion: reduce)').matches) orbitMode(true);
function cancelMove() {
  if(!move) return;
  move=null;
  $('views').classList.remove('moving');
}
function orbitMode(value) {
  cancelMove();
  spinning=value;
  $('orbit-view').setAttribute('aria-pressed',spinning);
}
function setView({yaw,pitch,zoom,ortho},moving=false) {
  view={yaw,pitch,zoom,ortho};
  $('angle').value=(!moving&&Object.keys(angles).find(key=>{
    const [y,p]=angles[key];
    return Math.abs(Math.sin((y-yaw)/2))<1e-6&&Math.abs(p-pitch)<1e-6;
  }))||'custom';
  $('projection').value=ortho?'ortho':'perspective';
  dirty=true;
}
const views=bindViews({button,el,notice,download,current:()=>captureView(view,time),duration:()=>project.duration,
  recall(slot,keys) {
    orbitMode(false);
    audition.stop();
    move=keys;
    $('views').classList.toggle('moving',!!move);
    time=slot.time;
    playing=!!move;
    setView(slot);
    updatePlay();
  }
});
$('orbit-view').onclick=()=>orbitMode(!spinning);
$('angle').onchange=e=>{
  const axes=angles[e.target.value];
  if(!axes) return;
  orbitMode(false);
  [view.yaw,view.pitch]=axes;dirty=true;
};
let drag;
for(const surface of [canvas,$('baseline')]) {
  surface.onpointerdown=e=>{
    orbitMode(false);
    surface.setPointerCapture(e.pointerId);
    drag=[e.clientX,e.clientY,view.yaw,view.pitch];
  };
  surface.onpointermove=e=>{
    if(!drag) return;
    $('angle').value='custom';
    view.yaw=drag[2]-(e.clientX-drag[0])*.008;
    view.pitch=Math.min(Math.PI/2,Math.max(-Math.PI/2,drag[3]+(e.clientY-drag[1])*.007));
    dirty=true;
  };
  surface.onlostpointercapture=()=>drag=null;
  surface.onwheel=e=>{
    e.preventDefault();cancelMove();
    view.zoom=Math.max(.1,Math.min(12,view.zoom*Math.exp(-e.deltaY*.001)));
    dirty=true;
  };
}
function axes(cam) {
  const ctx=$('axis').getContext('2d');
  ctx.clearRect(0,0,160,160);ctx.lineWidth=3;
  ctx.font='bold 20px Segoe UI';ctx.textAlign='center';ctx.textBaseline='middle';
  ['#e86b66','#83c97c','#669aff'].forEach((color,i)=>{
    const x=cam.right[i],y=-cam.up[i];
    ctx.strokeStyle=ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(80,80);
    ctx.lineTo(80+x*44,80+y*44);ctx.stroke();
    ctx.fillText('XYZ'[i],80+x*62,80+y*62);
  });
  ctx.fillStyle='#c0c4cf';ctx.beginPath();ctx.arc(80,80,5,0,Math.PI*2);ctx.fill();
}
new ResizeObserver(()=>{dirty=true;renderTimeline();}).observe($('stage'));
let last,fpsStart,frames=0;
async function animate(now) {
  fpsStart??=now;
  if($('dialog').open&&($('shader-editor')||$('parts-editor')||$('variant-panel')||$('cast-panel')||$('mixer-panel')||$('movie-panel')||$('model-panel')||$('card-editor')||$('export-name'))) {
    last=fpsStart=now;frames=0;
    requestAnimationFrame(animate);return;
  }
  const step=previewStep(now,last);
  if(playing) {
    time+=step*parseFloat($('speed').value);
    if(move) {
      const end=move.at(-1).time;
      time=Math.min(time,end);
      setView(viewAt(move,time),time<end);
      if(time===end) {cancelMove();playing=false;updatePlay();}
    } else if(time>=project.duration) {
      if(project.loop||repeatPreview) time%=project.duration;
      else {time=project.duration;playing=false;dirty=true;updatePlay();}
    }
  }
  if(spinning) {
    view.yaw+=Math.min(.08,step)*.52;
    $('angle').value='custom';dirty=true;
  }
  last=now;
  live?.tick(now);
  if(audition.enabled) audition.sync(displayed,revision,time,parseFloat($('speed').value),playing&&!document.hidden&&!dialog.open,view.yaw);
  if(playing||dirty) {
    const ratio=Math.min(Math.max(devicePixelRatio,1.5),2,Math.sqrt((comparing?1036800:2073600)/Math.max(1,canvas.clientWidth*canvas.clientHeight)));
    const w=Math.max(1,Math.round(canvas.clientWidth*ratio)),h=Math.max(1,Math.round(canvas.clientHeight*ratio));
    const cam=camera(view,displayed,w,h);cam.distance=lodDistance;
    const stamp=revision,when=time,redrawAxes=dirty;
    dirty=false;
    try {
      const vertices=draw.sample(displayed.seed,when,cam);
      // Both views share B's framing and clock. Each owns independent shader and gas state.
      const a=comparing?{...camera(view,referenceA,w,h),span:cam.span,focus:cam.focus,distance:lodDistance}:null;
      const before=a&&pair.draw.sample(referenceA.seed,Math.min(when,referenceA.duration),a);
      const [backend]=await Promise.all([draw.field(cam,stamp),a&&pair.draw.field(a,comparisonId)]);
      if(stamp===revision&&when===time) {
        if(a) pair.draw(before,a,w,h,grid);
        draw(vertices,cam,w,h,grid);
        const active=displayed.layers[selected];
        drawGuides($('force-guide'),details.showForces&&!active.locked&&active.physics,cam,w,h);
        $('backend').textContent=backend;
        if(redrawAxes) axes(cam);
        tickTime();frames++;
      } else dirty=true;
    } catch(e) {playing=false;updatePlay();notice(tr('main.renderFailed',{error:e.message}));}
  }
  if(now-fpsStart>650) {
    $('fps').textContent=playing?Math.round(frames*1000/(now-fpsStart))+' FPS':tr('main.paused');
    frames=0;fpsStart=now;
  }
  requestAnimationFrame(animate);
}
function openRelay() {
  const index=project.layers.findIndex(l=>l.event==='cue');
  if(index<0) return;
  choose(index);
  if($('flow-panel').hidden) $('effect-graph').click();
}
update();scheduleAngleCheck();
if(example&&demo==='relay') openRelay();
if(import.meta.webDemo) document.body.inert=false;
requestAnimationFrame(animate);

const dialog=$('dialog'), body=$('body');
function modal(title,markup='') {
  audition.stop();
  $('dialog-title').textContent=title;
  body.innerHTML=markup;
  if(!dialog.open) dialog.showModal();
}
bindProjects({modal,button,el,notice,download,current:()=>project,open:replace,pin,
  conflict:()=>drafts.conflict,resume() {
    const latest=drafts.latest();
    if(latest) replace(latest);
    else drafts.save(revisions.current);
    draftStatus();
  }});
bindMixer({bytes,modal,button,el,slider,download,post:import.meta.webDemo?null:post,current:()=>project,selection:()=>selected,
  cameraView:()=>({...view}),apply:p=>commit(p),
  retained:id=>revisions.referencesSample(id)||referenceA?.layers.some(l=>l.sfx?.sample===id)});
bindCast({bytes,modal,button,el,slider,current:()=>project,apply:p=>{replace(p);choose(2);},audition,bindSound});
const openAsset=bindAssets({bytes,modal,button,el,notice,current:()=>project,snapshot,apply(next,i) {
  draw.prepare(next);
  orbitMode(false);
  time=Math.min((timeline(next.layers)[i].delay??0)+.04,next.duration);
  playing=true;details.select('basic');
  commit(next,i);
  $('layers').children[i]?.scrollIntoView({block:'nearest'});
}});
bindVariations({bytes,modal,button,el,notice,
  measure:import.meta.webDemo?null:async(p,signal)=>(await post('detail-levels',p,signal)).json(),
  current:()=>({project,view,time}),apply(p,base,cam,stamp) {
  acceptEdit(p,base);
  orbitMode(false);time=stamp;setView(cam);playing=false;updatePlay();tickTime();
}});
const openParts=bindParts({bytes,audition,bindSound,modal,button,el,download,current:()=>project,selection:()=>selected,notice,apply(p,index,fresh) {
  const next=validatedSnapshot(p);draw.prepare(p);
  if(fresh) resetCamera();
  const start=timeline(p.layers)[index].delay??0;
  tracks.reset();project=p;selected=index;time=Math.min(start+.05,p.duration);
  playing=true;repeatPreview=false;
  publish(next);update();
  $('layers').children[index]?.scrollIntoView({block:'nearest'});
  notice(tr('parts.applied'));
}});
const editShader=bindShaderEditor({bytes,modal,button,el,current:()=>({project,view}),save(candidate,index,life) {
  draw.prepare(candidate);
  const start=timeline(candidate.layers)[index].delay??0;
  if(!playing||time<start||time>=start+life) time=Math.min(candidate.duration,start+life*.35);
  commit(candidate,index);
  $('layers').children[index]?.scrollIntoView({block:'nearest'});
}});
$('add-shader').onclick=()=>editShader();

$('close').onclick=()=>dialog.close();
dialog.onclick=e=>{
  if(e.target===dialog) {
    const r=dialog.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom) dialog.close();
  }
};
$('settings').onclick=()=>{
  modal(tr('main.settings'));
  const temp={...project};
  const key=el('input'),label=el('label','effect-key',tr('identity.label'));
  key.id='effect-id';key.maxLength=48;key.value=project.effectId??'';
  key.placeholder=effectId({name:project.name});
  key.autocomplete='off';key.spellcheck=false;
  key.oninput=()=>key.setCustomValidity('');
  label.append(key);
  body.append(label,el('p','hint',tr('identity.hint')));
  for(const [k,v] of Object.entries(globalLimits)) body.append(slider(temp,k,[tr(v[0]),...v.slice(1)]));
  const buttons=el('div','buttons');
  buttons.append(button(tr('main.apply'),()=>{
    if(key.value&&!validEffectId(key.value)) {
      key.setCustomValidity(tr('identity.syntax'));key.reportValidity();return;
    }
    if(key.value) temp.effectId=key.value;
    else delete temp.effectId;
    try {validate(temp);} catch(error) {key.setCustomValidity(error.message);key.reportValidity();return;}
    project=temp;
    time=Math.min(time,project.duration);
    record();update();dialog.close();
  },'primary','check'));
  body.append(buttons);
};
$('help').onclick=()=>modal(tr('help.title'),`
  <p>${tr(import.meta.webDemo?'demo.start':'help.start')}</p>
  <p>${tr('help.camera')}</p>
  <p>${tr('help.views')}</p>
  <p>${tr('tracks.help')}</p>
  <p>${tr('help.sound')}</p>
  <p><kbd>Space</kbd> ${tr('help.play')}　<kbd>Home</kbd> ${tr('help.home')}　<kbd>G</kbd> ${tr('help.grid')}<br>
  <kbd>F</kbd> ${tr('help.reset')}　<kbd>Tab</kbd> ${tr('help.expand')}<br>
  <kbd>Ctrl Z / Y</kbd> ${tr('help.undo')}　<kbd>Ctrl S</kbd> ${tr('ui.save')}</p>
  <p>${tr('help.shaders')}</p>
  <p><a class="accent" href="/#shader" target="_blank" rel="noopener">${tr('help.flower')}</a> ·
    <a class="accent" href="/#stone" target="_blank" rel="noopener">${tr('help.rock')}</a> ·
    <a class="accent" href="/#helix" target="_blank" rel="noopener">${tr('help.helix')}</a> ·
    <a class="accent" href="/#weave" target="_blank" rel="noopener">${tr('nodes.weave')}</a> ·
    <a class="accent" href="/#relay" target="_blank" rel="noopener">Pulse Relay</a> ·
    <a class="accent" href="/#cascade" target="_blank" rel="noopener">${tr('force.example')}</a> ·
    <a class="accent" href="/#garden" target="_blank" rel="noopener">${tr('help.garden')}</a></p>
  <p>${tr('help.curves')}</p>
  <p>${tr(import.meta.webDemo?'demo.local':'help.quality')}</p>
  <p>${tr('help.files')}</p>
  <p>${tr('model.info')}</p>
  <p>${tr('tex.info')}</p>
  <p>${tr(import.meta.webDemo?'demo.more':'help.export')}</p>`);

function download(blob,extension,name=project.name) {
  const a=el('a');
  a.href=URL.createObjectURL(blob);
  a.download=(name.replace(/[^\p{Letter}\p{Number}_-]/gu,'_')||'Effect')+extension;
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),15000);
}
$('save').onclick=()=>download(new Blob([JSON.stringify(project,null,2)],{type:'application/json'}),'.tsubunova.json');
$('open').onclick=()=>$('file').click();
function openAtView(p,mark,marks) {
  replace(p);
  playing=false;time=mark.time;setView(mark);updatePlay();tickTime();
  if(marks) views.load(marks);
  else notice(tr('card.loaded'));
}
async function readFile(file) {
  if(!file) return;
  if(/\.(obj|glb|webp|svg)$/i.test(file.name)) return openAsset(file);
  try {
    if(/\.zip$/i.test(file.name)) return await openParts(null,file);
    if(/\.tsubunova$/i.test(file.name)) {
      if(file.size>maxBundleBytes) throw Error(tr('bundle.invalid'));
      const before=snapshot();
      const pack=readBundle(new Uint8Array(await file.arrayBuffer()));
      if(dialog.open||snapshot()!==before) return;
      openBundlePanel(pack,{modal,prepare:p=>draw.prepare(p),apply:openAtView});
      return;
    }
    if(/\.png$/i.test(file.name)||file.type==='image/png') {
      if(file.size>maxCardBytes) throw Error(tr('card.invalid'));
      const bytes=new Uint8Array(await file.arrayBuffer());
      if(/\.png$/i.test(file.name)&&!imageHeader(bytes,'png').card) return openAsset(file,undefined,bytes.buffer);
      const {project:p,view:mark}=parseCard(bytes);
      openAtView(p,mark);
      return;
    }
    if(file.size>65536) throw Error(tr('main.fileSize'));
    const text=await file.text();
    if(/\.views(?: \(\d+\))?\.json$/i.test(file.name)) {
      views.load(text);
      cancelMove();
      return;
    }
    replace(parseProject(text));
    notice(tr('main.opened'));
  } catch(e){ notice(e.message); }
}
$('file').onchange=e=>{readFile(e.target.files[0]);e.target.value='';};
document.ondragover=e=>e.preventDefault();
document.ondrop=e=>{e.preventDefault();if(!dialog.open) readFile(e.dataTransfer.files[0]);};
async function post(path,data,signal) {
  const res=await fetch('/api/'+path,{signal,method:'POST',headers:{'Content-Type':'application/json','Accept-Language':language()},body:JSON.stringify(data)});
  if(!res.ok) throw Error((await res.json()).error||tr('main.failed'));
  return res;
}
if(!import.meta.webDemo) $('mcp').onclick=()=>{
  modal(tr('main.mcp'),`
    <p>${tr('main.mcpIntro')}</p>
    <button id="share-project" class="primary">${tr('main.shareProject')}</button>
    <p class="error" id="mcp-error" role="alert"></p>
    <div class="heading"><h2 id="saved-title">${tr('main.sharedProjects')}</h2><button id="refresh" class="plain">${tr('main.refresh')}</button></div>
    <div id="shared"></div><div id="pages" class="buttons"></div>`);
  const root=$('shared'),issue=$('mcp-error'),pages=$('pages'),share=$('share-project'),heading=$('saved-title');
  let generation=0;
  async function read(path) {
    const r=await fetch('/api/mcp'+path,{headers:{'Accept-Language':language()}});
    const data=await r.json();
    if(!r.ok) throw Error(data.error||tr('main.loadMcp'));
    return data;
  }
  async function refresh(offset=0,selectedId) {
    const key=++generation;
    issue.textContent='';
    try {
      const {saved,totalSaved,nextOffset}=await read('?offset='+offset);
      if(key!==generation||!root.isConnected) return;
      root.replaceChildren();pages.replaceChildren();
      heading.textContent=tr('main.sharedProjects')+' ('+totalSaved+')';
      if(!saved.length) root.append(el('p','',tr('main.empty')));
      if(selectedId) {
        const found=saved.findIndex(r=>r.id===selectedId);
        if(found===-1) saved.unshift({id:selectedId,name:project.name});
        else saved.unshift(...saved.splice(found,1));
      }
      for(const item of saved) {
        const row=el('div','shared-row'+(item.id===selectedId?' current':''));
        const info=el('div','shared-info');
        const name=el('strong','',item.invalid?tr('main.invalid'):item.name);
        const code=el('code','',item.id);
        info.append(name,code);
        if(item.savedAt) name.title=new Date(item.savedAt).toLocaleString(language());
        const copy=button('',async()=>{
          try {await navigator.clipboard.writeText(item.id);copy.innerHTML=icon('check');}
          catch {issue.textContent=tr('main.manualCopy');}
        },'plain','duplicate');
        copy.title=tr('main.copyId');
        const open=button(tr('ui.open'),async()=>{
          try {
            const p=await read('/'+item.id);
            if(dialog.open&&root.isConnected) {replace(p);dialog.close();notice(tr('main.mcpOpened'));}
          } catch(e){issue.textContent=e.message;}
        });
        open.disabled=!!item.invalid;
        row.append(info,copy,open);root.append(row);
      }
      root.scrollTop=0;
      if(offset) pages.append(button(tr('main.previous'),()=>refresh(Math.max(0,offset-12))));
      if(nextOffset!=null) pages.append(button(tr('main.next'),()=>refresh(nextOffset)));
    } catch(e){issue.textContent=e.message;}
  }
  share.onclick=async()=>{
    share.disabled=true;
    try {
      const {id}=await (await post('mcp',project)).json();
      await refresh(0,id);
      share.textContent=tr('main.shared');
    } catch(e){issue.textContent=e.message;share.disabled=false;}
  };
  $('refresh').onclick=()=>refresh();
  refresh();
};
const live=import.meta.webDemo?null:bindLive({modal,notice,
  current:()=>({project,playing,time,revision,edit:revisions.current})});
const aiTarget=import.meta.webDemo?null:bindDialogs({modal,post,notice,download,live,shots:()=>views.snapshot(),current:()=>project,shot:()=>captureView(view,time),camera:()=>({yaw:(view.yaw*180/Math.PI)%360,pitch:view.pitch*180/Math.PI,zoom:view.zoom,ortho:view.ortho}),icon});
let reference;
function referencePreview(data) {
  reference=data;
  $('reference-box').hidden=!data;
  if(data) $('reference-image').src='data:image/jpeg;base64,'+data;
  else $('reference-image').removeAttribute('src');
}
if(!import.meta.webDemo) bindReference();
function bindReference() {
  $('drop-reference').onclick=()=>referencePreview();
  $('reference').onclick=()=>$('reference-file').click();
  $('reference-file').onchange=async e=>{
    const file=e.target.files[0];e.target.value='';
    if(!file) return;
    $('reference').disabled=$('generate').disabled=$('quality').disabled=true;
    try {notice(tr('main.reading'),0);referencePreview(await referenceSheet(file));notice(tr('main.ready'));}
    catch(e){notice(e.message);}
    finally {$('reference').disabled=$('generate').disabled=$('quality').disabled=false;}
  };
  $('iterations').onchange=()=>$('iteration-note').hidden=!+$('iterations').value;
}
function quality(opts={}) {
  const wasPlaying=playing,wasSpinning=spinning;
  playing=false;orbitMode(false);updatePlay();
  let changed=false;
  dialog.addEventListener('close',()=>{
    if(!changed) {playing=wasPlaying;orbitMode(wasSpinning);updatePlay();}
  },{once:true});
  return review({project:structuredClone(project),target:aiTarget(),reference,modal,post,prepare:p=>draw.prepare(p),
    apply:p=>{acceptEdit(p,project);changed=true;},
    seek:f=>{
      cancelMove();changed=true;playing=false;time=f.time;updatePlay();tickTime();
      view={yaw:f.yaw*Math.PI/180,pitch:f.pitch*Math.PI/180,zoom:f.zoom,ortho:false};
      $('angle').value=f.direction??'custom';$('projection').value='perspective';orbitMode(false);dirty=true;
    },...opts});
}
if(!import.meta.webDemo) $('quality').onclick=()=>{
  let targets;
  if($('edit').checked&&$('scope').value!=='all') {
    try {targets=editTargets(project,$('scope').value,selected);}
    catch(e) {notice(e.message);return;}
  }
  quality({targets});
};
function external(prompt,base,customShader,targets) {
  modal(tr('main.external'),`
    <p>${tr('main.copyInstruction')}</p>
    ${import.meta.webDemo?'<p class="hint">'+tr('demo.privacy')+'</p>':''}
    <button id="copy">${tr('main.copyPrompt')}</button><textarea id="fallback" readonly hidden></textarea>
    <p>${tr('main.paste')}</p>
    <textarea id="answer" aria-label="${tr('main.response')}" placeholder='{"version": 1, "name": "…", "layers": […]}'></textarea>
    <p class="error" role="alert" id="issue"></p>
    <div class="buttons"><button id="apply" class="primary">${tr('main.preview')}</button></div>`);
  if(reference) {
    const link=el('a','accent',tr('main.saveReference'));
    link.href='data:image/jpeg;base64,'+reference;link.download='TsubuNova-Reference.jpg';
    body.prepend(link);
  }
  const text=handoff(prompt,base,customShader,targets);
  $('copy').onclick=async()=>{
    try {
      await navigator.clipboard.writeText(text);
      if($('copy')) $('copy').textContent=tr('main.copied');
    } catch {
      const a=$('fallback');a.hidden=false;a.value=text;a.select();
      $('copy').textContent=tr('main.copyFallback');
    }
  };
  $('apply').onclick=()=>{
    try {acceptEdit(requireShader(mergeEdit(base,parseProject($('answer').value),targets),customShader),base);dialog.close();}
    catch(e) { $('issue').textContent=e.message; }
  };
}
$('generate').onclick=async()=>{
  const prompt=$('prompt').value.trim();
  if(!prompt) {notice(tr('main.emptyPrompt'));$('prompt').focus();return;}
  const base=$('edit').checked?structuredClone(project):null;
  let targets;
  try {targets=editTargets(base,$('scope').value,selected);}
  catch(e) {notice(e.message);return;}
  const customShader=$('custom-shader').checked;
  const target=aiTarget?.();
  if(!target) return external(prompt,base,customShader,targets);
  if(!import.meta.webDemo) await generateLocal(prompt,base,customShader,targets,target);
};
async function generateLocal(prompt,base,customShader,targets,target) {
  const b=$('generate'),before=snapshot();
  const rounds=+$('iterations').value,attachment=reference;
  b.setAttribute('aria-busy','true');b.disabled=$('reference').disabled=true;b.textContent=tr('main.generating');
  try {
    const result=validate(await (await post('generate',{prompt,customShader,targets,reference:attachment,project:base,provider:target.provider,model:target.model})).json());
    if(dialog.open) {
      notice(tr('main.newProject'));
      await new Promise(resolve=>dialog.addEventListener('close',resolve,{once:true}));
    }
    draw.prepare(result);
    if(snapshot()===before&&!dialog.open) {
      acceptEdit(result,base);
      if(rounds) await quality({rounds,targets,goal:prompt,customShader,target,reference:attachment});
      else notice(tr('main.loaded'));
    }
    else {
      modal(tr('main.done'),`<p>${tr('main.changed')}</p>`);
      body.append(button(tr('main.use'),()=>{acceptEdit(result,base);dialog.close();},'primary'));
    }
  } catch(e) {notice(e.message,6500);}
  finally {b.removeAttribute('aria-busy');b.disabled=$('reference').disabled=false;b.innerHTML=icon('wand')+'<span data-i18n="ui.create"></span>';b.lastChild.textContent=tr('ui.create');}
}
document.addEventListener('keydown',e=>{
  if(dialog.open||e.altKey||e.isComposing) return;
  const key=e.key.toLowerCase();
  if((e.ctrlKey||e.metaKey)&&key==='s') {e.preventDefault();document.activeElement.blur();$('save').click();return;}
  if(e.target.matches('input:not([type=range]),select,textarea,[contenteditable]')) return;
  if(views.keydown(e)||views.open) return;
  let action;
  if(e.ctrlKey||e.metaKey) action=key==='z'?(e.shiftKey?'redo':'undo'):key==='y'?'redo':null;
  else action=({' ':'play',home:'restart',f:'reset',g:'grid',t:'tracks',j:'projects',tab:'fullscreen',escape:document.body.classList.contains('wide')?'fullscreen':null})[key];
  if(action && typeof action==='string') {e.preventDefault();$(action).click();}
});
