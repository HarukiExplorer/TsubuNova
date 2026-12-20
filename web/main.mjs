import {editProject} from './edit-commands.mjs';
import {language,languageKey,setLanguage,tr,translatePage} from './i18n.mjs';
import {bindWorkspace} from './workspace-mode.mjs';
import {bindInspector,cleanName} from './inspector.mjs';
import {timeline,previewStep} from './timing.mjs';
import {createAudition} from './sound.mjs';
import {drawGuides} from './force-panel.mjs';
import {openDraft,bindHistory} from './editor-state.mjs';
import {bindCamera} from './camera-controller.mjs';
import {bindPreviewBudget,previewSize,previewCamera} from './preview-budget.mjs';
import {previewRange} from './timeline-range.mjs';
import {bindPlayback} from './playback.mjs';
import {castMessage} from './cast.mjs';
import {handoffHint} from './capabilities.mjs';
import {saveFile,bindFiles} from './project-io.mjs';
import {createAngleCheck,bindGeneration} from './generation.mjs';
import {bindMcp} from './mcp-panel.mjs';
import {bindGizmo} from './gizmo.mjs';
import {bindTracks} from './tracks.mjs';
import {bindProjects} from './projects.mjs';
import {checkEdit} from './editing.mjs';
import {captureView} from './views.mjs';
import {bindMixer} from './mixer-panel.mjs';
import {bindPlaytest} from './playtest-panel.mjs';
import {bindCast} from './action-panel.mjs';
import {bindAssets} from './model-panel.mjs';
import {bindVariations} from './variant-panel.mjs';
import {bindParts} from './parts-editor.mjs';
import {composeParts} from './parts.mjs';
import {saveSelection} from './branch-panel.mjs';
import {bindShaderEditor} from './shader-panel.mjs';
import {bindLive} from './live-panel.mjs';
import {effectId,validEffectId} from './effect-id.mjs';
import {bindDialogs} from './dialogs.mjs';
import {icon,decorate} from './icons.mjs';
import {kernel,camera,createRenderer} from './renderer.mjs';
import {presets,makeLayer} from './presets.mjs';
import {centeredBlade,centeredBeam,lookDefaults,globalLimits,total,validate,validatedSnapshot} from './project.mjs';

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
  garden:['MoonGarden','main.gardenPrompt'],
  blade:[()=>composeParts([{id:'moon-cut'}],{name:'Moon Cut'}),'blade.prompt'],
  beam:[()=>composeParts([{id:'ion-gate'}],{name:'Ion Gate'}),'beam.prompt']
};
if(import.meta.webDemo) {
  document.body.inert=true;
  const {bindDemo}=await import('../demo/editor.mjs');
  bindDemo({modal,notice,download,shots:()=>views.snapshot(),current:()=>project,shot:()=>captureView(view,clock.time),load:loadSample});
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
  const [source]=examples[id];
  if(typeof source==='function') return source();
  const response=await fetch('/examples/'+source+'.tsubunova.json');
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
  clock.repeatPreview=true;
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
const storage='tsubunova.studio.1'+(example?'.'+demo:'');
let {drafts,project}=openDraft(storage,example||cards[0],notice);
let selected=0,grid=true,dirty=true;
const clock={time:Math.min(.3,project.duration),playing:true,repeatPreview:!!example};
const current=()=>project,invalidate=()=>{dirty=true;};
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

const {snapshot,revisions,record,publish,draftStatus}=bindHistory({
  $,cards,drafts,storage,current,notice,
  changed() {labels();tracks.render();scheduleAngleCheck();},
  restore(previous) {
    tracks.reset();project=previous;
    selected=Math.min(selected,project.layers.length-1);
    clock.time=Math.min(clock.time,project.duration);
    update();scheduleAngleCheck();
  }
});
const scheduleAngleCheck=import.meta.webDemo?()=>{}:createAngleCheck({$,notice,snapshot,post,current});
const controls=bindCamera({$,canvas,button,el,notice,download,current,clock,invalidate,
  recall(stamp,move) {
    audition.stop();clock.time=stamp;clock.playing=move;updatePlay();
  }
});
const {view,views,axes,resetCamera,orbitMode,setView,cancelMove}=controls;
const {seek,updatePlay,renderTimeline,tickTime,tick}=bindPlayback({
  $,el,clock,current,camera:controls,record,invalidate,
  drawCursor(stamp) {tracks.tick(stamp);details.tick(stamp);}
});
function replace(p) {
  const next=validatedSnapshot(p);draw.prepare(p);
  tracks.reset();clock.repeatPreview=false;project=p;lodDistance=0;
  selected=Math.max(0,p.layers.findIndex(l=>l.enabled&&(l.motion==='shader'||l.motion==='beam'||l.motion==='blade')));
  clock.time=0;clock.playing=true;
  resetCamera();
  publish(next);update();
  $('layers').children[selected]?.scrollIntoView({block:'nearest'});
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
  selected=i;invalidate();
  if(cue) {workspace.expand();details.select('animation');}
  renderLayers();inspector(cue);
  $('layers').children[i]?.scrollIntoView({block:'nearest'});
}
function commit(p,i=selected) {
  const next=checkEdit(project,p);
  selected=i;project=p;
  publish(next);update();
}
const tracks=bindTracks({modal,updatePlay,current:()=>project,selected:()=>selected,button,el,notice,clock,
  source:()=>({project:displayed,stamp:revision,yaw:view.yaw}),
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
  clock.time=Math.min(clock.time,p.duration);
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
  $('loop').setAttribute('aria-pressed',project.loop||clock.repeatPreview);
  $('end').textContent=project.duration.toFixed(2)+' s';
  $('scrub').max=project.duration;
  cancelMove();
  views.refresh();labels();
  sync();renderLayers();inspector();renderTimeline();updatePlay();
}
function timing() {
  const binding=$('cast-binding');
  if(binding) {
    const message=castMessage(project);
    if(binding.textContent!==message) binding.textContent=message;
    binding.hidden=!message;
  }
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
  $('add-blade').disabled=$('add-beam').disabled=$('add-shader').disabled=$('add').disabled;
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
  if(copy) {l.name=tr('main.copy',{name:l.name.slice(0,43)});delete l.locked;delete l.castRole;}
  try {commit(editProject(project,{addLayers:[l]}),project.layers.length);}
  catch(e) {notice(e.message);return;}
  $('layers').scrollTop=$('layers').scrollHeight;
}
function addSpatial(motion) {
  const stone=motion==='rock';
  const layer=makeLayer(stone?tr('motion.rock'):tr('motion.fireball'),motion,stone?'#ff822b':'#ffcb7e','#ec3610',{
    count:stone?1:Math.min(1024,8192-total(project)),size:Math.round(Math.min(90,project.span*(stone?.17:.071))*10)/10,
    spread:.65,radius:0,height:0,offset:project.focus,life:Math.min(project.duration,20),turns:stone?1:.78
  });
  try {
    const settings=!stone&&!project.look?{look:{...lookDefaults}}:{};
    const next=editProject(project,{settings,addLayers:[layer]});
    clock.time=0;clock.playing=true;
    commit(next,next.layers.length-1);
  } catch(e) {notice(e.message);return;}
  $('layers').scrollTop=$('layers').scrollHeight;
}
$('add-beam').onclick=()=>addRibbon('beam');
$('add-blade').onclick=()=>addRibbon('blade');
function addRibbon(motion) {
  const layer=motion==='blade'?
    makeLayer(tr('motion.blade'),motion,'#c4ffff','#275aff',centeredBlade(project)):
    makeLayer(tr('motion.beam'),motion,'#2985ff','#77faff',{
      ...centeredBeam(project),life:Math.min(project.duration,20)
    });
  try {
    const next=editProject(project,{addLayers:[layer]});
    details.select('basic');
    clock.time=0;clock.playing=true;
    commit(next,next.layers.length-1);
    $('layers').scrollTop=$('layers').scrollHeight;
  } catch(e) {notice(e.message);}
}
$('add-rock').onclick=()=>addSpatial('rock');
$('add-volume').onclick=()=>addSpatial('volume');
$('add').onclick=()=>addLayer(false);
$('duplicate').onclick=()=>addLayer(true);
$('remove').onclick=()=>{
  if(project.layers[selected].locked) return;
  try {
    const next=editProject(project,{remove:[selected]});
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
const workspace=bindWorkspace($,document.body,()=>inspector());
const details=bindInspector({workspace,modal,bytes,button,el,slider,notice,download,
  current:()=>({project,selected,lodDistance}),clock:()=>clock.time,seek,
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
  if(clock.time>=project.duration) clock.time=0;
  clock.playing=true;dirty=true;updatePlay();
});
document.addEventListener('visibilitychange',()=>{if(document.hidden) audition.stop();});
window.addEventListener('pagehide',()=>audition.mute());
$('grid').onclick=()=>{grid=!grid;$('grid').setAttribute('aria-pressed',grid);dirty=true;};
$('fullscreen').onclick=()=>{
  const wide=document.body.classList.toggle('wide');
  $('fullscreen').innerHTML=icon(wide?'compress':'expand');
  $('fullscreen').title=wide?tr('main.collapse'):tr('ui.expand');
  dirty=true;
};
new ResizeObserver(()=>{dirty=true;renderTimeline();}).observe($('stage'));
const gizmo=bindGizmo({$,el,button,current,selected:()=>selected,marked:tracks.marked,preview,commit,invalidate,
  clock,orbitMode,updatePlay,notice});
const fastPreview=bindPreviewBudget($('fast-preview'),invalidate);
let last,fpsStart,frames=0,previousFast=false;
async function animate(now) {
  fpsStart??=now;
  if($('dialog').open&&($('shader-editor')||$('parts-editor')||$('variant-panel')||$('cast-panel')||$('playtest-panel')||$('mixer-panel')||$('movie-panel')||$('model-panel')||$('card-editor')||$('export-name'))) {
    last=fpsStart=now;frames=0;
    requestAnimationFrame(animate);return;
  }
  const step=previewStep(now,last);
  tick(step,parseFloat($('speed').value));
  last=now;
  live?.tick(now);
  if(audition.enabled) audition.sync(displayed,revision,clock.time,parseFloat($('speed').value),clock.playing&&!document.hidden&&!dialog.open,view.yaw,
    previewRange(clock,displayed,controls.moveEnd)?.end);
  const fast=fastPreview(clock.playing);
  if(clock.playing||dirty||previousFast!==fast) {
    previousFast=fast;
    const {w,h}=previewSize(canvas.clientWidth,canvas.clientHeight,devicePixelRatio,comparing,fast);
    const stageCamera=p=>previewCamera(camera(view,p,w,h),view.zoom,fast);
    const cam=stageCamera(displayed);cam.distance=lodDistance;
    const stamp=revision,when=clock.time,redrawAxes=dirty;
    dirty=false;
    try {
      const vertices=draw.sample(displayed.seed,when,cam);
      // Both views share B's framing and clock. Each owns independent shader and gas state.
      const a=comparing?{...stageCamera(referenceA),span:cam.span,focus:cam.focus,distance:lodDistance}:null;
      const before=a&&pair.draw.sample(referenceA.seed,Math.min(when,referenceA.duration),a);
      const [backend]=await Promise.all([draw.field(cam,stamp),a&&pair.draw.field(a,comparisonId)]);
      if(stamp===revision&&when===clock.time&&fast===fastPreview(clock.playing)) {
        if(a) pair.draw(before,a,w,h,grid);
        draw(vertices,cam,w,h,grid);
        const active=displayed.layers[selected];
        drawGuides($('force-guide'),details.showForces&&!active.locked&&active.physics,cam,w,h,active);
        $('backend').textContent=backend;
        if(redrawAxes) axes(cam);
        gizmo.draw(cam);
        tickTime();frames++;
      } else dirty=true;
    } catch(e) {clock.playing=false;updatePlay();notice(tr('main.renderFailed',{error:e.message}));}
  }
  if(now-fpsStart>650) {
    $('fps').textContent=clock.playing?Math.round(frames*1000/(now-fpsStart))+' FPS':tr('main.paused');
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
const openPlaytest=bindPlaytest({bytes,modal,button,el,current,notice,snapshot,audition,bindSound,
  apply(p,base) {
    acceptEdit(p,base);
    const cue=p.markers.find(m=>m.cue?.id===p.skill.routes.hit);
    clock.time=cue.time+(cue.cue.end-cue.time)*.24;
    clock.playing=false;
    clock.repeatPreview=false;
    updatePlay();invalidate();
  }});
bindCast({bytes,modal,button,el,slider,current:()=>project,apply:p=>{replace(p);choose(2);},audition,bindSound});
const openAsset=bindAssets({bytes,modal,button,el,notice,current:()=>project,snapshot,apply(next,i) {
  draw.prepare(next);
  orbitMode(false);
  clock.time=Math.min((timeline(next.layers)[i].delay??0)+.04,next.duration);
  clock.playing=true;details.select('basic');
  commit(next,i);
  $('layers').children[i]?.scrollIntoView({block:'nearest'});
}});
bindVariations({bytes,modal,button,el,notice,
  measure:import.meta.webDemo?null:async(p,signal)=>(await post('detail-levels',p,signal)).json(),
  current:()=>({project,view,time:clock.time}),apply(p,base,cam,stamp) {
  acceptEdit(p,base);
  orbitMode(false);clock.time=stamp;setView(cam);clock.playing=false;updatePlay();tickTime();
}});
const openParts=bindParts({bytes,audition,bindSound,modal,button,el,download,current:()=>project,selection:()=>selected,notice,apply(p,index,fresh) {
  const next=validatedSnapshot(p);draw.prepare(p);
  if(fresh) resetCamera();
  const start=timeline(p.layers)[index].delay??0;
  tracks.reset();project=p;selected=index;clock.time=Math.min(start+.05,p.duration);
  clock.playing=true;clock.repeatPreview=false;
  publish(next);update();
  $('layers').children[index]?.scrollIntoView({block:'nearest'});
  notice(tr('parts.applied'));
}});
$('start-combination').onclick=()=>openParts(null,null,{combinations:true});
const editShader=bindShaderEditor({bytes,modal,button,el,current:()=>({project,view}),save(candidate,index,life) {
  draw.prepare(candidate);
  const start=timeline(candidate.layers)[index].delay??0;
  if(!clock.playing||clock.time<start||clock.time>=start+life) clock.time=Math.min(candidate.duration,start+life*.35);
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
    clock.time=Math.min(clock.time,project.duration);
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
    <a class="accent" href="/#beam" target="_blank" rel="noopener">${tr('part.ion-gate')}</a> ·
    <a class="accent" href="/#garden" target="_blank" rel="noopener">${tr('help.garden')}</a></p>
  <p>${tr('help.curves')}</p>
  <p>${tr(import.meta.webDemo?'demo.local':'help.quality')}</p>
  <p>${tr('help.files')}</p>
  <p>${tr('model.info')}</p>
  <p>${tr('tex.info')}</p>
  <p>${tr(import.meta.webDemo?'demo.more':'help.export')}</p>`);

function download(blob,extension,name=project.name) {
  if(extension==='.tsubunova.json'&&name===project.name) {
    const hint=handoffHint(project);
    if(hint) notice(hint,9000);
  }
  saveFile(blob,extension,name);
}
bindFiles({$,modal,dialog,current,download,replace,snapshot,openAsset,openParts,openAtView,
  prepare:p=>draw.prepare(p),views,cancelMove,notice});
function openAtView(p,mark,marks) {
  replace(p);
  clock.playing=false;clock.time=mark.time;setView(mark);updatePlay();tickTime();
  if(marks) views.load(marks);
  else notice(tr('card.loaded'));
}
async function post(path,data,signal) {
  const res=await fetch('/api/'+path,{signal,method:'POST',headers:{'Content-Type':'application/json','Accept-Language':language()},body:JSON.stringify(data)});
  if(!res.ok) throw Error((await res.json()).error||tr('main.failed'));
  return res;
}
if(!import.meta.webDemo) bindMcp({$,modal,notice,button,el,dialog,post,current,replace,bytes,view,acceptEdit,snapshot});
const live=import.meta.webDemo?null:bindLive({modal,notice,
  current:()=>({project,playing:clock.playing,time:clock.time,revision,edit:revisions.current})});
const aiTarget=import.meta.webDemo?null:bindDialogs({modal,post,notice,download,live,shots:()=>views.snapshot(),current:()=>project,shot:()=>captureView(view,clock.time),camera:()=>({yaw:(view.yaw*180/Math.PI)%360,pitch:view.pitch*180/Math.PI,zoom:view.zoom,ortho:view.ortho}),icon});
bindGeneration({$,current,selection:()=>selected,aiTarget,modal,dialog,body,button,el,notice,
  snapshot,post:import.meta.webDemo?null:post,prepare:p=>draw.prepare(p),acceptEdit,clock,
  camera:controls,updatePlay,tickTime});
if(demo==='play'||demo.startsWith('play-')) openPlaytest(demo.slice(5));
document.addEventListener('keydown',e=>{
  if(dialog.open||e.altKey||e.isComposing) return;
  const key=e.key.toLowerCase();
  if((e.ctrlKey||e.metaKey)&&key==='s') {e.preventDefault();document.activeElement.blur();$('save').click();return;}
  if(e.target.matches('input:not([type=range]),select,textarea,[contenteditable]')) return;
  if(views.keydown(e)||views.open||gizmo.keydown(e)) return;
  let action;
  if(e.ctrlKey||e.metaKey) action=key==='z'?(e.shiftKey?'redo':'undo'):key==='y'?'redo':null;
  else action=({' ':'play',home:'restart',f:'reset',g:'grid',t:'tracks',j:'projects',tab:'fullscreen',escape:document.body.classList.contains('wide')?'fullscreen':null})[key];
  if(action && typeof action==='string') {e.preventDefault();$(action).click();}
});
