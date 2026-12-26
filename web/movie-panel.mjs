import {tr} from './i18n.mjs';
import {camera,createRenderer,kernel} from './renderer.mjs';
import {codecOptions,movieAt,moviePlan,movieModes,movieRates,movieSizes} from './movie.mjs';
import {soundJob} from './sound.mjs';
import {prepareShot,shotPicture,shotMoment} from './shot-record.mjs';

const $=id=>document.getElementById(id);
const label=k=>tr('movie.'+k);
export const movieButton=(icon='')=>`<button class="target" value="movie"><span class="engine-icon">▶</span>
  <span><strong>${label('title')}</strong><small>${label('hint')}</small></span>${icon}</button>`;

let core,draw,surface;
export function moviePanel({project,view,slots,modal,download,replay,dialog=$('dialog')}) {
  const shot=replay?prepareShot(project,replay.record,replay.offset,replay.rate):null;
  const duration=shot?.duration??project.duration;
  const modes=shot?movieModes.filter(mode=>mode!=='move'):movieModes;
  const select=(key,list,value)=>`<label>${label(key)}<select id="film-${key}">${list.map(option=>{
    const [id,title]=Array.isArray(option)?option:[option,option];
    return `<option value="${id}"${id===value?' selected':''}>${title}</option>`;
  }).join('')}</select></label>`;
  const number=(key,name,min,max,value,step='any')=>`<label>${name}<input type="number" id="film-${key}"
    min="${min}" max="${max}" step="${step}" value="${value}"></label>`;
  modal(label('title'),`
    <div id="movie-panel">
      <div class="film-stage">
        <canvas id="film-view"></canvas>
        <video id="film-result" controls playsinline hidden></video>
      </div>
      <input type="range" id="film-time" min="0" max="1" step="1" value="0" aria-label="${tr('ui.scrub')}">
      <output id="film-summary"></output>
      <fieldset id="film-settings">
        ${select('format',[['mp4','MP4'],['webm','WebM']])}
        ${select('ratio',[['wide','16:9'],['vertical','9:16'],['square','1:1']])}
        ${select('sizeLabel',movieSizes.map(n=>[n,n+'p']),720)}
        ${select('rate',movieRates.map(n=>[n,n+' fps']),30)}
        ${select('mode',modes.map(k=>[k,shot&&k==='still'?tr('replay.camera'):label(k)]))}
        ${number('turn',label('turn'),-360,360,360,1)}
        ${number('startTime',tr('export.start'),0,duration,0)}
        ${number('end',tr('export.end'),0,duration,duration)}
        ${number('loops',label('loops'),1,4,1,1)}
        ${select('quality',['standard','fine'].map(k=>[k,label(k)]))}
        <label class="film-audio"><input type="checkbox" id="film-sound">${label('sound')}</label>
      </fieldset>
      <p id="film-note" class="hint">${shot?tr('replay.movieHint'):label('info')}</p>
      <progress id="film-progress" hidden></progress>
      <div id="film-message" role="status"></div>
      <div class="buttons">
        <button id="film-cancel">${tr('main.cancel')}</button>
        <button id="film-stop" hidden>${tr('export.stop')}</button>
        <button id="film-again" hidden>${label('again')}</button>
        <button id="film-start" class="primary" disabled>${label('start')}</button>
        <button id="film-save" class="primary" hidden></button>
      </div>
    </div>`);
  const panel=$('movie-panel'),time=$('film-time'),canvas=$('film-view');
  const settings=$('film-settings'),start=$('film-start'),save=$('film-save'),video=$('film-result');
  const stop=$('film-stop'),progress=$('film-progress'),message=$('film-message');
  const ctx=canvas.getContext('2d',{alpha:false});
  const from=$('film-startTime'),to=$('film-end');
  let manualRange;
  let token=0,worker,file,url,plan,options,drawn=false,dirty=false;
  const open=()=>dialog.open&&panel.isConnected;
  function state(busy=false) {
    settings.disabled=busy;
    time.disabled=busy;
    start.hidden=busy||!!file;
    stop.hidden=progress.hidden=!busy;
    save.hidden=video.hidden=$('film-again').hidden=!file;
    canvas.hidden=settings.hidden=time.hidden=$('film-note').hidden=!!file;
    $('film-cancel').hidden=busy;
    $('film-cancel').textContent=tr(file?'ui.close':'main.cancel');
    message.textContent='';message.className='';
  }
  function release() {
    token++;
    worker?.terminate();worker=null;
    if(url) {
      video.pause();video.removeAttribute('src');video.load();
      URL.revokeObjectURL(url);url=null;file=null;
    }
  }
  function fail(msg) {
    release();state();
    message.className='error';message.textContent=msg;
  }
  function preview() {
    if(!plan||!drawn||dirty) return;
    dirty=true;
    requestAnimationFrame(()=>{
      dirty=false;
      if(!plan||!open()||file||worker) return;
      try {
        const scale=540/Math.max(plan.height,plan.width);
        const w=canvas.width=Math.round(plan.width*scale),h=canvas.height=Math.round(plan.height*scale);
        const eye=movieAt(plan,+time.value);
        const frame=shot?shotPicture(project,shot,eye.time,w,h,eye.yaw):
          {cam:camera(eye,project,w,h),time:eye.time};
        draw(draw.sample(project.seed,frame.time,frame.cam),frame.cam,w,h,false);
        ctx.drawImage(surface,0,0,w,h);
      } catch {drawn=false;message.textContent=label('encode');}
    });
  }
  function summary() {
    if(plan) {
      const {width,height,frames,fps}=plan;
      const readout=file?(file.size/1048576).toFixed(2)+' MiB':movieAt(plan,+time.value).time.toFixed(3)+' s';
      $('film-summary').textContent=width+' × '+height+' · '+fps+' fps · '+(frames/fps).toFixed(2)+' s · '+readout;
    } else $('film-summary').textContent='';
  }
  async function changed(initial=false) {
    if(worker||file||!open()) return;
    const id=++token,mode=$('film-mode').value;
    $('film-turn').disabled=mode!=='orbit';
    if(mode==='move') {
      manualRange??=[from.value,to.value];
      from.value=to.value='';
    } else if(manualRange) {
      [from.value,to.value]=manualRange;
      manualRange=null;
    }
    from.disabled=to.disabled=mode==='move';
    start.disabled=true;plan=null;
    message.className='';message.textContent='';
    const value=name=>$('film-'+name).value;
    const number=name=>$('film-'+name).valueAsNumber;
    try {
      options={format:value('format'),ratio:value('ratio'),size:+value('sizeLabel'),fps:+value('rate'),
        mode,orbit:mode==='orbit'?number('turn'):0,start:number('startTime'),end:number('end'),loops:number('loops'),
        quality:value('quality'),sound:$('film-sound').checked};
      if(shot&&options.end>duration) throw Error('movie.options');
      plan=moviePlan(shot?Math.max(.5,duration):duration,view,slots,options);
      if(plan.keys) {from.value=plan.start;to.value=plan.end;}
      time.max=plan.count-1;
      time.value=Math.max(0,Math.min(plan.count-1,Math.round((view.time-plan.start)*plan.fps)));
      preview();summary();
      const supported=await codecOptions(plan);
      if(id!==token||!open()) return;
      if(initial&&!supported&&options.format==='mp4'&&await codecOptions({...plan,format:'webm'})) {
        if(id!==token||!open()) return;
        $('film-format').value='webm';return changed();
      }
      if(!supported) throw Error('movie.unsupported');
      start.disabled=false;
    } catch(e) {
      if(id===token&&open()) {
        summary();
        message.className='error';
        message.textContent=tr(/^views\.|^movie\./.test(e.message)?e.message:'movie.options');
      }
    }
  }
  start.onclick=async()=>{
    if(!plan||start.disabled||worker||settings.disabled) return;
    const id=++token;
    state(true);progress.max=plan.frames;progress.value=0;
    message.textContent=label('preparing');
    const active=()=>id===token&&open();
    try {
      const spatial=shot?{yaw:shotMoment(shot,0).view.yaw}:{move:plan};
      const channels=plan.sound?(await soundJob('mix',project,spatial)).channels:null;
      if(!active()) return;
      worker=new Worker(import.meta.webDemo?'/movie.js':'/movie-worker.mjs',{type:'module'});
      worker.onerror=worker.onmessageerror=()=>{if(active()) fail(label('encode'));};
      worker.onmessage=({data})=>{
        if(!active()) return;
        if(data.error) {fail(tr(data.error));return;}
        if(data.file) {
          release();file=data.file;
          url=URL.createObjectURL(file);
          video.src=url;
          save.textContent=tr('movie.save',{format:plan.format.toUpperCase()});
          state();summary();
          if(data.backend) $('film-summary').textContent+=' · '+data.backend;
          return;
        }
        progress.value=data.done;
        message.textContent=tr('movie.progress',{i:data.done,n:data.total});
      };
      worker.postMessage({project,view,slots,options,channels,replay},channels?.map(x=>x.buffer)??[]);
    } catch(e) {if(active()) fail(e.message===tr('sound.missing')?e.message:label('encode'));}
  };
  stop.onclick=$('film-again').onclick=()=>{release();state();changed();};
  save.onclick=()=>{if(file) download(file,'.'+plan.format,project.name+(shot?'-'+(shot.record.cut==null?shot.record.branch:'cancel'):''));};
  $('film-cancel').onclick=()=>dialog.close();
  dialog.addEventListener('close',release,{once:true});
  settings.oninput=()=>{if(!settings.disabled) changed();};
  time.oninput=()=>{summary();preview();};
  state();changed(true);
  (async()=>{
    try {
      if(!core) {
        const response=await fetch('/tsubunova.wasm');
        if(!response.ok) throw Error();
        core=await kernel(await response.arrayBuffer());
      }
      if(!open()) return;
      surface??=document.createElement('canvas');
      draw??=createRenderer(surface,core);
      draw.prepare(project);core.set(project);drawn=true;preview();
    } catch {if(open()) message.textContent=label('encode');}
  })();
}
