import {bindTimeStrip} from './time-strip.mjs';
import {bindEffectGraph} from './effect-panel.mjs';
import {tr} from './i18n.mjs';
import {timeline,follows,continuous,channels} from './timing.mjs';
import {setGroup,members,lockLayers,moveKeys,resizeLayer,shiftLayers,soloPreview} from './editing.mjs';

export function bindTracks({modal,updatePlay,clock,source,current,selected,select,el,button,notice,commit,preview,seek,savePart}) {
  const $=id=>document.getElementById(id);
  const panel=$('tracks-panel'),root=$('track-rows'),name=$('group-name'),toggle=$('tracks');
  const graph=bindEffectGraph({current,selected,select,el,button,notice,commit,seek,savePart});
  const strip=bindTimeStrip({modal,button,updatePlay,$,panel,clock,current,el,source,seek,commit,notice});
  const marked=new Set();
  let solo=[],drag;
  const chosen=()=>marked.size?[...marked]:[selected()];
  const moving=i=>marked.has(i)?[...marked]:members(current(),i);
  const shown=p=>soloPreview(p,solo);
  const snap=()=>Number($('track-snap').value);
  function safe(action) {
    try {action();}
    catch(e) {notice(e.message);}
  }
  function reset() {
    graph.reset();strip.reset();
    marked.clear();solo=[];name.value='';drag=null;
  }
  function focus(i,kind) {
    root.children[i]?.querySelector(kind)?.focus({preventScroll:true});
  }
  function controls() {
    const p=current(),items=chosen().map(i=>p.layers[i]);
    const locked=items.some(l=>l.locked);
    $('group').disabled=locked||items.length<2;
    $('ungroup').disabled=locked||!items.some(l=>l.group);
    $('lock').textContent=tr(locked?'tracks.unlock':'tracks.lock');
    $('lock').setAttribute('aria-pressed',locked);
    $('pick-none').textContent=tr('tracks.marked',{count:marked.size});
    $('pick-none').disabled=!marked.size;
    $('solo').setAttribute('aria-pressed',!!solo.length);
    $('solo').title=tr('tracks.soloHint');
    toggle.classList.toggle('has-solo',!!solo.length);
    $('tracks-badge').hidden=!solo.length;
  }
  toggle.onclick=()=>{
    panel.hidden=!panel.hidden;
    toggle.setAttribute('aria-expanded',!panel.hidden);
    render();
  };
  $('group').onclick=()=>safe(()=>{
    if(!name.value.trim()) {name.focus();notice(tr('tracks.groupName'));return;}
    const next=setGroup(current(),chosen(),name.value);
    name.value='';marked.clear();commit(next);
  });
  name.onkeydown=e=>{if(!e.isComposing&&e.key==='Enter') $('group').click();};
  $('ungroup').onclick=()=>safe(()=>commit(setGroup(current(),chosen(),null)));
  $('lock').onclick=()=>safe(()=>{
    const indices=chosen();
    commit(lockLayers(current(),indices,!indices.some(i=>current().layers[i].locked)));
  });
  $('track-save').onclick=()=>savePart(chosen()[0],chosen());
  $('pick-none').onclick=()=>{marked.clear();render();};
  $('solo').onclick=()=>{
    solo=solo.length?[]:chosen();preview(current());render();
  };
  function place(p) {
    const percent=s=>Math.max(0,Math.min(100,s/p.duration*100))+'%';
    timeline(p.layers).forEach((l,i)=>{
      const lane=root.children[i].lastChild;
      const start=l.delay??0,end=start+l.life,tail=continuous(l)?p.duration:end+(l.motion==='volume'?l.linger??0:0);
      const bar=lane.querySelector('.clip'),handle=lane.querySelector('.trim');
      lane.style.setProperty('--start',percent(start));
      lane.style.setProperty('--end',percent(end));
      lane.style.setProperty('--tail',percent(tail));
      lane.classList.toggle('clipped',start>=p.duration||!continuous(l)&&tail>p.duration+.00001);
      bar.title=l.name+' · '+start.toFixed(3)+' s → '+end.toFixed(3)+' s';
      bar.firstChild.textContent=start.toFixed(2)+'  /  '+l.life.toFixed(2);
      bar.setAttribute('aria-label',bar.title+' · '+tr('tracks.move'));
      if(handle) handle.title=l.name+' · '+tr('tracks.resize')+' · '+l.life.toFixed(3)+' s';
      for(const point of lane.querySelectorAll('.cue')) {
        const at=l.keys?.[Number(point.dataset.key)]?.at??Number(point.dataset.at);
        const t=start+l.life*at;
        point.hidden=t>p.duration;
        point.style.left=percent(t);
        point.title=point.dataset.label+' · '+t.toFixed(3)+' s';
      }
    });
  }
  function cancel() {
    if(!drag) return;
    drag=null;
    preview(current());render();
  }
  window.addEventListener('keydown',e=>{
    if(!drag) return;
    if(e.key==='Escape') cancel();
    if(!['Shift','Alt'].includes(e.key)) {e.preventDefault();e.stopPropagation();}
  },true);
  window.addEventListener('blur',cancel);
  function bind(control,i,trim,at) {
    const type=at!==undefined?'.cue[data-key="'+control.dataset.key+'"]':trim?'.trim':'.clip';
    function change(p,delta,single) {
      if(at!==undefined) return moveKeys(p,i,at,delta);
      return trim?resizeLayer(p,i,p.layers[i].life+delta):shiftLayers(p,single?[i]:moving(i),delta);
    }
    control.onkeydown=e=>{
      if(e.key!=='ArrowLeft'&&e.key!=='ArrowRight') return;
      e.preventDefault();
      safe(()=>{
        const delta=(e.key==='ArrowLeft'?-1:1)*(e.altKey?.005:snap());
        commit(change(current(),delta,e.shiftKey),i);focus(i,type);
      });
    };
    control.onpointerdown=e=>{
      if(drag||e.button!==0||!e.isPrimary) return;
      const width=control.parentNode.clientWidth;
      if(!width) return;
      control.setPointerCapture(e.pointerId);
      drag={base:current(),x:e.clientX,width,id:e.pointerId,control};
    };
    control.onpointermove=e=>{
      if(!drag||drag.control!==control||drag.id!==e.pointerId) return;
      const dx=e.clientX-drag.x;
      if(!drag.next&&Math.abs(dx)<3) return;
      const d=dx/drag.width*drag.base.duration,unit=e.altKey?.005:snap();
      try {
        drag.next=change(drag.base,Math.round(d/unit)*unit,e.shiftKey);
        place(drag.next);preview(drag.next);
      } catch(err) {cancel();notice(err.message);}
    };
    control.onpointerup=e=>{
      if(!drag||drag.control!==control||drag.id!==e.pointerId) return;
      const {next}=drag;
      drag=null;
      if(next) {commit(next,i);focus(i,type);}
    };
    control.onlostpointercapture=()=>{if(drag?.control===control) cancel();};
    control.onpointercancel=cancel;
  }
  function render() {
    if(drag) return;
    const p=current(),layer=p.layers[selected()];
    $('scope').disabled=!$('edit').checked;
    $('scope-layer').textContent=tr('tracks.layer')+' · '+layer.name;
    $('scope-group').disabled=!layer.group;
    $('scope-group').textContent=tr('tracks.group')+(layer.group?' · '+layer.group:'');
    if(!layer.group&&$('scope').value==='group') $('scope').value='layer';
    controls();graph.render();strip.render();
    if(panel.hidden) return;
    const pos=root.parentNode.scrollTop;
    root.replaceChildren();
    const effective=timeline(p.layers);
    p.layers.forEach((l,i)=>{
      const row=el('div','track-row'),head=el('div','track-head'),lane=el('div','track-lane');
      const check=el('input'),title=button(l.name,()=>select(i),'track-name',l.locked?'lock':'');
      row.classList.toggle('current',i===selected());
      row.classList.toggle('silent',solo.length?!solo.includes(i):!l.enabled);
      row.style.setProperty('--ink',l.color);
      check.type='checkbox';check.checked=marked.has(i);check.setAttribute('aria-label',tr('tracks.pick',{name:l.name}));
      check.onchange=()=>{if(check.checked) marked.add(i);else marked.delete(i);controls();};
      title.title=l.name;
      head.append(check,title);
      if(l.group) {
        const group=button(l.group,()=>{
          const all=members(p,i),off=all.every(j=>marked.has(j));
          for(const j of all) {if(off) marked.delete(j);else marked.add(j);}
          render();
        },'track-group');
        group.title=tr('tracks.pick',{name:l.group});head.append(group);
      }
      const bar=button('',()=>select(i),'clip');
      bar.append(el('span'));bar.disabled=!!l.locked;
      bind(bar,i,false);
      lane.append(el('div','track-tail'),bar);
      if(!l.locked&&!follows(l)) {
        const handle=button('',()=>select(i),'trim');
        bind(handle,i,true);lane.append(handle);
      }
      const cues=new Map();
      for(const k of effective[i].keys??[]) {
        if(!cues.has(k.at)) cues.set(k.at,[]);
        cues.get(k.at).push(tr(channels[k.channel]));
      }
      for(const [at,labels] of cues) {
        const point=button('',()=>{
          seek((effective[i].delay??0)+at*effective[i].life);
          select(i,effective[i].keys.find(k=>k.at===at));
        },'cue');
        point.dataset.at=at;point.dataset.label=labels.join(' · ');
        const index=l.keys?.findIndex(k=>k.at===at)??-1;
        if(index>=0&&!l.locked&&!l.keys.some(k=>k.at===at&&k.channel==='progress'&&(at===0||at===1))) {
          point.dataset.key=index;bind(point,i,false,at);
        }
        lane.append(point);
      }
      lane.onclick=e=>{
        if(e.target===lane) seek((e.clientX-lane.getBoundingClientRect().left)/lane.clientWidth*p.duration);
      };
      row.append(head,lane);root.append(row);
    });
    place(p);root.parentNode.scrollTop=pos;
  }
  $('edit').addEventListener('change',render);
  return {render,reset,shown,cancel,marked:()=>[...marked],tick(t) {
    graph.tick(t);
    if(!panel.hidden) strip.tick(t);
  }};
}
