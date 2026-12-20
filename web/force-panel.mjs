import {layerSpace} from './pose.mjs';
import {colliderPanel,drawCollider} from './collider-panel.mjs';
import {tr} from './i18n.mjs';
import {forceLimits,forceDefaults,forceProfile,forceProfiles} from './forces.mjs';
import {validate} from './project.mjs';

let guides=true;
export function forcePanel(root,p,i,{el,button,slider,sync,record,refresh,notice}) {
  const layer=p.layers[i];
  function save(physics) {
    const next={...layer};
    if(physics) next.physics=physics;
    else delete next.physics;
    const layers=p.layers.slice();layers[i]=next;
    try {validate({...p,layers});}
    catch(e) {notice(e.message);return;}
    p.layers=layers;sync();record();refresh();
  }
  function preset(id) {
    const physics=forceProfile(id,p);
    if(layer.physics?.collider) physics.collider=layer.physics.collider;
    save(physics);
  }
  const list=el('div','force-presets');
  for(const id of Object.keys(forceProfiles)) {
    list.append(button(tr(id==='bounce'?'force.floorPreset':'force.'+id),()=>preset(id)));
  }
  list.append(button(tr('force.reset'),()=>save(null)));
  root.append(list,el('p','spatial-help',tr('force.help')));
  colliderPanel(root,p,layer,{el,button,slider,save,edit,record,notice});
  if(!layer.physics) return;
  const controls=el('div','force-tools');
  const guide=button(tr('force.guides'),()=>{
    guides=!guides;guide.setAttribute('aria-pressed',guides);sync();
  },'','grid');
  guide.setAttribute('aria-pressed',guides);
  const state={...forceDefaults,...layer.physics};
  const ground=button(tr('force.ground'),()=>save({...layer.physics,ground:!state.ground}));
  ground.setAttribute('aria-pressed',state.ground);
  controls.append(guide,ground);root.append(controls);
  // Only persist fields the user edits. Keep even near-limit projects usable.
  function edit(key,value=state[key]) {
    const previous=layer.physics;
    layer.physics={...previous,[key]:value};
    try {validate(p);sync();}
    catch(e) {layer.physics=previous;notice(e.message);refresh();}
  }
  for(const [label,keys] of [
    ['flow',['windX','windY','windZ','drag','gust']],
    ['field',['pull','spin','range','x','y','z']],
    ['collision',['floorZ','sphere','bounce','friction']]
  ]) {
    root.append(el('h3','force-heading',tr('force.'+label)));
    for(const key of keys) {
      if(key==='floorZ'&&!state.ground) continue;
      root.append(slider(state,key,[tr('force.'+key),...forceLimits[key]],()=>edit(key),record));
    }
  }
}

export function drawGuides(canvas,physics,cam,w,h,layer) {
  canvas.hidden=!physics||!guides;
  if(canvas.hidden) return;
  if(canvas.width!==w||canvas.height!==h) {canvas.width=w;canvas.height=h;}
  const ctx=canvas.getContext('2d');
  ctx.clearRect(0,0,w,h);
  const f={...forceDefaults,...physics},scale=w/Math.max(1,canvas.clientWidth);
  ctx.lineWidth=scale;
  const space=layer?.pose?layerSpace(layer):null;
  function project([x,y,z]) {
    if(space) [x,y,z]=space.world([x,y,z-layer.offset]);
    const dot=axis=>x*axis[0]+y*axis[1]+(z-cam.focus)*axis[2];
    const den=cam.span-dot(cam.eye)*cam.perspective;
    return den<cam.span*.065?null:[w*.5+h*dot(cam.right)/den,h*.5-h*dot(cam.up)/den];
  }
  function path(points,color,dash=false) {
    ctx.beginPath();ctx.strokeStyle=color;ctx.setLineDash(dash?[4*scale,5*scale]:[]);
    let connected=false;
    for(const xyz of points) {
      const point=project(xyz);
      if(!point) {connected=false;continue;}
      if(connected) ctx.lineTo(...point);else ctx.moveTo(...point);
      connected=true;
    }
    ctx.stroke();
  }
  if(f.collider) drawCollider(ctx,f.collider,project);
  const center=[f.x,f.y,f.z];
  for(const [radius,color,dashed] of [[f.sphere,'#ffaf72cc',false],[f.pull||f.spin?f.range:0,'#85ceff88',true]]) {
    if(!radius) continue;
    for(let axis=0;axis<3;axis++) {
      const points=[];
      for(let i=0;i<=96;i++) {
        const pos=[...center],a=Math.PI*i/48;
        pos[axis]+=radius*Math.cos(a);pos[(axis+1)%3]+=radius*Math.sin(a);
        points.push(pos);
      }
      path(points,color,dashed);
    }
  }
  if(f.ground) {
    const d=cam.span*.3;
    for(let j=-2;j<=2;j++) {
      const p=d*j/2;
      path([[-d,p,f.floorZ],[d,p,f.floorZ]],'#ffb07966',true);
      path([[p,-d,f.floorZ],[p,d,f.floorZ]],'#ffb07966',true);
    }
  }
  if(f.windX||f.windY||f.windZ) {
    const tip=[f.x+f.windX*.35,f.y+f.windY*.35,f.z+f.windZ*.35];
    path([center,tip],'#82edcf');
    const a=project(center),b=project(tip);
    if(a&&b) {
      const angle=Math.atan2(b[1]-a[1],b[0]-a[0]);
      ctx.beginPath();
      for(const k of [-.48,.48]) {
        ctx.moveTo(...b);ctx.lineTo(b[0]-10*scale*Math.cos(angle+k),b[1]-10*scale*Math.sin(angle+k));
      }
      ctx.stroke();
    }
  }
}
