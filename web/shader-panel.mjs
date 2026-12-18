import {tr} from './i18n.mjs';
import {bindMaterials} from './material-panel.mjs';
import {bindNodes} from './node-editor.mjs';
import {kernel,camera,createRenderer} from './renderer.mjs';
import {timeline} from './timing.mjs';
import {makeLayer} from './presets.mjs';
import {compileShader,starter,volumeStarter,rockStarter,shaderPlan} from './shader.mjs';
import {lookDefaults,depthOf,validate} from './project.mjs';

const $=id=>document.getElementById(id);

// Keep the isolated preview kernel and canvas private to this editor.
export function bindShaderEditor({bytes,modal,button,el,current,save}) {
  const dialog=$('dialog');
  let previewCore,previewDraw,previewCanvas;
  return async function editShader(index) {
    const {project,view}=current();
    const adding=index===undefined;
    const layer=adding ? makeLayer(tr('main.newShader'),'shader','#81e3ff','#f993fa',{
      shader:starter,count:1,life:Math.min(20,project.duration),offset:project.focus,
      radius:Math.min(500,Math.round(project.span*.44))
    }) : structuredClone(project.layers[index]);
    const gas=layer.motion==='volume',rock=layer.motion==='rock';
    const path=gas||rock?timeline(project.layers)[index]:layer;
    modal(gas?tr('main.smokeShader'):rock?tr('main.rockShader'):adding?tr('ui.addShader'):tr('main.editShader'),`
      <div id="shader-editor">
        <div class="shader-view"><div id="shader-image"></div>
          <div class="shader-caption"><span>${gas?tr('main.onlySmoke'):rock?tr('main.onlyRock'):tr('main.solo')}</span><span id="shader-time"></span></div>
          <input id="shader-scrub" type="range" min="0" max="1" step=".001" aria-label="${tr('main.shaderTime')}">
          <button id="shader-play">${tr('main.pause')}</button>
        </div>
        <div class="shader-code">
          <label for="source">${gas?tr('main.gasLabel'):rock?tr('main.rockLabel'):tr('main.fragment')} <span>${tr('main.glsl')}</span></label>
          <textarea id="source" spellcheck="false" autocapitalize="off" autocomplete="off" maxlength="3072"></textarea>
          <div id="shader-check" role="status"></div>
        </div>
      </div>
      <details class="shader-usage"><summary>${tr('main.syntax')}</summary>
        ${rock?`<p>${tr('main.rockVars')}</p><p>${tr('main.rockOutput')}</p>`:
          gas?`<p>${tr('main.gasVars')}</p><p>${tr('main.gasOutput')}</p>`:
          `<p>${tr(layer.texture?'tex.vars':'main.shaderVars')}</p><p>${tr('main.shaderOutput')}</p>`}
        <code>+ − * / sin cos tanh abs sqrt exp log floor ceil fract sign saturate min max pow mod step atan2 length noise fbm smoothstep mix clamp</code>
      </details>
      <div class="buttons">${gas||rock?`<button id="clear-material">${tr('main.default')}</button>`:''}<button id="cancel-shader">${tr('main.cancel')}</button><button id="apply-shader" class="primary">${tr('main.applyShader')}</button></div>`);
    const src=$('source'),apply=$('apply-shader'),status=$('shader-check'),seek=$('shader-scrub'),play=$('shader-play');
    src.value=layer.shader||(gas?volumeStarter:rock?rockStarter:starter);
    if(gas||rock) $('clear-material').onclick=()=>{src.value='';src.oninput();};
    apply.disabled=true;
    previewCanvas??=document.createElement('canvas');
    $('shader-image').append(previewCanvas);
    const active=()=>dialog.open&&src.isConnected;
    $('cancel-shader').onclick=()=>dialog.close();
    previewCore??=await kernel(bytes);
    if(!active()) return;
    previewDraw??=createRenderer(previewCanvas,previewCore);
    let candidate,valid=false,start=performance.now(),position=0,running=true,timeout;
    const showPlay=()=>{play.textContent=running?tr('main.pause'):tr('main.play');};
    play.onclick=()=>{running=!running;start=performance.now()-position*path.life*1000;showPlay();};
    seek.oninput=()=>{running=false;position=Number(seek.value);showPlay();};
    const sample={...project,layers:[],focus:0,span:200};
    const previewView={...view,zoom:1,ortho:true};
    let cam,last=-Infinity,lastTime=-1,anchor;
    previewCanvas.title=tr('surface.drag');
    previewCanvas.tabIndex=0;
    previewCanvas.setAttribute('aria-label',tr('surface.drag'));
    function turn(yaw,pitch) {
      previewView.yaw=yaw;
      previewView.pitch=Math.max(-Math.PI/2,Math.min(Math.PI/2,pitch));
      cam=camera(previewView,sample,400,400);
      lastTime=-1;
    }
    previewCanvas.onpointerdown=e=>{
      previewCanvas.setPointerCapture(e.pointerId);
      anchor=[e.clientX,e.clientY,previewView.yaw,previewView.pitch];
    };
    previewCanvas.onlostpointercapture=()=>anchor=null;
    previewCanvas.onpointermove=e=>{
      if(anchor) turn(anchor[2]-(e.clientX-anchor[0])*.014,anchor[3]+(e.clientY-anchor[1])*.014);
    };
    previewCanvas.onkeydown=e=>{
      const step={ArrowLeft:[1,0],ArrowRight:[-1,0],ArrowUp:[0,1],ArrowDown:[0,-1]}[e.key];
      if(!step) return;
      e.preventDefault();
      turn(previewView.yaw+step[0]*Math.PI/12,previewView.pitch+step[1]*Math.PI/12);
    };
    function failed(error) {
      valid=false;apply.disabled=true;status.className='error';status.textContent=error.message;
    }
    function check() {
      if(!active()) return;
      try {
        if((gas||rock)&&!src.value.trim()) delete layer.shader;
        else layer.shader=src.value;
        candidate=structuredClone(project);
        if(gas&&layer.shader&&(!candidate.look||candidate.look.quality==='legacy')) candidate.look={...lookDefaults,...candidate.look,quality:'medium'};
        candidate.layers[index??candidate.layers.length]=layer;
        validate(candidate);
        if(rock) {
          const stone={...timeline(candidate.layers)[index],enabled:true,delay:0,trigger:-1,radius:0,height:0,gravity:0,offset:0};
          sample.layers=candidate.layers.map((l,i)=>i===index?stone:{...l,enabled:false});
          sample.span=layer.size*3.25;

        } else if(gas) {
          Object.assign(sample,candidate,{layers:candidate.layers.map((l,i)=>({...l,enabled:i===index}))});
          previewView.ortho=view.ortho;previewView.zoom=view.zoom;
        } else {
          sample.layers=[{...layer,trigger:-1,radius:100,offset:0,enabled:true,delay:0}];
          sample.span=layer.surface==='plane'?218:218*Math.max(1,depthOf(layer));
        }
        cam=camera(previewView,sample,400,400);
        // Keep original layer indices for linked timing and random seeds.
        // Compile only the isolated material while editing.
        const visible={...sample,layers:sample.layers.filter(l=>l.enabled)};
        previewDraw.prepare(visible);previewCore.set(sample,shaderPlan([visible]));
        lastTime=-1;
        status.textContent=layer.shader?tr('main.compiled',{count:compileShader(layer.shader,layer.motion).ops.length}):tr('main.defaultMaterial');status.className='ok';
        valid=true;apply.disabled=false;
      } catch(e) {failed(e);}
    }
    function paint(now) {
      if(!active()) return;
      if(valid&&(!(gas||rock)||now-last>65)&&(running||position!==lastTime)) {
        if(running) position=(Math.max(0,now-start)/1000/path.life)%1;
        last=now;lastTime=position;
        seek.value=position;
        const seconds=Math.min(.99999,position)*path.life+(gas?path.delay??0:0);
        $('shader-time').textContent=seconds.toFixed(2)+' s';
        try {previewDraw(previewDraw.sample(sample.seed,seconds,cam),cam,400,400,false);}
        catch(e) {failed(e);}
      }
      requestAnimationFrame(paint);
    }
    const edited=bindMaterials({layer,source:src,adding,el,button,refresh:()=>{
      clearTimeout(timeout);check();
    }});
    src.oninput=()=>{
      edited();
      clearTimeout(timeout);apply.disabled=true;status.className='';status.textContent=tr('main.checking');
      timeout=setTimeout(check,300);
    };
    apply.onclick=()=>{
      if(apply.disabled) return;
      if(!active()||project!==current().project) return;
      try {save(candidate,index??project.layers.length,path.life);}
      catch(e) {failed(e);return;}
      dialog.close();
    };
    bindNodes({el,button,source:src,mode:layer.motion,onEdit:()=>{
      edited();
      // A numeric port can commit on blur just before the user clicks Apply.
      // Validate that complete graph immediately. Only typed code needs a delay.
      clearTimeout(timeout);check();
    }});
    check();requestAnimationFrame(paint);
  };
}
