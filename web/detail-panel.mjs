import {levels,cacheSettings} from './detail.mjs';
import {tr,language} from './i18n.mjs';
const $=id=>document.getElementById(id);
const fmt=n=>n.toLocaleString(language(),{maximumFractionDigits:2});

export function detailControls(measure) {
  return `<div id="detail">
    <div id="detail-wipe">
      <label><input id="detail-split" type="checkbox"> ${tr('detail.split')}</label>
      <input id="detail-edge" type="range" min="0" value="50" max="100" aria-label="${tr('detail.edge')}" disabled>
    </div>
    <p id="detail-stats"></p>
    ${measure?`<button id="detail-measure">${tr('detail.measure')}</button>
      <p class="hint" id="detail-report" role="status"></p>`:''}
  </div>`;
}

export function bindDetailPanel({el,original,measure,active,refresh}) {
  const split=$('detail-split'),edge=$('detail-edge');
  split.onchange=()=>{edge.disabled=!split.checked;refresh();};
  edge.oninput=refresh;
  const api={ids:Object.keys(levels),annotate,describe,wipe};
  let rows;
  if(measure) {
    const run=$('detail-measure'),report=$('detail-report');
    const abort=new AbortController();
    $('dialog').addEventListener('close',()=>abort.abort(),{once:true});
    run.onclick=async()=>{
      run.disabled=true;report.textContent=tr('detail.running');
      try {
        const result=await measure(original,abort.signal);
        if(!active()) return;
        rows=result.rows;run.hidden=true;
        report.textContent=tr('detail.sampled');
        api.onmeasure?.();
      } catch(error) {
        if(active()) {report.textContent=error.message;run.disabled=false;}
      }
    };
  }
  function annotate(card,{stats,over,slot}) {
    const info=card.querySelector('small')??el('small');
    info.textContent=tr('detail.particles',{n:fmt(stats.particles)});
    card.append(info);
    card.classList.toggle('over',!!over.length);
    const row=rows?.[slot];
    if(row) {
      const data=card.querySelector('b')??el('b');
      data.textContent=fmt(row.screens)+'× · Δ '+(row.changedFraction==null?'—':fmt(row.changedFraction*100)+'%');
      card.append(data);
    }
  }
  function describe(entry,status,held) {
    split.disabled=held||!entry?.slot;
    edge.disabled=split.disabled||!split.checked;
    $('detail-wipe').classList.toggle('unavailable',split.disabled);
    if(!entry) return;
    const {stats,over,changed}=entry;
    const gas=stats.grid?' · '+tr('detail.volume',{grid:stats.grid,mb:fmt(stats.cacheBytes/1048576)}):'';
    $('detail-stats').textContent=tr('detail.stats',{n:fmt(stats.particles),q:fmt(stats.quads)})+gas;
    const target=k=>{
      const goal=levels[entry.id];
      if(k!=='gas') return fmt(goal[k]);
      const {n,fps}=cacheSettings({look:{quality:goal.gas}});
      return n+'³ · '+fps+' fps';
    };
    status.classList.toggle('over',!!over.length);
    status.textContent=over.length?tr('detail.fixed',{fields:over.map(k=>tr('detail.cost.'+k)+' ('+target(k)+')').join(', ')}):
      tr(changed?'detail.preserve':'detail.match');
  }
  function wipe(ctx,original) {
    if(!split.checked) return;
    const {width,height}=ctx.canvas,x=Math.round(width*edge.valueAsNumber/100);
    ctx.save();
    try {
      ctx.beginPath();ctx.rect(0,0,x,height);ctx.clip();original();
    } finally {ctx.restore();}
    ctx.fillStyle='#ffd5aa';ctx.fillRect(x-1,0,2,height);
  }
  return api;
}
