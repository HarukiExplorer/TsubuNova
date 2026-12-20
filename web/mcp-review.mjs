import {tr} from './i18n.mjs';
import {camera,createRenderer,kernel} from './renderer.mjs';
import {checkEdit} from './editing.mjs';
import {serializeProject,validate} from './project.mjs';

// The two previews share a private surface and camera. Neither changes the
// stage, history, current selection, audio or the saved MCP revision.
export function reviewChanges(before,after) {
  const changes=[];
  for(let i=0;i<Math.max(before.layers.length,after.layers.length);i++) {
    const a=before.layers[i],b=after.layers[i];
    const keys=changedKeys(a,b);
    if(keys.length) changes.push({index:i,name:(b??a).name,keys,sign:!a?'+':!b?'−':'~'});
  }
  return {changes,settings:changedKeys(before,after).filter(k=>k!=='layers')};
}

function changedKeys(a,b) {
  return [...new Set([...Object.keys(a??{}),...Object.keys(b??{})])]
    .filter(k=>serializeProject(a?.[k])!==serializeProject(b?.[k]));
}

export function checkReview(base,next) {
  checkEdit(base,next);
  if(base.layers.some((l,i)=>l.locked&&!next.layers[i]?.locked)) throw Error(tr('tracks.protected'));
}

export function createReview({$,el,bytes,dialog,snapshot,acceptEdit,view}) {
  let core,surface,draw;
  return async({panel,base,next,revision,back})=>{
    validate(next);
    const open=()=>dialog.open&&panel.isConnected&&!panel.hidden;
    panel.innerHTML=`
      <div id="mcp-pair"></div>
      <div id="mcp-scrub">
        <input id="mcp-time" type="range" min="0" step="0.005" aria-label="${tr('ui.scrub')}">
        <output id="mcp-stamp"></output>
        <button id="mcp-turn">↻ 45°</button>
      </div>
      <details id="mcp-delta" open><summary></summary><ul></ul></details>
      <p class="hint">${tr('review.note')}</p>
      <p class="error" role="alert" id="mcp-warning"></p>
      <div class="buttons"><button id="mcp-back">${tr('review.back')}</button>
      <button id="mcp-apply" class="primary" disabled>${tr('review.apply')}</button></div>`;
    const apply=$('mcp-apply'),warning=$('mcp-warning'),seek=$('mcp-time');
    $('mcp-back').onclick=back;
    $('mcp-back').focus();
    const ready=()=>open()&&panel.contains(apply);
    const {changes,settings}=reviewChanges(base,next);
    const list=$('mcp-delta').querySelector('ul');
    $('mcp-delta').querySelector('summary').textContent=tr('review.delta',{n:changes.length})+
      (settings.length?' · '+settings.join(', '):'');
    for(const {index,name,keys,sign} of changes) {
      const title=sign+' '+(index+1)+' · '+name;
      list.append(el('li','',sign==='~'?title+' · '+keys.join(', '):title));
    }
    const projects=[base,next],shot={...view};
    const targets=projects.map((p,i)=>{
      const item=el('div'),canvas=el('canvas');
      canvas.width=448;canvas.height=252;
      const n=p.layers.reduce((sum,l)=>sum+(l.enabled?l.count:0),0);
      const title=tr(i?'review.after':'review.before')+' · '+p.name;
      item.append(el('strong','',title),canvas,el('span','',p.duration+' s · '+tr('main.count',{count:n})));
      $('mcp-pair').append(item);
      return canvas.getContext('2d',{alpha:false});
    });
    seek.max=Math.max(base.duration,next.duration);
    seek.value=Math.min(base.duration,next.duration)*.35;
    let pending=false;
    function paint() {
      pending=false;
      if(!ready()) return;
      try {
        const at=seek.valueAsNumber;
        $('mcp-stamp').textContent=at.toFixed(2)+' s';
        for(const [i,p] of projects.entries()) {
          const target=targets[i],{width:w,height:h}=target.canvas;
          target.clearRect(0,0,w,h);
          if(at>p.duration) continue;
          const cam=camera(shot,p,w,h);
          core.set(p);
          draw(draw.sample(p.seed,at,cam),cam,w,h,false);
          target.drawImage(surface,0,0,w,h);
        }
      } catch(e) {warning.textContent=e.message;apply.disabled=true;}
    }
    function redraw() {
      if(!pending) {pending=true;requestAnimationFrame(paint);}
    }
    try {
      // A pending load must not replace the renderer of a reopened dialog.
      const loaded=core??await kernel(bytes);
      if(!ready()) return;
      core=loaded;
      surface??=el('canvas');
      draw??=createRenderer(surface,core);
      for(const p of projects) draw.prepare(p);
      seek.oninput=redraw;
      $('mcp-turn').onclick=()=>{shot.yaw+=Math.PI/4;redraw();};
      paint();
      checkReview(base,next);
      if(!warning.textContent) apply.disabled=!changes.length&&!settings.length;
    } catch(e) {if(ready()) warning.textContent=e.message;}
    apply.onclick=()=>{
      if(!ready()||apply.disabled) return;
      try {
        if(snapshot()!==revision) throw Error(tr('review.changed'));
        checkReview(base,next);
        acceptEdit(next,base);
        dialog.close();
      } catch(e) {warning.textContent=e.message;apply.disabled=true;}
    };
  };
}
