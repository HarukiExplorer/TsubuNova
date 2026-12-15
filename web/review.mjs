import {tr,language} from './i18n.mjs';
// Contact sheets and review history only live for this modal session. Closing
// it aborts the pending request and prevents any remaining paid requests.
import {serializeProject,total,hasSurface,validate} from './project.mjs';
const $=id=>document.getElementById(id);
const percent=v=>(100*v).toFixed(1)+'%';
// Only the visible planar surfaces implicated at the reported time are
// candidates. Keep ground decals, hidden layers, other stages and curves.
export function shellVariation(project,indices) {
  const next=structuredClone(project);
  for(const i of indices) {
    const layer=next.layers[i];
    if(!layer?.enabled||!hasSurface(layer)||layer.surface!=='plane') continue;
    layer.surface='shell';
    if(layer.motion==='shader'&&layer.shape==='mist') layer.shape='spark';
  }
  return validate(next);
}
export async function review({project,target,reference,goal=tr('review.goal'),customShader=false,rounds=0,modal,post,apply,seek,prepare}) {
  modal(tr('ui.quality'),`
    <div id="review">
      <div class="review-title"><div id="versions"></div><button id="compare-view" aria-pressed="false" disabled>${tr('review.compare')}</button></div>
      <div id="sheets"></div>
      <div id="measures"></div>
      <div class="review-findings"><div id="diagnosis"></div><div id="warnings"></div></div>
      <button id="try-shell" hidden></button>
      <div class="review-controls">
        <div><b>${tr('review.local')}</b>
          <p class="hint">${tr('review.localHint')}</p>
          <label class="budget">${tr('review.budget')}<input id="budget" type="number" min="1" max="8192"></label>
          <button id="tune">${tr('review.tune')}</button>
        </div>
        <div><b>${tr('review.ai')}</b>
          <p class="hint" id="review-warning"></p>
          <textarea id="review-goal" rows="2" maxlength="2400" aria-label="${tr('review.direction')}"></textarea>
          <div><select id="rounds" aria-label="${tr('review.rounds')}"><option value="1">${tr('review.one')}</option><option value="2">${tr('review.two')}</option><option value="3">${tr('review.three')}</option></select>
          <button id="refine">${tr('review.refine')}</button></div>
        </div>
      </div>
      <div class="review-footer"><div id="review-progress" role="status"></div><button id="review-stop" hidden>${tr('export.stop')}</button><button id="review-save" class="primary">${tr('review.use')}</button></div>
    </div>`);
  const dialog=$('dialog'),root=$('review'),status=$('review-progress');
  const history=[];
  let comparing=false,selected=0,running=false,request;
  const open=()=>dialog.open&&root.isConnected;
  const abort=()=>request?.abort();
  dialog.addEventListener('close',abort,{once:true});
  $('review-stop').onclick=abort;
  $('review-goal').value=goal;
  $('budget').value=total(project);
  $('rounds').value=String(rounds||1);
  $('review-warning').textContent=target?
    tr(reference?'review.sendRef':'review.send',{name:target.label}):
    tr('review.noProvider');
  function buttons() {
    $('tune').disabled=running||!history.length;
    $('try-shell').disabled=running||!history.length;
    $('refine').disabled=running||!target||!history.length;
    $('review-save').disabled=running||!selected;
    $('compare-view').disabled=!selected;
    $('compare-view').setAttribute('aria-pressed',comparing);
    $('review-stop').hidden=!running;
    $('rounds').disabled=running;
    $('review-goal').disabled=running;
    for(const b of $('versions').children) b.disabled=running;
  }
  function panel(entry,original) {
    const box=document.createElement('div');
    box.className='review-sheet';
    const {frames,layout}=entry.report;
    const img=new Image();img.src='data:image/png;base64,'+entry.image;
    img.alt=tr('review.alt',{name:entry.title});img.width=layout.width;img.height=layout.height;
    box.append(img);
    frames.forEach((f,i)=>{
      const label=document.createElement('button');
      const left=(i%layout.columns)*(layout.tileWidth+layout.gutter)/layout.width*100;
      const top=Math.floor(i/layout.columns)*(layout.tileHeight+layout.gutter)/layout.height*100;
      Object.assign(label.style,{left:left+'%',top:top+'%',width:layout.tileWidth/layout.width*100+'%',height:layout.tileHeight/layout.height*100+'%'});
      const text=document.createElement('span');
      text.textContent=(f.direction?tr('ui.'+f.direction)+' · ':'')+f.time.toFixed(2)+' s';
      label.append(text);
      label.title=original?tr('review.jump'):tr('review.choose');
      label.setAttribute('aria-label',text.textContent+' · '+label.title);
      label.onclick=()=>{
        if(running) return;
        if(!original) apply(entry.project);
        seek(f);dialog.close();
      };
      box.append(label);
    });
    return box;
  }
  function show() {
    const entry=history[selected],a=history[0].report.summary,b=entry.report.summary;
    const versions=$('versions'),sheets=$('sheets'),measures=$('measures');
    versions.replaceChildren();sheets.replaceChildren();measures.replaceChildren();
    history.forEach((h,i)=>{
      const button=document.createElement('button');
      button.textContent=h.title;button.setAttribute('aria-pressed',i===selected);
      button.onclick=()=>{selected=i;if(!i) comparing=false;show();};versions.append(button);
    });
    if(comparing) sheets.append(panel(history[0],true));
    sheets.append(panel(entry,selected===0));
    for(const [label,key] of [[tr('review.coverage'),'coverage'],[tr('review.retention'),'retention'],[tr('review.white'),'white'],[tr('review.edge'),'edge'],[tr('review.change'),'jump'],[tr('param.count'),'particles']]) {
      const cell=document.createElement('div'),v=document.createElement('strong');
      const fmt=n=>key==='particles'?n.toLocaleString(language()):percent(n);
      if(key==='retention') cell.title=tr('review.retentionHint',{view:tr('ui.'+entry.report.views.weakest)});
      cell.textContent=label;v.textContent=(selected&&a[key]!==b[key]?fmt(a[key])+' → ':'')+fmt(b[key]);
      cell.append(v);measures.append(cell);
    }
    $('diagnosis').textContent=entry.diagnosis??'';
    $('warnings').textContent=entry.report.warnings.map(w=>(w.time!=null?w.time.toFixed(2)+' s　':'')+w.message).join('\n')||tr('review.pass');
    const planes=entry.report.views.planes??[];
    $('try-shell').hidden=!planes.length;
    if(planes.length) {
      $('try-shell').textContent=tr('review.tryShell',{n:planes.length});
      $('try-shell').title=planes.map(i=>entry.project.layers[i].name).join(', ');
    }
    $('budget').value=total(entry.project);
    buttons();
  }
  function insert(data,title,compare=false) {
    prepare(data.project);
    const same=history[selected]&&serializeProject(history[selected].project)===serializeProject(data.project);
    if(same) {
      status.textContent=data.diagnosis||tr('review.unchanged');
      return false;
    }
    if(history.length>=8) history.splice(1,1);
    history.push({...data,title});selected=history.length-1;
    if(compare) comparing=true;
    show();return true;
  }
  async function run(fn) {
    if(running) return;
    request=new AbortController();running=true;buttons();
    try {await fn();}
    catch(e) {if(open()) status.textContent=request.signal.aborted?tr('review.canceled'):e.message;}
    finally {running=false;if(open()) buttons();}
  }
  async function call(path,data) {
    const result=await (await post(path,data,request.signal)).json();
    if(!open()||request.signal.aborted) throw Error(tr('review.stop'));
    return result;
  }
  let pass=0;
  async function improve(n) {
    for(let i=1;i<=n;i++) {
      if(!open()||request.signal.aborted) return;
      const current=history[selected];
      status.textContent=tr('review.progress',{name:target.label,n:i,max:n});
      const data=await call('refine',{project:current.project,prompt:$('review-goal').value.trim()||tr('review.goal'),
        customShader,reference,provider:target.provider,model:target.model});
      if(!insert(data,'AI '+(++pass))) return;
      status.textContent=tr('review.captured');
      if(data.finish) break;
    }
  }
  $('compare-view').onclick=()=>{comparing=!comparing;show();};
  $('review-save').onclick=()=>{if(selected&&!running) {apply(history[selected].project);dialog.close();}};
  $('try-shell').onclick=()=>run(async()=>{
    const entry=history[selected],{time,planes}=entry.report.views;
    const project=shellVariation(entry.project,planes);
    status.textContent=tr('review.capture');
    const data=await call('inspect',{project,time});
    if(insert(data,tr('review.shellVersion',{n:++pass}),selected===0)) status.textContent=tr('review.kept');
  });
  $('tune').onclick=()=>run(async()=>{
    status.textContent=tr('review.busy');
    const data=await call('inspect',{project:history[selected].project,tune:true,maxParticles:+$('budget').value});
    if(insert(data,tr('review.version',{n:++pass}))) status.textContent=tr('review.kept');
  });
  $('refine').onclick=()=>run(()=>improve(+$('rounds').value));
  await run(async()=>{
    status.textContent=tr('review.capture');
    insert(await call('inspect',{project}),tr('review.original'));
    status.textContent=tr('review.rows');
    if(rounds&&target) await improve(rounds);
  });
}

// Use only the selected local blob. Decoding to a fresh canvas strips metadata,
// drops audio and bounds the upload independently of source file size.
export async function referenceSheet(file) {
  const formats=['image/png','image/jpeg','image/webp','video/mp4','video/webm','video/quicktime'];
  const type=file instanceof Blob&&formats.find(mime=>mime===file.type);
  if(!type) throw Error(tr('review.media'));
  const video=type.startsWith('video/');
  const source=video?document.createElement('video'):document.createElement('img');
  // Use a native media decoder with a known content type. Do not navigate to
  // the input or preserve an arbitrary caller-provided document MIME type.
  const url=URL.createObjectURL(file.slice(0,file.size,type));
  const canvas=document.createElement('canvas');
  const columns=video?3:1,frames=columns*columns;
  const tw=video?480:1024,th=video?270:768;
  canvas.width=columns*tw;canvas.height=columns*th;
  const ctx=canvas.getContext('2d');
  function wait(event) {
    return new Promise((resolve,reject)=>{
      const done=()=>{
        clearTimeout(t);source.removeEventListener(event,ok);source.removeEventListener('error',fail);
      };
      const ok=()=>{done();resolve();},fail=()=>{done();reject(Error(tr('review.media')));};
      const t=setTimeout(fail,12000);
      source.addEventListener(event,ok);source.addEventListener('error',fail);
    });
  }
  try {
    const ready=wait(video?'loadeddata':'load');
    if(video) {source.muted=true;source.preload='auto';}
    source.src=url;await ready;
    if(video&&(!Number.isFinite(source.duration)||source.duration<=0)) throw Error(tr('review.duration'));
    const w=video?source.videoWidth:source.naturalWidth,h=video?source.videoHeight:source.naturalHeight;
    const k=Math.min(tw/w,th/h);
    ctx.fillStyle='#090a0f';ctx.fillRect(0,0,canvas.width,canvas.height);
    for(let i=0;i<frames;i++) {
      if(video) {
        const ready=wait('seeked');source.currentTime=(i+.5)/frames*source.duration;await ready;
      }
      ctx.drawImage(source,tw*(i%columns)+(tw-w*k)/2,th*Math.floor(i/columns)+(th-h*k)/2,w*k,h*k);
    }
    const data=canvas.toDataURL('image/jpeg',.84).split(',')[1];
    if(!data||data.length>1200000) throw Error(tr('review.size'));
    return data;
  } finally {
    source.removeAttribute('src');if(video) source.load();URL.revokeObjectURL(url);
  }
}
