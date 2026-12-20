import {tr} from './i18n.mjs';
import {kernel,camera,createRenderer} from './renderer.mjs';
import {shotLimits,shotDefaults,buildShot,targetAt,elements} from './action.mjs';
import {positionAt,previewStep,travelKeys,handleKeys,beamRoute} from './timing.mjs';
import {validate} from './project.mjs';

const $=id=>document.getElementById(id);
function guides(ctx,cam,shot,path,time,pan,panY) {
  const {width:w,height:h}=ctx.canvas;
  const map=([x,y,z])=>{
    x+=pan;y+=panY;
    const dot=axis=>x*axis[0]+y*axis[1]+z*axis[2];
    const factor=h/(cam.span-dot(cam.eye)*cam.perspective);
    return [w*.5+factor*dot(cam.right),h*.5-factor*dot(cam.up)];
  };
  const draw=(fn,color,width,dash)=>{
    ctx.beginPath();ctx.strokeStyle=color;ctx.lineWidth=width;ctx.setLineDash(dash);
    for(let i=0;i<=80;i++) ctx.lineTo(...map(fn(i/80)));
    ctx.stroke();
  };
  draw(t=>positionAt(path,(path.delay??0)+t*shot.flight),'#9db9da85',1.6,[5,7]);
  // Fade the guide as the impact takes over the view.
  ctx.globalAlpha=shot.hit&&time>shot.end?.24:1;
  const target=targetAt(shot,time);
  if(shot.drift) {
    draw(t=>targetAt(shot,shot.launch+t*shot.flight),'#69e6f2bd',1.35,[6,5]);
    const [x,y]=map(shot.target);
    const [a,b]=map(targetAt(shot,0));
    ctx.setLineDash([]);ctx.strokeStyle='#66dbe0';
    ctx.beginPath();ctx.arc(a,b,3.5,0,Math.PI*2);ctx.stroke();
    if(Math.hypot(x-a,y-b)>12) {
      const angle=Math.atan2(y-b,x-a);
      ctx.beginPath();
      for(const d of [-.48,.48]) {
        ctx.moveTo(x,y);ctx.lineTo(x-10*Math.cos(angle+d),y-10*Math.sin(angle+d));
      }
      ctx.lineWidth=2.2;ctx.stroke();
    }
  }
  const active=shot.hit&&time>=shot.end&&time<=shot.end+.32;
  const color=active?'#ffeab8':shot.hit?'#78d9c5ab':'#ff9c80cd';
  for(let axis=0;axis<3;axis++) draw(t=>{
    const c=target.slice();
    c[(axis+1)%3]+=Math.sin(t*2*Math.PI)*shot.radius;
    c[(axis+2)%3]+=Math.cos(t*2*Math.PI)*shot.radius;
    return c;
  },color,active?2:1.15,[]);
  const [x,y]=map(target);
  ctx.strokeStyle=color;ctx.lineWidth=1.8;ctx.beginPath();
  ctx.moveTo(x-5,y);ctx.lineTo(x+5,y);ctx.moveTo(x,y-5);ctx.lineTo(x,y+5);ctx.stroke();ctx.globalAlpha=1;
}

export function editTravel(root,layer,p,{button,slider,el,sync,record,refresh,notice}) {
  const beam=layer.motion==='beam';
  if(beam&&!layer.travel) {
    const aim=button(tr('beam.aim'),()=>{
      layer.travel=beamRoute(layer);
      try {validate(p);sync();record();refresh();}
      catch(e) {delete layer.travel;notice(e.message);}
    },'code-edit','beam');
    aim.id='beam-aim';
    root.append(aim);
    return;
  }
  const block=el('details','path-block');
  if(beam) {block.id='beam-endpoints';block.open=true;}
  const working=layer.travel??Object.fromEntries(travelKeys.map(k=>[k,0]));
  block.append(el('summary','',tr(beam?'beam.endpoints':'travel.title')));
  const state={...working};
  function edit() {
    const old=layer.travel;
    layer.travel={...state};
    try {validate(p);sync();}
    catch(e) {
      if(old) layer.travel=old;
      else delete layer.travel;
      notice(e.message);refresh();
    }
  }
  for(const key of travelKeys) {
    const label=key==='lift'?tr('action.arc'):tr(key.startsWith('to')?'travel.to':'travel.from')+' '+key.at(-1).toUpperCase();
    block.append(slider(state,key,[label,-1000,1000,.1,'cm'],edit,record));
  }
  const cubic=el('details','path-block');
  cubic.id='path-handles';
  cubic.append(el('summary','',tr('path.cubic')),el('p','spatial-help',tr('path.offsets')));
  for(const key of handleKeys) {
    const label=tr(key.startsWith('out')?'path.start':'path.end')+' '+key.at(-1);
    const row=slider(state,key,[label,-1000,1000,.1,'cm'],edit,record);
    row.dataset.handle=key;
    cubic.append(row);
  }
  const reset=button(tr('path.clear'),()=>{
    if(!layer.travel) return;
    for(const key of handleKeys) delete state[key];
    edit();record();refresh();
  },'code-edit','undo');
  reset.id='path-clear';cubic.append(reset);block.append(cubic);
  block.append(button(tr(beam?'beam.center':'travel.remove'),()=>{
    delete layer.travel;sync();record();refresh();
  },'code-edit','undo'));
  root.append(block);
}

export function bindCast({bytes,modal,button,el,slider,current,apply,audition,bindSound}) {
  let surface,core,render,settings={...shotDefaults,element:'flame'};
  $('cast').onclick=async()=>{
    const base=current();
    const options={...settings};
    modal(tr('action.title'),`
      <div id="cast-panel">
        <section class="cast-left">
          <canvas id="cast-view" width="896" height="504" tabindex="0" aria-label="${tr('parts.preview')}"></canvas>
          <div id="cast-marks"></div>
          <div class="cast-transport">
            <button id="cast-fire" class="quiet">${tr('action.start')}</button>
            <button id="cast-play" class="quiet"></button>
            <input type="range" id="cast-time" min="0" max="1" step=".001" aria-label="${tr('ui.scrub')}">
            <output id="cast-seconds"></output>
            <button id="cast-sound" class="plain se-button"></button>
          </div>
          <label><input id="cast-guide" type="checkbox" checked> ${tr('action.guide')}</label>
        </section>
        <section class="cast-right">
          <div id="cast-options"></div>
          <div id="cast-params"></div>
          <label><input id="cast-lead" type="checkbox"> ${tr('action.lead')}</label>
          <label><input id="cast-attach" type="checkbox"> ${tr('action.attach')}</label>
          <div id="cast-note" role="status"></div>
          <div id="cast-actions"></div>
        </section>
      </div>`);
    const dialog=$('dialog'),view=$('cast-view'),ctx=view.getContext('2d',{alpha:false});
    const marks=$('cast-marks'),scrub=$('cast-time'),play=$('cast-play'),note=$('cast-note');
    const guide=$('cast-guide'),attach=$('cast-attach'),lead=$('cast-lead');
    lead.checked=options.lead;
    const alive=()=>view.isConnected&&dialog.open;
    let scene,shot,revision=0,yaw=-.13,pitch=.25,drag,customView=false;
    let time=0,last,playing=!matchMedia('(prefers-reduced-motion: reduce)').matches,dirty=true;
    const submit=button(tr('action.apply'),()=>{
      if(!scene||current()!==base) return;
      try {apply(scene);settings={...options};dialog.close();}
      catch(e){note.textContent=e.message;}
    },'primary','check');
    submit.id='cast-apply';submit.disabled=true;
    const cancel=button(tr('main.cancel'),()=>dialog.close());
    cancel.id='cast-cancel';
    $('cast-actions').append(cancel,submit);
    dialog.addEventListener('close',()=>audition.stop(),{once:true});
    try {
      surface??=el('canvas');core??=await kernel(bytes);
      if(!alive()) return;
      render??=createRenderer(surface,core);
    } catch(e) {note.textContent=e.message;return;}

    function clock() {
      play.textContent=tr(playing?'main.pause':'main.play');
      scrub.value=time;
      $('cast-seconds').textContent=time.toFixed(2)+'s';
      for(const [i,b] of Array.from(marks.children).entries())
        b.setAttribute('aria-pressed',i===(time<shot.launch?0:time<shot.end?1:2));
    }
    function seek(t,resume=false) {
      if(!scene) return;
      playing=resume;time=Math.min(t,scene.duration);dirty=true;last=undefined;
      audition.stop();clock();
    }
    function fail(e) {
      scene=null;submit.disabled=true;note.textContent=e.message;
      marks.replaceChildren();ctx.clearRect(0,0,view.width,view.height);
      audition.stop();
    }
    function refresh() {
      for(const b of $('cast-options').children) b.setAttribute('aria-pressed',b.value===options.element);
      try {
        const result=buildShot(options,attach.checked?base:null);
        const {project}=result;
        render.prepare(project);core.set(project);revision++;
        scene=project;shot=result.shot;dirty=true;
        // Expose sideways motion in the default view, keeping hand-set angles.
        if(!customView) {yaw=shot.drift?-.32:-.13;pitch=shot.drift?.67:.25;}
        note.textContent=tr(options.drift||options.lead?'action.moving':'action.help');submit.disabled=false;
        scrub.max=scene.duration;
        marks.replaceChildren();
        for(const [name,t,length] of [['charge',0,shot.launch],['flight',shot.launch,shot.flight],
          [shot.hit?'hit':'miss',shot.end,scene.duration-shot.end]]) {
          const phase=tr('action.'+name);
          const mark=button(phase,()=>seek(t));
          mark.className='cast-mark '+name;
          mark.title=tr('action.jump',{phase});
          mark.append(el('small','',t.toFixed(3)+'s'));
          mark.style.flexGrow=length;marks.append(mark);
        }
        seek(playing?0:shot.launch+.62*shot.flight,playing);
      } catch(e) {fail(e);}
    }
    for(const element of Object.keys(elements)) {
      const option=button(tr('action.'+element),()=>{options.element=element;refresh();});
      option.value=element;$('cast-options').append(option);
    }
    for(const [k,range] of Object.entries(shotLimits)) {
      const suffix=k==='speed'||k==='drift'?'cm/s':k==='charge'?'s':'cm';
      const row=slider(options,k,[tr('action.'+k),...range,suffix],refresh);
      row.id='cast-'+k;$('cast-params').append(row);
    }
    $('cast-fire').onclick=()=>seek(0,true);
    play.onclick=()=>seek(scene&&time>=scene.duration?0:time,!playing);
    bindSound($('cast-sound'),()=>seek(0,true));
    scrub.oninput=()=>seek(+scrub.value);
    lead.onchange=()=>{options.lead=lead.checked;refresh();};
    attach.onchange=refresh;guide.onchange=()=>{dirty=true;};
    view.onpointerdown=e=>{drag=[yaw,pitch,e.clientX,e.clientY];view.setPointerCapture(e.pointerId);};
    view.onlostpointercapture=()=>{drag=null;};
    function rotate(x,y) {customView=true;yaw=x;pitch=Math.max(-1.57,Math.min(1.57,y));dirty=true;}
    view.onpointermove=e=>{
      if(drag) rotate(drag[0]+.01*(drag[2]-e.clientX),drag[1]+.01*(e.clientY-drag[3]));
    };
    view.onkeydown=e=>{
      const d={ArrowLeft:[-.2,0],ArrowRight:[.2,0],ArrowUp:[0,-.2],ArrowDown:[0,.2]}[e.key];
      if(d) {e.preventDefault();rotate(yaw+d[0],pitch+d[1]);}
    };
    function frame(now) {
      if(!alive()) return;
      try {
        if(scene&&playing&&!document.hidden) {
          time=(time+previewStep(now,last))%scene.duration;
          dirty=true;clock();
        }
        last=now;
        if(scene&&dirty) {
          // Centre the full throw between the caster and the widest burst.
          // Attached projects retain their own framing, including baked volumes.
          const pan=attach.checked?0:Math.max(0,(shot.length-86)*.5);
          const panY=attach.checked?0:(shot.side??0)*.5;
          const cross=Math.max(Math.abs(panY),Math.abs(targetAt(shot,0)[1]+panY),Math.abs(shot.target[1]+panY));
          const framing=shot.drift||shot.side?Math.max(320,cross*2+shot.radius*2+54):0;
          const span=Math.max(305,framing,(Math.hypot(shot.length,shot.side??0)+246)*.61,
            2*(pan+145)*Math.abs(Math.sin(yaw)*Math.sin(pitch)));
          const zoom=attach.checked?1:scene.span/span;
          const cam=camera({yaw,pitch,zoom,ortho:!attach.checked},scene,view.width,view.height);
          const frame=core.frame(scene.seed,time,cam);
          if(pan||panY) for(let i=0;i<frame.length;i+=10) {frame[i]+=pan;frame[i+1]+=panY;}
          render(frame,cam,view.width,view.height,false);
          ctx.drawImage(surface,0,0);
          if(guide.checked) guides(ctx,cam,shot,scene.layers[2],time,pan,panY);
          dirty=false;
        }
        if(scene&&audition.enabled) audition.sync(scene,revision,time,1,playing&&!document.hidden,yaw);
      } catch(e) {fail(e);}
      requestAnimationFrame(frame);
    }
    refresh();requestAnimationFrame(frame);
  };
}
