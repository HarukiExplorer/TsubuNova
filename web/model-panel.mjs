import {tr} from './i18n.mjs';
import {makeLayer} from './presets.mjs';
import {validate} from './project.mjs';
import {readMesh} from './geometry.mjs';
import {camera,createRenderer,kernel} from './renderer.mjs';
import {modelBytes,importModel} from './model-import.mjs';
import {previewStep} from './timing.mjs';

// Presets use the same editable expressions that ship to each engine.
export const finishes={
  prism:{color:'#55cfff',endColor:'#cd82ff',glow:1.12,shader:`float vein = abs(fbm(2.4*x+z,2.8*y-1.3*z)-.48+.07*sin(4*t+6*x));
float flare = glow*(1.1*exp(-146*vein)+.42*exp(-23*vein));
float facet = .14+.84*light+.12*cos(8*y+3*x);
float glint = pow(saturate(1.64*light),6);
float refraction = .5+.5*sin(9*z+4*y+5*t);
return vec4(.15*facet+red*flare+glint+.28*refraction, .78*facet+green*flare+.68*glint, 1.23*facet+blue*flare+glint+.15*refraction,1);`},
  alloy:{color:'#ffe6a4',endColor:'#a5d2ff',glow:.82,shader:`float slope = light+.16*sin(z*3+y*.85+.7*t);
float edge = abs(.44-slope);
float specular = 1.5*exp(-212*edge*edge)+.84*exp(-1540*abs(slope-.75));
float grain = noise(x*32+y,z*114);
float trim = glow*exp(-72*abs(z-.21*sin(2*a)-.14));
float metal = (.18+1.28*light*light)*(.78+.22*grain)+specular;
return vec4(red*metal+trim,green*metal+.75*trim,blue*metal+.43*trim,1);`},
  lava:{color:'#ffac54',endColor:'#c94e19',glow:.65,shader:''}
};

const $=id=>document.getElementById(id);
export function bindModels({bytes,modal,el,button,current,snapshot,apply,notice}) {
  let core,draw,surface;
  return async(file,index)=>{
    if(!file||$('dialog').open) return;
    const original=snapshot(),p=current();
    const layer=index===undefined?makeLayer(tr('model.layer'),'rock','#ffac54','#c94e19',{
      count:1,life:Math.min(p.duration,20),size:Math.min(100,p.span*.23),offset:p.focus,
      radius:0,height:0,turns:.5,glow:.65
    }):p.layers[index];
    if(layer?.motion!=='rock'||layer.locked) return;
    const format=file.name.split('.').at(-1).toLowerCase();
    const stale=()=>snapshot()!==original||current()!==p;
    try {
      if(file.size>modelBytes) throw Error(tr('model.limit'));
      const buffer=await file.arrayBuffer();
      const model=importModel(buffer,format);
      const {points,faces}=readMesh(model);
      surface??=el('canvas');
      core??=await kernel(bytes);
      if(stale()||$('dialog').open) return;
      draw??=createRenderer(surface,core);
      modal(tr(index===undefined?'model.add':'model.replace'),`
        <div id="model-panel">
          <canvas id="model-view" width="656" height="368" tabindex="0" aria-label="${tr('parts.preview')}"></canvas>
          <div class="model-row">
            <strong>${tr('model.stats',{points,faces})}</strong>
            <label><input id="model-y" type="checkbox"> ${tr('model.yUp')}</label>
          </div>
          <div id="model-styles"></div>
          <p class="spatial-help">${tr('model.info')}</p>
          <div id="model-note" role="alert"></div>
          <div id="model-actions"></div>
        </div>`);
      const dialog=$('dialog'),view=$('model-view'),axis=$('model-y'),actions=$('model-actions'),note=$('model-note');
      const ctx=view.getContext('2d',{alpha:false});
      let yaw=.38,pitch=.25,last,drag,dirty=true,scene,next;
      let rotate=!matchMedia('(prefers-reduced-motion: reduce)').matches;
      const spin=button(tr('model.spin'),()=>setSpin(!rotate),'quiet');
      function setSpin(value) {rotate=value;spin.setAttribute('aria-pressed',value);}
      setSpin(rotate);
      const submit=button(tr('parts.apply'),()=>{
        if(stale()||!next) return;
        try {apply(next,index??p.layers.length);dialog.close();}
        catch(e) {note.textContent=e.message;}
      },'primary');
      submit.id='model-apply';
      actions.append(spin,button(tr('main.cancel'),()=>dialog.close()),submit);
      axis.checked=format==='glb';
      let style=index===undefined?'prism':'keep',shape=model;
      function preview() {
        const item={...layer,...finishes[style],mesh:shape};
        const candidate=structuredClone(p);
        candidate.layers[index??p.layers.length]=item;
        next=null;submit.disabled=true;
        try {
          validate(candidate);
          scene={...p,span:170,focus:0,seed:(p.seed+(index??p.layers.length)*1000003)>>>0,
            layers:[{...item,enabled:true,delay:0,life:4,radius:0,height:0,offset:0,gravity:0,
              size:65,turns:0,trigger:-1,keys:[]}]};
          core.set(scene);draw.prepare(scene);
          dirty=true;next=candidate;submit.disabled=false;note.textContent='';
        } catch(e) {note.textContent=e.message;}
      }
      function selectStyle(key) {
        style=key;
        for(const b of $('model-styles').children) b.setAttribute('aria-pressed',b.value===key);
        preview();
      }
      const choices=Object.keys(finishes);
      if(index!==undefined) choices.unshift('keep');
      for(const key of choices) {
        const option=button(tr('model.'+key),()=>selectStyle(key),'quiet');
        option.value=key;$('model-styles').append(option);
      }
      axis.onchange=()=>{
        try {shape=importModel(buffer,format,axis.checked);preview();}
        catch(e) {note.textContent=e.message;submit.disabled=true;next=null;}
      };
      view.onpointerdown=e=>{
        setSpin(false);drag=[yaw,pitch,e.clientX,e.clientY];view.setPointerCapture(e.pointerId);
      };
      view.onlostpointercapture=()=>{drag=null;};
      view.onpointermove=e=>{
        if(!drag) return;
        yaw=drag[0]+(drag[2]-e.clientX)*.012;
        pitch=Math.max(-1.57,Math.min(1.57,drag[1]+(e.clientY-drag[3])*.012));dirty=true;
      };
      view.onkeydown=e=>{
        const delta={ArrowLeft:[-.2,0],ArrowRight:[.2,0],ArrowUp:[0,-.2],ArrowDown:[0,.2]}[e.key];
        if(!delta) return;
        e.preventDefault();setSpin(false);yaw+=delta[0];pitch=Math.max(-1.57,Math.min(1.57,pitch+delta[1]));dirty=true;
      };
      function frame(now) {
        if(!view.isConnected||!dialog.open) return;
        if(rotate&&!document.hidden&&now-last>=1000/30) {
          yaw+=previewStep(now,last)*.58;dirty=true;
        }
        if(next&&dirty) {
          try {
            const cam=camera({yaw,pitch,zoom:1,ortho:false},scene,view.width,view.height);
            draw(core.frame(scene.seed,.4,cam),cam,view.width,view.height,false);
            ctx.drawImage(surface,0,0,view.width,view.height);
          } catch(e) {note.textContent=e.message;submit.disabled=true;next=null;}
          last=now;dirty=false;
        } else if(!rotate) last=now;
        requestAnimationFrame(frame);
      }
      selectStyle(style);requestAnimationFrame(frame);
    } catch(e) {notice(e.message,6500);}
  };
}
