import {tr} from './i18n.mjs';
import {inspectLive} from './live-session.mjs';
import {liveName} from './live.mjs';

const $=id=>document.getElementById(id);
const label=(key,args)=>tr('live.'+key,args);
const reason=e=>['changed','different','invalid','denied'].includes(e?.code)?e.code:
  e?.name==='NotAllowedError'?'denied':'failed';

export function bindLive({modal,current,notice}) {
  const dialog=$('dialog'),badge=$('live-badge');
  let link,sending=false,lastRevision,lastEdit,lastTime,next=0,state='off';
  let written=0,stopping=false;
  const warn=e=>{e.preventDefault();e.returnValue=true;};
  function paint() {
    const status=label(state,{n:written,time:lastTime?.toFixed(3)});
    badge.hidden=!link;
    badge.textContent=label(state==='different'?'paused':'badge');
    badge.dataset.state=state;
    badge.title=status;
    badge.setAttribute('aria-label','Live Link · '+status);
    badge.classList.toggle('paused',state==='different');
    const info=$('live-status');
    if(info) {
      info.textContent=status;
      info.classList.toggle('error',!['off','ready','sent','held','sending'].includes(state));
    }
  }
  function clear(error) {
    link=null;
    window.removeEventListener('beforeunload',warn);
    state=error?reason(error):'off';
    paint();
    if(error) {
      if(dialog.open&&$('live-panel')) show();
      else notice(label(state),8000);
    }
  }
  function tick(now) {
    if(!link||sending||stopping||now<next) return;
    const {project,playing,time,revision,edit}=current();
    const held=playing?-1:time;
    if(lastRevision===revision&&lastTime===held&&lastEdit===edit) return;
    lastTime=held;lastRevision=revision;lastEdit=edit;
    sending=true;next=now+125;
    link.send(project,held).then(result=>{
      if(stopping) return;
      written=link.writes;
      state=result==='sent'&&held>=0?'held':result;
      paint();
    }).catch(e=>{if(!stopping) clear(e);}).finally(()=>{sending=false;});
  }
  async function stop() {
    if(!link||stopping) return;
    stopping=true;
    $('live-stop').disabled=true;
    try {await link.stop();clear();}
    catch(e) {clear(e);}
    finally {stopping=false;}
    if(dialog.open&&$('live-panel')) show();
  }
  function show() {
    modal('Live Link',`
      <div id="live-panel">
        <p>${label('intro')}</p>
        <ol><li>${label('copy',{file:liveName})}</li>
        <li>${label('enable')}</li><li>${label('choose',{file:liveName})}</li></ol>
        <p class="hint">${label('limits')}</p>
        <p id="live-status" role="status"></p>
        <div class="buttons">
          <button id="live-choose">${label('pick')}</button>
          <button id="live-start" class="primary" disabled>${label('start')}</button>
          <button id="live-stop">${label('stop')}</button>
        </div>
      </div>`);
    const pick=$('live-choose'),start=$('live-start'),end=$('live-stop');
    const open=()=>dialog.open&&pick.isConnected;
    const supported=typeof window.showOpenFilePicker==='function';
    pick.hidden=start.hidden=!!link||!supported;
    end.hidden=!link;end.disabled=stopping;
    if(!link&&!supported) state='unsupported';
    else if(!link&&state==='ready') state='off';
    end.onclick=stop;
    paint();
    let begin;
    pick.onclick=async()=>{
      pick.disabled=start.disabled=true;
      begin=null;
      try {
        const [handle]=await window.showOpenFilePicker({multiple:false,excludeAcceptAllOption:true,
          types:[{description:'TsubuNova Live Link',accept:{'application/octet-stream':['.tnlive']}}]});
        begin=await inspectLive(handle,current().project);
        if(open()) {
          state='ready';start.disabled=false;start.focus();
        }
      } catch(e) {if(open()) state=e.name==='AbortError'?'off':reason(e);}
      finally {if(open()) {pick.disabled=false;paint();}}
    };
    start.onclick=async()=>{
      if(!begin||link) return;
      pick.disabled=start.disabled=true;
      try {
        const writer=await begin();
        if(!open()) return;
        link=writer;state='sending';written=0;
        lastRevision=lastEdit=lastTime=undefined;next=0;
        window.addEventListener('beforeunload',warn);
        paint();dialog.close();tick(performance.now());
      } catch(e) {if(open()) {pick.disabled=false;state=reason(e);paint();}}
    };
  }
  badge.onclick=show;
  document.addEventListener('tsubunova:language',paint);
  return {show,tick};
}
