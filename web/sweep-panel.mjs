import {tr} from './i18n.mjs';

const percent=value=>value==null?'—':(value*100).toFixed(1)+'%';
const el=(tag,text)=>{
  const node=document.createElement(tag);
  if(text!=null) node.textContent=text;
  return node;
};
const seconds=t=>String(+t.toFixed(4))+' s';

// One atlas for all 36 previews. The UI changes rows or filters warnings
// without rendering the effect again or requesting any remote service.
export function showSweep(root,{report,image},jump,original) {
  const {layout,frames,rows,lowest}=report;
  const {tileWidth:w,tileHeight:h,gutter,columns}=layout;
  const times=el('div'),grid=el('div'),results=el('div'),controls=el('div');
  times.className='sweep-times';times.setAttribute('role','group');
  times.setAttribute('aria-label',tr('sweep.times'));
  grid.className='sweep-grid';controls.className='sweep-options';
  results.className='sweep-results';results.setAttribute('role','status');
  const label=el('label'),directional=el('input');
  directional.type='checkbox';label.append(directional,tr('sweep.intent'));
  controls.append(el('strong',lowest?tr('sweep.lowest',{time:seconds(lowest.time),
    angle:tr('ui.'+lowest.direction),percent:percent(lowest.retention)}):tr('quality.empty')),label);
  let current=rows.findIndex(row=>row.visible&&row.flags.length);
  if(current<0) current=Math.max(0,rows.findIndex(row=>row.time===lowest?.time));
  const buttons=rows.map((row,i)=>{
    const b=el('button');
    b.append(el('span',seconds(row.time)),el('small'));
    b.onclick=()=>{current=i;render();};
    times.append(b);return b;
  });
  const include=code=>!directional.checked||!['flat','billboard'].includes(code);
  grid.style.setProperty('--sheet','url(data:image/png;base64,'+image+')');
  function render() {
    const row=rows[current];
    buttons.forEach((button,i)=>{
      const flagged=rows[i].flags.some(w=>include(w.code));
      button.setAttribute('aria-pressed',String(i===current));
      button.lastChild.textContent=(flagged?'! ':'')+percent(rows[i].retention);
      button.classList.toggle('flagged',flagged);
    });
    const jumpTitle=tr(original?'review.jump':'review.choose');
    grid.replaceChildren();
    for(let i=0;i<columns;i++) {
      const f=frames[current*columns+i],tile=el('button'),photo=el('span'),info=el('span');
      tile.dataset.direction=f.direction;
      const flags=f.flags.filter(include);
      tile.classList.toggle('flagged',!!flags.length);
      photo.className='sweep-frame';
      // Percent offsets are relative to the *unused* background width.
      photo.style.backgroundSize=(layout.width/w*100)+'% '+(layout.height/h*100)+'%';
      photo.style.backgroundPosition=(i*(w+gutter)/(layout.width-w)*100)+'% '+
        (current*(h+gutter)/(layout.height-h)*100)+'%';
      info.append(el('span',tr('ui.'+f.direction)),el('b',(flags.length?'! ':'')+percent(f.relative)));
      tile.append(photo,info);tile.title=jumpTitle;
      tile.setAttribute('aria-label',[seconds(row.time),info.firstChild.textContent,percent(f.relative),jumpTitle].join(' · '));
      tile.onclick=()=>jump(f);
      grid.append(tile);
    }
    const notes=row.flags.filter(w=>include(w.code)).map(w=>{
      const axes=w.code!=='flat'&&w.directions?.map(d=>tr('ui.'+d)).join(', ');
      return (axes?axes+' · ':'')+w.message;
    });
    results.textContent=seconds(row.time)+'　'+(notes.join('　')||tr('sweep.clear'));
  }
  directional.onchange=render;
  const hint=el('p',tr('sweep.hint')+' '+tr(original?'review.jump':'review.choose'));
  hint.className='hint';
  const reach=el('div');
  reach.className='sweep-reach';
  const {sampled,eligible,missed}=report.coverage;
  reach.append(el('span',tr('sweep.reach',{sampled,eligible})));
  if(missed.length) reach.append(el('span',tr('sweep.missing')));
  for(const {name,time} of missed) {
    const item=el('button',name+' · '+seconds(time));
    item.type='button';
    item.onclick=()=>jump({yaw:26,pitch:15,zoom:1,time});
    reach.append(item);
  }
  root.replaceChildren(controls,times,grid,results,reach,hint);
  render();
}
