import {tr} from './i18n.mjs';
import {modelBytes,importModel} from './model-import.mjs';
import {colliderLimits,colliderDefaults,collisionShape} from './colliders.mjs';

export function colliderPanel(root,p,layer,{el,button,slider,save,edit,record,notice}) {
  const current=layer.physics?.collider;
  const list=el('div','force-presets'),file=el('input');
  file.type='file';file.accept='.obj,.glb';file.hidden=true;file.id='collision-model';
  const size=Math.min(1000,Math.max(10,Math.round(p.span*.36)));
  const add=collider=>save({...layer.physics,collider});
  list.append(button(tr('collider.wall'),()=>add({kind:'wall',x:Math.round(size*.32),z:p.focus,size})),
    button(tr('collider.ramp'),()=>add({kind:'wall',pitch:-65,z:p.focus,size})));
  const pick=button(tr('collider.import'),()=>file.click());
  list.append(pick,file);
  file.onchange=async()=>{
    const source=file.files[0];
    if(!source) return;
    file.value='';pick.disabled=true;
    try {
      const format=source.name.split('.').pop().toLowerCase();
      if(source.size>modelBytes) throw Error(tr('model.limit'));
      const bytes=await source.arrayBuffer();
      if(!list.isConnected) return;
      const mesh=importModel(bytes,format);
      add({kind:'mesh',mesh,size,z:p.focus});
    } catch(e) {if(list.isConnected) notice(e.message);}
    finally {pick.disabled=false;}
  };
  if(current) list.append(button(tr('collider.remove'),()=>{
    const {collider,...rest}=layer.physics;
    save(Object.keys(rest).length?rest:null);
  }));
  root.append(el('h3','force-heading',tr('collider.title')),list);
  if(!current) {
    root.append(el('p','spatial-help',tr('collider.hint')));
    return;
  }
  const {faces}=collisionShape(current);
  root.append(el('p','spatial-help',tr('collider.active',{n:faces})));
  const state={...colliderDefaults,...current};
  for(const [key,limits] of Object.entries(colliderLimits)) {
    const label=tr('collider.'+key);
    root.append(slider(state,key,[label,...limits],()=>edit('collider',{...layer.physics.collider,[key]:state[key]}),record));
  }
}

// Reuse transformed vertices until a new immutable collider is assigned.
const views=new WeakMap();
export function drawCollider(ctx,c,project) {
  if(!views.has(c)) views.set(c,collisionShape(c));
  const {position,points,ids}=views.get(c),screen=[];
  for(let i=0;i<points;i++) screen.push(project(position.subarray(i*3,i*3+3)));
  ctx.beginPath();
  ctx.strokeStyle='#ffbf79b0';ctx.setLineDash([]);
  for(let i=0;i<ids.length;i+=3) {
    const a=screen[ids[i]],b=screen[ids[i+1]],d=screen[ids[i+2]];
    if(!a||!b||!d) continue;
    ctx.moveTo(...a);ctx.lineTo(...b);ctx.lineTo(...d);ctx.closePath();
  }
  ctx.stroke();
}
