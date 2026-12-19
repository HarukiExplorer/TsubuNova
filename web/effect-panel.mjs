import {tr} from './i18n.mjs';
import {events,continuous} from './timing.mjs';
import {canFollow,editLink,flowLayout} from './effect-graph.mjs';

const width=166,height=62,pad=22,dx=226,dy=77;
const point=({col,row})=>[pad+col*dx,pad+row*dy];
const anchor=({col,row},out)=>[pad+col*dx+(out?width:0),pad+row*dy+height/2];
const $=id=>document.getElementById(id);

function wire(svg,[x,y],[u,v],color) {
  const path=document.createElementNS('http://www.w3.org/2000/svg','path');
  const bend=Math.max(32,(u-x)*.52);
  path.setAttribute('d','M'+x+','+y+' C'+(x+bend)+','+y+' '+(u-bend)+','+v+' '+u+','+v);
  path.setAttribute('stroke',color);
  svg.append(path);
  return path;
}

export function bindEffectGraph({current,selected,select,button,el,commit,seek,notice,savePart}) {
  const toggle=$('effect-graph'),panel=$('flow-panel'),stage=$('flow-stage'),view=$('flow-view');
  const controls=$('flow-controls'),status=$('flow-hint');
  let pending,drag,model,nodes=[],previous,clock=0;
  const active=()=>!panel.hidden;
  function reset() {
    pending=drag=undefined;
    stage.classList.remove('wiring');
    stage.querySelector('.pending')?.classList.remove('pending');
    stage.querySelector('.tether')?.remove();
    status.textContent=tr('flow.hint');
  }
  function reveal(index) {
    const card=nodes[index];
    if(!card) return;
    const x=stage.offsetLeft+card.offsetLeft,y=stage.offsetTop+card.offsetTop;
    if(x<view.scrollLeft+14||x+width+14>view.scrollLeft+view.clientWidth)
      view.scrollLeft=x-(view.clientWidth-width)/2;
    if(y<view.scrollTop+8||y+height+8>view.scrollTop+view.clientHeight)
      view.scrollTop=y-(view.clientHeight-height)/2;
  }
  toggle.onclick=()=>{
    reset();
    // Close the timeline before marking the graph active. Its own click
    // handler closes any graph that was already open.
    if(!active()&&!$('tracks-panel').hidden) $('tracks').click();
    panel.hidden=active();
    toggle.setAttribute('aria-expanded',active());
    if(active()) {
      render();reveal(selected());
    }
  };
  $('tracks').addEventListener('click',()=>{if(active()) toggle.click();});
  window.addEventListener('blur',reset);
  window.addEventListener('keydown',e=>{
    if(active()&&e.key==='Escape'&&(drag||pending!=null)) {
      reset();e.preventDefault();e.stopPropagation();
    }
  },true);
  function choose(i) {
    reset();select(i);reveal(i);
    nodes[i]?.querySelector('.flow-title').focus({preventScroll:true});
  }
  function change(i,options,focus) {
    reset();
    try {
      const p=editLink(current(),i,options);
      commit(p,i);reveal(i);
      if(focus) $(focus)?.focus({preventScroll:true});
      else nodes[i]?.querySelector('.flow-title').focus({preventScroll:true});
    } catch(e) {
      render();notice(e.message);
    }
  }
  function connect(i,parent) {
    if(parent===i) {reset();return;}
    change(i,{parent,event:'end',delay:0},'flow-event');
  }
  function arm(i) {
    if(pending===i) return reset();
    reset();pending=i;
    nodes[i].classList.add('pending');
    stage.classList.add('wiring');
    status.textContent=tr('flow.target',{name:current().layers[i].name});
  }
  function bindPort(port,i,svg) {
    port.onclick=e=>{if(e.detail===0) arm(i);};
    port.onpointerdown=e=>{
      if(!e.isPrimary||e.button!==0||drag) return;
      port.setPointerCapture(e.pointerId);
      drag={id:e.pointerId,x:e.clientX,y:e.clientY};
    };
    port.onpointermove=e=>{
      if(!drag||drag.id!==e.pointerId) return;
      if(!drag.line&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<4) return;
      const r=stage.getBoundingClientRect();
      stage.classList.add('wiring');
      drag.line?.remove();
      drag.line=wire(svg,anchor(model.nodes[i],true),[e.clientX-r.left,e.clientY-r.top],'#ffb573');
      drag.line.classList.add('tether');
    };
    port.onpointerup=e=>{
      if(!drag||drag.id!==e.pointerId) return;
      const moved=!!drag.line;
      drag=undefined;
      if(!moved) return arm(i);
      const target=document.elementFromPoint(e.clientX,e.clientY)?.closest('.flow-node');
      if(target&&stage.contains(target)) connect(Number(target.dataset.index),i);
      else reset();
    };
    port.onlostpointercapture=()=>{if(drag) reset();};
    port.onpointercancel=reset;
  }
  function settings(p,i) {
    const layer=p.layers[i],parent=layer.trigger??-1;
    const add=(key,label,box)=>{
      box.id='flow-'+key;
      box.disabled=!!layer.locked;
      const row=el('label','flow-control');
      row.append(el('span','',label),box);controls.append(row);
      return box;
    };
    function numeric(key,label,value,max,step,apply) {
      const field=el('input');
      Object.assign(field,{type:'number',min:0,max,step,value});
      field.onchange=()=>{
        const n=field.valueAsNumber;
        if(!Number.isFinite(n)||n<0||n>max) {field.value=value;return;}
        change(i,apply(n),field.id);
      };
      field.onkeydown=e=>{if(e.key==='Enter') field.blur();};
      add(key,label,field);
    }
    controls.replaceChildren();
    const jump=button('▶ '+model.nodes[i].start.toFixed(3)+' s',()=>{
      seek(model.nodes[i].start);reveal(i);
    },'flow-jump');
    jump.title=tr('curve.jump');controls.append(jump);
    const box=add('parent',tr('curve.parent'),el('select'));
    box.add(new Option(tr('curve.none'),-1));
    p.layers.forEach((l,j)=>{if(i!==j) box.add(new Option((j+1)+' · '+l.name,j));});
    box.value=parent;
    box.onchange=()=>change(i,{parent:+box.value},box.id);
    if(parent>=0) {
      const event=add('event',tr('curve.event'),el('select'));
      for(const [id,key] of Object.entries(events)) {
        if(id!=='follow'||canFollow(p,i,parent)) event.add(new Option(tr(key),id));
      }
      event.value=layer.event??'start';
      event.onchange=()=>change(i,{event:event.value},event.id);
      if(event.value==='cue') numeric('at',tr('flow.at'),+(layer.cueAt*100).toFixed(5),100,.1,
        v=>({cueAt:+(v/100).toFixed(7)}));
    }
    numeric('delay',tr(parent>=0?'curve.delay':'curve.start'),layer.delay??0,30,.005,
      v=>({delay:+v.toFixed(5)}));
    if(parent>=0) {
      const clear=button(tr('flow.detach'),()=>change(i,{parent:-1},box.id));
      clear.disabled=!!layer.locked;controls.append(clear);
    }
    const save=button(tr('reuse.save'),()=>savePart(i),'','save');
    save.id='flow-save';save.title=tr('branch.title');
    controls.append(save);
    const actions=el('div','flow-history');
    for(const key of ['undo','redo']) {
      const item=button('',()=>$(key).click(),'',key);
      item.disabled=$(key).disabled;item.id='flow-'+key;
      item.title=tr('ui.'+key);item.setAttribute('aria-label',item.title);
      actions.append(item);
    }
    controls.append(actions);
  }
  function tick(t) {
    clock=t;
    if(!active()||!model) return;
    for(let i=0;i<nodes.length;i++) {
      const {start,end}=model.nodes[i];
      nodes[i].classList.toggle('running',t>=start&&t<end);
    }
  }
  function render() {
    if(!active()) return;
    const p=current(),index=selected(),fresh=p!==previous;
    previous=p;
    reset();
    model=flowLayout(p);
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('aria-hidden','true');
    stage.style.width=2*pad+width+(model.columns-1)*dx+'px';
    stage.style.height=2*pad+height+(model.rows-1)*dy+'px';
    stage.replaceChildren(svg);
    const branch=new Set();
    for(let i=index;i>=0;i=p.layers[i].trigger) branch.add(i);
    for(const {child,parent} of model.edges) {
      const edge=wire(svg,anchor(model.nodes[parent],true),anchor(model.nodes[child],false),
        branch.has(child)?'#ffb573':parent===index?'#89d4d9':'#596579');
      if(p.layers[child].event==='follow') edge.setAttribute('stroke-dasharray','5 3');
    }
    nodes=p.layers.map((layer,i)=>{
      const info=model.nodes[i],[x,y]=point(info);
      const card=el('div','flow-node');
      card.dataset.index=i;
      Object.assign(card.style,{left:x+'px',top:y+'px',width:width+'px',height:height+'px'});
      card.style.setProperty('--ink',layer.color);
      const caption=(i+1)+' · '+layer.name;
      const title=button('',()=>pending==null?choose(i):connect(i,pending),'flow-title');
      const label=layer.trigger>=0?layer.event==='cue'?+(layer.cueAt*100).toFixed(2)+'%':tr(layer.event==='end'?'flow.end':layer.event==='follow'?'flow.follow':'event.start'):tr('event.start');
      const note=el('small');
      note.append(el('span','',label),el('time','',info.start.toFixed(3)+' s'));
      title.append(el('strong','',caption),note);
      title.setAttribute('aria-pressed',index===i);
      title.title=caption+' · '+info.start.toFixed(3)+' s → '+info.end.toFixed(3)+' s';
      if(layer.locked) title.append(el('b','',tr('flow.locked')));
      card.classList.toggle('silent',!layer.enabled);
      card.classList.toggle('selected',i===index);
      card.classList.toggle('late',info.start>=p.duration);
      if(continuous(layer)) info.end=p.duration;
      else if(layer.motion==='volume') info.end+=layer.linger??0;
      if(!layer.enabled) info.end=info.start;
      const port=button('＋',null,'flow-port');
      port.setAttribute('aria-label',tr('flow.link',{name:caption}));
      port.title=port.getAttribute('aria-label');
      bindPort(port,i,svg);
      card.append(title,port);stage.append(card);
      return card;
    });
    settings(p,index);tick(clock);
    if(fresh) reveal(index);
  }
  return {reset,render,tick};
}
