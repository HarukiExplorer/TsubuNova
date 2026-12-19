import {tr} from './i18n.mjs';
import {inspectLive} from './live-session.mjs';
import {liveName,receiptName} from './live.mjs';

const $=id=>document.getElementById(id);
const label=(key,args)=>tr('live.'+key,args);
const reason=e=>['changed','different','invalid','denied'].includes(e?.code)?e.code:
  e?.name==='NotAllowedError'?'denied':'failed';

export function bindLive({modal,current,notice}) {
  const dialog=$('dialog'),badge=$('live-badge');
  let link,sending=false,lastRevision,lastEdit,lastTime,next=0,state='off';
  let written=0,stopping=false,receipt='',checking=false,nextCheck=0;
  const warn=e=>{e.preventDefault();e.returnValue=true;};
  function paint() {
    const extra=receipt&&state!=='different'?label(receipt):'';
    const status=label(state,{n:written,time:lastTime?.toFixed(3)})+(extra?' · '+extra:'');
    badge.hidden=!link;
    badge.textContent=label(state==='different'?'paused':receipt==='received'?'confirmed':'badge');
    badge.dataset.receipt=state==='different'?'':receipt;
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
    link=null;receipt='';nextCheck=0;
    window.removeEventListener('beforeunload',warn);
    state=error?reason(error):'off';
    paint();
    if(error) {
      if(dialog.open&&$('live-panel')) show();
      else notice(label(state),8000);
    }
  }
  function checkReceipt(now) {
    if(checking||!link.monitoring||now<nextCheck||receipt==='received'||state==='different') return;
    checking=true;nextCheck=now+500;
    const session=link,count=written;
    function update(value) {
      if(session!==link||stopping||sending||count!==written||receipt===value) return;
      receipt=value;paint();
    }
    session.received().then(ok=>update(ok?'received':'waiting'))
      .catch(()=>update('unreadable')).finally(()=>{checking=false;});
  }
  function tick(now) {
    if(!link||sending||stopping||now<next) return;
    const {project,playing,time,revision,edit}=current();
    const held=playing?-1:time;
    if(lastRevision===revision&&lastTime===held&&lastEdit===edit) {checkReceipt(now);return;}
    if(link.monitoring) {receipt='waiting';nextCheck=0;paint();}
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
        <div id="live-receipt">
          <p class="hint">${label('confirmHelp',{file:receiptName})}</p>
          <button id="live-confirm">${label('confirmPick')}</button>
        </div>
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
    $('live-receipt').hidden=!link;
    const track=$('live-confirm');
    track.onclick=async()=>{
      const session=link;
      if(!session||stopping) return;
      track.disabled=true;
      try {
        const [handle]=await window.showOpenFilePicker({multiple:false,excludeAcceptAllOption:true,
          types:[{description:receiptName,accept:{'application/octet-stream':['.tnack']}}]});
        if(!open()||session!==link||stopping) return;
        await session.monitor(handle);
        if(session!==link||stopping) return;
        receipt='waiting';lastEdit=Symbol();next=0;paint();tick(performance.now());
      } catch(error) {
        if(open()&&error.name!=='AbortError') $('live-status').textContent=label('unreadable');
      } finally {if(open()) track.disabled=false;}
    };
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
