import {editLink,canFollow} from './effect-graph.mjs';
import {tr} from './i18n.mjs';
import {channels,events,curve,unitRange,continuous,follows,timeline,fadeShape} from './timing.mjs';
import {validate} from './project.mjs';

const presets={
  flat:['curve.flat',[[0,1],[1,1]]],
  in:['curve.in',[[0,0],[.35,1],[1,1]]],
  fade:['curve.fade',fadeShape],
  out:['curve.out',[[0,1],[.36,.74],[1,0]]],
  flash:['curve.flash',[[0,0],[.055,2.6],[.23,.88],[1,0]]],
  pulse:['curve.pulse',[[0,.45],[.23,1.3],[.46,.54],[.72,1.25],[1,.45]]],
  linear:['curve.linear',[[0,0],[1,1]]],
  slow:['curve.slow',[[0,0],[.5,.23],[1,1]]],
  fast:['curve.fast',[[0,0],[.5,.77],[1,1]]],
  smooth:['curve.smooth',[[0,0],[1,1]]]
};
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const round=v=>+v.toFixed(4);

export function curves(root,p,i,{sync,record,notice,seek,current,render,cue}) {
  const l=p.layers[i];
  const parent=l.trigger??-1;
  root.insertAdjacentHTML('beforeend',`
    <div class="curve-panel">
      <label class="field"><span>${tr('curve.parent')}</span><span class="box select"><select id="parent"></select></span></label>
      <label class="field" id="event-row"><span>${tr('curve.event')}</span><span class="box select"><select id="event"></select></span></label>
      <label class="field" id="cue-at-row"><span>${tr('flow.at')}</span><span class="box"><input type="number" min="0" max="100" step=".1" id="cue-at"></span></label>
      <label class="field"><span id="delay-label">${tr('param.delay')}</span><span class="box"><input type="number" min="0" max="30" step="0.005" id="delay-key"></span></label>
      <button class="cue" id="cue" title="${tr('curve.jump')}"></button>
      <div class="curve-divider"></div>
      <label class="field"><span>${tr('curve.curve')}</span><span class="box select"><select id="curve-channel"></select></span></label>
      <div class="curve-set"><label class="box select"><select id="curve-preset" aria-label="${tr('curve.template')}"><option value="">${tr('curve.select')}</option></select></label><button id="curve-clear">${tr('curve.clear')}</button></div>
      <canvas id="curve-plot" width="620" height="320" aria-label="${tr('curve.plot')}"></canvas>
      <div id="curve-nav"></div>
      <div id="key-fields">
        <label>${tr('curve.time')}<input type="number" id="key-at" min="0" max="100" step=".1"></label>
        <label>${tr('curve.value')}<input type="number" id="key-value" min="0" step=".01"></label>
        <label>${tr('curve.ease')}<select id="key-ease"><option value="linear">${tr('curve.line')}</option><option value="smooth">${tr('curve.smooth')}</option></select></label>
      </div>
      <div class="curve-set"><button id="key-add">${tr('curve.add')}</button><button id="key-drop">${tr('curve.delete')}</button></div>
      <p class="spatial-help" id="curve-help"></p>
    </div>`);
  const $=id=>root.querySelector('#'+id);
  const box=$('parent'),event=$('event'),delay=$('delay-key');
  box.add(new Option(tr('curve.none'),-1));
  p.layers.forEach((n,j)=>{if(i!==j) box.add(new Option((j+1)+' · '+n.name,j));});
  box.value=String(parent);
  for(const [id,name] of Object.entries(events)) {
    if(id!=='follow'||canFollow(p,i,parent)) event.add(new Option(tr(name),id));
  }
  event.value=l.event??'start';
  $('event-row').hidden=parent<0;
  $('delay-label').textContent=parent<0?tr('curve.start'):tr('curve.delay');
  delay.value=l.delay??0;
  const effective=()=>timeline(p.layers)[i];
  function updateLink(options) {
    try {p.layers=editLink(p,i,options).layers;}
    catch(e) {notice(e.message);render();return;}
    sync();record();render();
  }
  box.onchange=()=>updateLink({parent:+box.value});
  event.onchange=()=>updateLink({event:event.value});
  $('cue-at-row').hidden=parent<0||event.value!=='cue';
  $('cue-at').value=+((l.cueAt??.5)*100).toFixed(5);
  $('cue-at').onchange=()=>updateLink({cueAt:+(clamp(+$('cue-at').value,0,100)/100).toFixed(7)});
  delay.onchange=()=>updateLink({delay:round(clamp(+delay.value,0,30))});
  const source=effective(), start=source.delay??0;
  $('cue').textContent=start>=p.duration?tr('curve.outside',{time:start.toFixed(3)}):'▶  '+start.toFixed(3)+' s  〜  '+(start+source.life).toFixed(3)+' s';
  $('cue').onclick=()=>seek(start);
  const select=$('curve-channel'),preset=$('curve-preset'),plot=$('curve-plot');
  for(const [k,label] of Object.entries(channels)) {
    if(k==='heat'&&l.motion!=='volume'||k==='progress'&&follows(l)) continue;
    select.add(new Option(tr(label),k));
  }
  const ctx=plot.getContext('2d');
  const x=t=>44+555*t,y=v=>270-247*v/top;
  let track=[],channel,top,index=0,drag=false;
  const isTime=()=>channel==='progress';
  const endPoint=()=>isTime()&&(index===0||index===track.length-1);
  const norm=t=>(t-start)/source.life;
  const local=t=>continuous(l)&&norm(t)>1?norm(t)%1:clamp(norm(t),0,1);
  function draw(t=current()) {
    ctx.clearRect(0,0,620,320);
    ctx.fillStyle='#8c909e';ctx.font='21px Consolas';ctx.textAlign='right';
    for(let j=0;j<=4;j++) {
      ctx.fillText((top*j/4).toString(),39,y(top*j/4)+6);
      ctx.fillStyle='#292b32';ctx.fillRect(x(0),y(top*j/4),555,2);ctx.fillRect(x(j/4),23,2,247);
      ctx.fillStyle='#8c909e';
    }
    ctx.textAlign='center';
    for(let j=0;j<=4;j++) ctx.fillText((j*25)+'',x(j/4),304);
    ctx.beginPath();
    for(let j=0;j<=150;j++) {
      const v=curve(track,channel,j/150,unitRange(channel)?j/150:1);
      ctx.lineTo(x(j/150),y(v));
    }
    ctx.strokeStyle=track.length?'#ff9b60':'#636775';ctx.lineWidth=4;ctx.stroke();
    if(t>=start&&(continuous(l)||norm(t)<=1)) {
      ctx.fillStyle='#ffffff77';ctx.fillRect(x(local(t)),11,2,267);
    }
    track.forEach((k,j)=>{
      ctx.fillStyle=j===index?'#fff3da':'#ff9b60';
      ctx.beginPath();ctx.arc(x(k.at),y(k.value),j===index?10:8,0,2*Math.PI);ctx.fill();
    });
  }
  function refresh() {
    const k=track[index],locked=endPoint();
    $('key-fields').hidden=!k;
    $('key-drop').disabled=!k||locked;
    $('curve-clear').disabled=!k;
    $('key-at').disabled=$('key-value').disabled=locked;
    $('key-ease').disabled=index===track.length-1;
    $('key-at').value=k?round(k.at*100):'';
    $('key-value').value=k?.value??'';
    $('key-value').max=top;
    $('key-ease').value=k?.ease??'linear';
    const nav=$('curve-nav');
    nav.replaceChildren();
    track.forEach((point,j)=>{
      const b=document.createElement('button');
      b.textContent=j+1;b.title=(start+point.at*source.life).toFixed(3)+' s';
      b.setAttribute('aria-pressed',j===index);
      b.onclick=()=>{index=j;seek(start+point.at*source.life);refresh();};
      nav.append(b);
    });
    for(const o of select.options) o.textContent=tr(channels[o.value])+(l.keys?.some(k=>k.channel===o.value)?'  •':'');
    draw();
  }
  function choose() {
    channel=select.value;top=unitRange(channel)?1:4;
    track=(l.keys??[]).filter(k=>k.channel===channel).map(k=>({...k}));
    index=0;preset.options.length=1;
    for(const name of unitRange(channel)?['linear','slow','fast','smooth']:['flat','in','fade','out','flash','pulse'])
      preset.add(new Option(tr(presets[name][0]),name));
    $('curve-help').textContent=[tr('curve.help'),
      tr(isTime()?'curve.locked':channel==='color'?'curve.color':'curve.scale'),
      follows(l)?tr('curve.inherit'):''].filter(Boolean).join(' ');
    refresh();
  }
  if(cue&&[...select.options].some(o=>o.value===cue.channel)) select.value=cue.channel;
  select.onchange=choose;choose();
  if(cue) {index=Math.max(0,track.findIndex(k=>k.at===cue.at));refresh();}
  function commit(end=true) {
    const keys=[...(l.keys??[]).filter(k=>k.channel!==channel),...track.map(k=>({...k}))];
    const next={...l,keys},layers=p.layers.slice();
    layers[i]=next;
    try {validate({...p,layers});}
    catch(e) {notice(e.message);choose();if(end) record();return;}
    if(keys.length) l.keys=keys;else delete l.keys;
    sync();refresh();if(end) record();
  }
  function shape(name) {
    track=presets[name][1].map(([at,value])=>({channel,at,value,ease:['linear','slow','fast'].includes(name)?'linear':'smooth'}));
    index=0;
  }
  preset.onchange=()=>{if(preset.value) {shape(preset.value);preset.value='';commit();}};
  $('curve-clear').onclick=()=>{track=[];index=0;commit();};
  $('key-drop').onclick=()=>{track.splice(index,1);index=Math.max(0,index-1);commit();};
  function move(at,value) {
    const a=track[index-1],b=track[index+1];
    if(!endPoint()) {
      track[index].at=round(clamp(at,a?a.at+.0001:0,b?b.at-.0001:1));
      track[index].value=round(clamp(value,isTime()?a.value:0,isTime()?b.value:top));
    }
  }
  function add(t,v,end=true) {
    if(isTime()&&!track.length) shape('linear');
    t=round(t);
    index=track.findIndex(k=>k.at===t);
    if(index<0) {
      const point={channel,at:t,value:0,ease:'smooth'};
      track.push(point);track.sort((a,b)=>a.at-b.at);
      index=track.indexOf(point);
    }
    move(t,v);commit(end);
  }
  $('key-add').onclick=()=>{
    const t=local(current());
    add(t,curve(track,channel,t,unitRange(channel)?t:1));
  };
  for(const id of ['key-at','key-value','key-ease']) $(id).onchange=()=>{
    move(+$('key-at').value/100,+$('key-value').value);track[index].ease=$('key-ease').value;commit();
  };
  const coords=e=>{
    const r=plot.getBoundingClientRect();
    return [clamp(((e.clientX-r.left)*620/r.width-44)/555,0,1),clamp((270-(e.clientY-r.top)*320/r.height)/247,0,1)*top];
  };
  plot.onpointerdown=e=>{
    if(e.button!==0) return;
    const [t,v]=coords(e);
    index=track.findIndex(k=>Math.hypot(x(k.at)-x(t),y(k.value)-y(v))<21);
    drag=true;plot.setPointerCapture(e.pointerId);
    if(index<0) add(t,v,false);else refresh();
  };
  plot.onpointermove=e=>{if(drag&&track[index]) {move(...coords(e));commit(false);}};
  plot.onlostpointercapture=()=>{if(drag) {drag=false;record();}};
  return draw;
}
