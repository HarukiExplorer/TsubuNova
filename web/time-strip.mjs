import {eventPanel} from './event-panel.mjs';
import {tr} from './i18n.mjs';
import {bindWaveform} from './waveform.mjs';
import {changeMarker,markerLimit,previewRange,setBoundary,zoomOrigin} from './timeline-range.mjs';

const stamp=t=>t.toFixed(3)+' s';
export function bindTimeStrip({modal,button,updatePlay,$,panel,clock,current,el,source,seek,commit,notice}) {
  const port=$('track-scroll'),zoom=$('track-zoom'),strip=$('time-strip');
  const name=$('marker-name'),pick=$('marker-pick'),drop=$('marker-drop');
  const waves=bindWaveform({panel,source,notice,button:$('wave-show'),canvas:$('strip-wave')});
  let ratio=1,selected=-1;
  function fit() {
    if(panel.hidden||port.clientWidth===0) return;
    const width=port.clientWidth;
    const pad=parseFloat(getComputedStyle($('track-scale')).paddingLeft);
    const title=Math.min(width*.33,190),available=Math.max(32,width-title-2*pad-8);
    const factor=Number(zoom.value);
    const offset=zoomOrigin(available,port.scrollLeft,available*ratio,available*factor,clock.time/current().duration);
    port.style.setProperty('--head',title+'px');
    port.style.setProperty('--lane',available*factor+'px');
    port.scrollLeft=offset;ratio=factor;
    const labels=$('strip-labels'),duration=current().duration;
    const count=Math.max(1,Math.floor(available*ratio/48));
    const step=[.005,.01,.025,.05,.1,.2,.25,.5,1,2,3,5,10,15,30].find(n=>duration/n<=count)??30;
    labels.replaceChildren();
    for(let i=0;i*step<duration;i++) {
      const node=el('span','',String(+(i*step).toFixed(3))+'s');
      node.style.left=i*step/duration*100+'%';labels.append(node);
    }
  }
  const size=new ResizeObserver(fit);
  size.observe(port);zoom.onchange=fit;
  function updateRange() {
    const p=current(),r=previewRange(clock,p);
    if(!r) delete clock.range;
    $('range-in').textContent='IN'+(r?' '+r.start.toFixed(3):'');
    $('range-out').textContent='OUT'+(r?' '+r.end.toFixed(3):'');
    $('range-reset').disabled=!r;
    $('tracks').classList.toggle('has-range',!!r);
    $('track-selection').hidden=!r;
    if(r) {
      const left=100*r.start/p.duration+'%',right=100-100*r.end/p.duration+'%';
      for(const root of [port,$('track-selection')]) {
        root.style.setProperty('--in',left);root.style.setProperty('--out',right);
      }
    }
    port.classList.toggle('looping',!!r);
  }
  function edge(side) {
    const next=setBoundary(clock.range,side,clock.time,current().duration);
    if(!next) return notice(tr('rail.badRange'));
    clock.range=next;updateRange();
  }
  $('range-in').onclick=()=>edge('start');
  $('range-out').onclick=()=>edge('end');
  $('range-reset').onclick=()=>{delete clock.range;updateRange();};
  function jump(index) {
    const p=current(),point=p.markers?.[index];
    selected=point?index:-1;pick.value=String(selected);drop.disabled=!point;
    if(!point||point.time>p.duration) return;
    seek(point.time);
    const width=strip.clientWidth;
    port.scrollLeft=width*(point.time/p.duration-.5/ratio);
  }
  function markers() {
    const p=current(),points=p.markers??[],rack=$('strip-markers');
    rack.replaceChildren();pick.replaceChildren(new Option(tr('rail.jump'),'-1'));
    points.forEach(({name,time},i)=>{
      const label=stamp(time)+' · '+name+(points[i].cue?' → '+points[i].cue.id:'');
      const outside=time>p.duration;
      pick.add(new Option((outside?tr('rail.hidden')+' · ':'')+label,String(i)));
      if(outside) return;
      const marker=el('button','strip-mark');
      marker.classList.toggle('game-cue',!!points[i].cue);
      marker.title=label;marker.setAttribute('aria-label',label);
      marker.style.left=100*time/p.duration+'%';
      marker.onclick=e=>{e.stopPropagation();jump(i);};
      rack.append(marker);
    });
    if(!points[selected]) selected=-1;
    pick.value=String(selected);drop.disabled=selected<0;
  }
  function add() {
    const p=current();
    const entry={time:+clock.time.toFixed(5),name:name.value.trim()||'#'+((p.markers?.length??0)+1)};
    const next=changeMarker(p,-1,entry);
    if(!next) return notice(tr('rail.full',{n:markerLimit}));
    try {
      commit(next);name.value='';selected=next.markers.indexOf(entry);markers();
    } catch(e) {notice(e.message);}
  }
  name.onkeydown=e=>{if(!e.isComposing&&e.key==='Enter') add();};
  pick.onchange=()=>jump(+pick.value);
  $('marker-add').onclick=add;
  $('marker-events').onclick=()=>{
    const project=current();
    seek(clock.time);
    eventPanel({project,index:selected,now:clock.time,modal,el,button,
      accept(next,i,play) {
        if(current()!==project) throw Error(tr('cue.changed'));
        commit(next);
        selected=i;markers();
        if(play) {
          const {time,cue}=next.markers[i];
          clock.range={start:time,end:cue.end,once:!cue.loop,cueId:cue.id};
          seek(time);clock.playing=true;updatePlay();
        }
        updateRange();
      }
    });
  };
  drop.onclick=()=>{
    const next=changeMarker(current(),selected);
    if(next) {
      try {commit(next);selected=-1;markers();}
      catch(e) {notice(e.message);}
    }
  };
  strip.onclick=e=>seek((e.clientX-strip.getBoundingClientRect().left)/strip.clientWidth*current().duration);
  return {
    render() {
      updateRange();
      if(panel.hidden) {waves.stop();return;}
      markers();fit();waves.refresh();
    },
    tick(time) {port.style.setProperty('--time',time/current().duration*100+'%');},
    reset() {
      waves.stop();name.value='';zoom.value='1';ratio=1;selected=-1;
      port.scrollLeft=0;delete clock.range;updateRange();
    }
  };
}
