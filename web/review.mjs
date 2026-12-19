import {tr,language} from './i18n.mjs';
import {showSweep} from './sweep-panel.mjs';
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
    if(!layer?.enabled||layer.locked||!hasSurface(layer)||layer.surface!=='plane') continue;
    layer.surface='shell';
    if(layer.motion==='shader'&&layer.shape==='mist') layer.shape='spark';
  }
  return validate(next);
}
function showPerformance({project,report},base) {
  const perf=report.performance,{heat,gas}=perf,frame=report.frames[perf.frame];
  const fmt=n=>n.toLocaleString(language(),{maximumFractionDigits:2});
  const change=(a,b)=>(a===b?'':fmt(a)+' → ')+fmt(b);
  $('perf-summary').textContent=tr('perf.summary',{quads:change(base.quads,report.summary.quads),
    screens:change(base.screens,perf.screens)});
  const canvas=$('perf-map'),ctx=canvas.getContext('2d');
  canvas.width=heat.cols*10;canvas.height=heat.rows*10;
  // Stable logarithmic scale. The same color always represents the same fill.
  heat.values.forEach((v,i)=>{
    const t=Math.min(1,Math.log2(1+v)/6);
    ctx.fillStyle=t===0?'#10121a':'hsl('+(220-204*t)+' 85% '+(19+t*49)+'%)';
    ctx.fillRect(i%heat.cols*10,Math.floor(i/heat.cols)*10,10,10);
  });
  $('perf-caption').textContent=tr('perf.peak',{time:frame.time.toFixed(2),
    view:frame.direction?tr('ui.'+frame.direction):tr('perf.oblique'),n:fmt(heat.peak)});
  $('perf-gas').textContent=gas?tr('perf.gas',{n:gas.grid,frames:gas.frames,
    size:change(base.cacheBytes/1048576,gas.rawBytes/1048576)}):'';
  const body=$('perf-rows');
  body.replaceChildren();
  const rows=perf.layers.filter(l=>project.layers[l.index].enabled).sort((a,b)=>b.screens-a.screens||b.quads-a.quads);
  for(const row of rows) {
    const layer=project.layers[row.index],line=body.insertRow();
    line.insertCell().textContent=(row.index+1)+' · '+layer.name;
    line.insertCell().textContent=fmt(row.quads);
    line.insertCell().textContent=layer.motion==='volume'&&gas&&!row.screens?'—':fmt(row.screens)+'×';
  }
  function target() {
    const goal=perf.profiles[$('perf-profile').value];
    $('perf-hint').textContent=tr('perf.target',{particles:fmt(goal.particles),quads:fmt(goal.quads),
      screens:goal.screens,gas:tr('param.'+goal.gas)});
  }
  $('perf-profile').onchange=target;target();
  $('performance').hidden=false;
}

export async function review({project,target,targets,reference,goal=tr('review.goal'),customShader=false,rounds=0,modal,post,apply,seek,prepare}) {
  modal(tr('ui.quality'),`
    <div id="review">
      <div class="review-title"><div id="versions"></div>
        <button id="review-sweep" aria-pressed="false" aria-controls="sweep-panel" disabled>${tr('sweep.open')}</button>
        <button id="compare-view" aria-pressed="false" disabled>${tr('review.compare')}</button></div>
      <div id="sweep-panel" hidden></div>
      <div id="quick-review">
      <div id="sheets"></div>
      <div id="measures"></div>
      <details id="performance" hidden>
        <summary><b>${tr('perf.title')}</b> <span id="perf-summary"></span></summary>
        <div class="perf-grid">
          <figure>
            <canvas id="perf-map" role="img" aria-label="${tr('perf.map')}"></canvas>
            <div class="perf-ramp"><span>0×</span><span>1×</span><span>4×</span><span>16×</span><span>64×+</span></div>
            <figcaption id="perf-caption"></figcaption>
          </figure>
          <div class="perf-table"><table><thead><tr><th>${tr('perf.layer')}</th><th>${tr('perf.quads')}</th><th>${tr('perf.fill')}</th></tr></thead><tbody id="perf-rows"></tbody></table></div>
        </div>
        <p class="hint" id="perf-gas"></p>
        <p class="hint">${tr('perf.note')}</p>
        <div class="perf-options">
          <select id="perf-profile" aria-label="${tr('perf.targetLabel')}">
            <option value="mobile">${tr('perf.mobile')}</option><option value="balanced" selected>${tr('perf.balanced')}</option><option value="desktop">${tr('perf.desktop')}</option>
          </select>
          <span id="perf-hint"></span>
          <button id="perf-optimize">${tr('perf.apply')}</button>
        </div>
      </details>
      <div class="review-findings"><div id="diagnosis"></div><div id="warnings"></div></div>
      <button id="try-shell" hidden></button>
      <div class="review-controls">
        <div><b>${tr('review.local')}</b>
          <p class="hint">${tr('review.localHint')}</p>
          <div class="corrections" role="group" aria-label="${tr('review.local')}">
            ${['frame','highlights','tail','loop'].map(key=>
              '<label><input type="checkbox" value="'+key+'" '+(key==='loop'?'':'checked')+'>'+tr('review.fix.'+key)+'</label>').join('')}
          </div>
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
    $('perf-profile').disabled=$('perf-optimize').disabled=running||!history.length;
    $('tune').disabled=running||!history.length;
    for(const input of root.querySelectorAll('.corrections input')) input.disabled=running;
    $('try-shell').disabled=running||!history.length;
    $('refine').disabled=running||!target||!history.length;
    $('review-save').disabled=running||!selected;
    $('review-sweep').disabled=running||!history.length;
    $('compare-view').disabled=running||!selected||!$('sweep-panel').hidden;
    $('compare-view').setAttribute('aria-pressed',comparing);
    $('review-stop').hidden=!running;
    $('rounds').disabled=running;
    $('review-goal').disabled=running;
    for(const b of $('versions').children) b.disabled=running;
  }
  function jump(entry,original,f) {
    if(running) return;
    if(!original) apply(entry.project);
    seek(f);dialog.close();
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
      label.onclick=()=>jump(entry,original,f);
      box.append(label);
    });
    return box;
  }
  function detail(on) {
    $('sweep-panel').hidden=!on;
    $('quick-review').hidden=on;
    $('review-sweep').setAttribute('aria-pressed',on);
    $('review-sweep').textContent=tr(on?'sweep.back':'sweep.open');
    if(!on) $('sweep-panel').replaceChildren();
    buttons();
  }
  function show() {
    if(!$('sweep-panel').hidden) status.textContent=tr('review.rows');
    detail(false);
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
    showPerformance(entry,a);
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
      const data=await call('refine',{project:current.project,targets,prompt:$('review-goal').value.trim()||tr('review.goal'),
        customShader,reference,provider:target.provider,model:target.model});
      if(!insert(data,'AI '+(++pass))) return;
      status.textContent=tr('review.captured');
      if(data.finish) break;
    }
  }
  $('review-sweep').onclick=()=>{
    if(!$('sweep-panel').hidden) {
      detail(false);status.textContent=tr('review.rows');return;
    }
    run(async()=>{
      const entry=history[selected],original=selected===0;
      status.textContent=tr('sweep.progress');
      entry.sweep??=await call('inspect',{project:entry.project,detailed:true});
      showSweep($('sweep-panel'),entry.sweep,f=>jump(entry,original,f),original);
      detail(true);status.textContent=tr('sweep.done');
    });
  };
  $('compare-view').onclick=()=>{comparing=!comparing;show();};
  $('review-save').onclick=()=>{if(selected&&!running) {apply(history[selected].project);dialog.close();}};
  $('try-shell').onclick=()=>run(async()=>{
    const entry=history[selected],{time,planes}=entry.report.views;
    const project=shellVariation(entry.project,planes);
    status.textContent=tr('review.capture');
    const data=await call('inspect',{project,time});
    if(insert(data,tr('review.shellVersion',{n:++pass}),selected===0)) status.textContent=tr('review.kept');
  });
  $('perf-optimize').onclick=()=>run(async()=>{
    status.textContent=tr('review.busy');
    const entry=history[selected],profile=$('perf-profile').value;
    const data=await call('inspect',{project:entry.project,tune:true,profile,time:entry.report.views.time});
    if(insert(data,tr('perf.'+profile)+' '+(++pass),true)) status.textContent=tr('review.kept');
  });
  $('tune').onclick=()=>run(async()=>{
    status.textContent=tr('review.busy');
    const corrections=Array.from(root.querySelectorAll('.corrections input:checked'),input=>input.value);
    const data=await call('inspect',{project:history[selected].project,tune:true,maxParticles:+$('budget').value,corrections});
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

// Decode selected files in dedicated media decoders. Only the canvas JPEG
// reaches the provider. It contains no original file metadata or audio.
async function referenceType(file) {
  if(!(file instanceof Blob)) return;
  const bytes=new Uint8Array(await file.slice(0,12).arrayBuffer());
  const at=(start,...signature)=>signature.every((n,i)=>bytes[start+i]===n);
  const tag=String.fromCharCode(...bytes);
  switch(file.type) {
    case 'image/png': if(at(0,137,80,78,71,13,10,26,10)) return 'image/png';break;
    case 'image/jpeg': if(at(0,255,216,255)) return 'image/jpeg';break;
    case 'image/webp': if(tag.startsWith('RIFF')&&tag.slice(8)==='WEBP') return 'image/webp';break;
    case 'video/webm': if(at(0,26,69,223,163)) return 'video/webm';break;
    case 'video/mp4':
    case 'video/quicktime':
      if(['ftyp','moov','mdat','wide','free','skip'].includes(tag.slice(4,8)))
        return file.type==='video/mp4'?'video/mp4':'video/quicktime';
  }
}

function waitForMedia(video,event) {
  return new Promise((resolve,reject)=>{
    const done=()=>{
      clearTimeout(timer);
      video.removeEventListener(event,ok);
      video.removeEventListener('error',fail);
    };
    const ok=()=>{done();resolve();},fail=()=>{done();reject(Error(tr('review.media')));};
    const timer=setTimeout(fail,12000);
    video.addEventListener(event,ok);
    video.addEventListener('error',fail);
  });
}

async function drawVideo(blob,draw) {
  const video=document.createElement('video');
  video.muted=true;
  video.preload='auto';
  const url=URL.createObjectURL(blob);
  try {
    // Only use a browser-issued media URL from this page's own origin.
    const local=new URL(url);
    if(local.protocol!=='blob:'||local.origin!==(globalThis.location?.origin??'null'))
      throw Error(tr('review.media'));
    const ready=waitForMedia(video,'loadeddata');
    video.src=local.href;
    await ready;
    if(!Number.isFinite(video.duration)||video.duration<=0) throw Error(tr('review.duration'));
    for(let i=0;i<9;i++) {
      const seeked=waitForMedia(video,'seeked');
      video.currentTime=(i+.5)/9*video.duration;
      await seeked;
      draw(video,video.videoWidth,video.videoHeight,i);
    }
  } finally {
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}

export async function referenceSheet(file) {
  const type=await referenceType(file);
  if(!type) throw Error(tr('review.media'));
  const blob=file.slice(0,file.size,type);
  const video=type.startsWith('video/');
  const canvas=document.createElement('canvas');
  const columns=video?3:1;
  const tw=video?480:1024,th=video?270:768;
  canvas.width=columns*tw;canvas.height=columns*th;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#090a0f';ctx.fillRect(0,0,canvas.width,canvas.height);
  function draw(source,w,h,i) {
    if(!w||!h) throw Error(tr('review.media'));
    const k=Math.min(tw/w,th/h);
    ctx.drawImage(source,tw*(i%columns)+(tw-w*k)/2,th*Math.floor(i/columns)+(th-h*k)/2,w*k,h*k);
  }
  if(video) await drawVideo(blob,draw);
  else {
    const image=await createImageBitmap(blob).catch(()=>{throw Error(tr('review.media'));});
    try {draw(image,image.width,image.height,0);}
    finally {image.close();}
  }
  const data=canvas.toDataURL('image/jpeg',.84).split(',')[1];
  if(!data||data.length>1200000) throw Error(tr('review.size'));
  return data;
}
