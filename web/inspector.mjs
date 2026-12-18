import {tr} from './i18n.mjs';
import {curves} from './curves.mjs';
import {follows,continuous,carriesTravel} from './timing.mjs';
import {rigDefaults,rigLimits,rigs} from './lighting.mjs';
import {carriesForces} from './forces.mjs';
import {forcePanel} from './force-panel.mjs';
import {lockLayers} from './editing.mjs';
import {editTravel} from './action-panel.mjs';
import {readMesh} from './geometry.mjs';
import {kernel} from './renderer.mjs';
import {starter} from './shader.mjs';
import {lookDefaults,lookLimits,qualityNames,limits,paths,shapes,surfaces,hasSurface,depthLimit,depthOf,total,validate} from './project.mjs';

const $=id=>document.getElementById(id);
export function cleanName(value,original) {
  return value.replace(/[\x00-\x1f]/g,'').trim().slice(0,48)||original;
}

export function bindInspector({bytes,button,el,slider,notice,download,current,clock,seek,
  invalidate,setDistance,prepare,commit,sync,record,renderLayers,openAsset,editShader}) {
  let section='basic',drawCurves;
  function textField(input,obj,cb) {
    input.value=obj.name;
    input.maxLength=48;
    input.onchange=()=>{
      obj.name=cleanName(input.value,obj.name);
      input.value=obj.name;
      record();cb?.();
    };
    input.onkeydown=e=>{if(e.key==='Enter')input.blur();};
  }
  function inspector(cue) {
    const {project,selected,lodDistance}=current();
    const root=$('inspector'),layer=project.layers[selected];
    root.replaceChildren();
    root.scrollTop=0;
    const tabs=el('div','param-tabs');
    const sections=[['basic',tr('main.basic')],['animation',tr('main.animation')],['look',tr('main.look')]];
    if(carriesForces(layer)) sections.splice(2,0,['forces',tr('force.title')]);
    else if(section==='forces') section='basic';
    $('force-guide').hidden=true;invalidate();
    for(const [key,title] of sections) {
      const tab=button(title,()=>{section=key;inspector();});
      tab.setAttribute('aria-pressed',section===key);
      tabs.append(tab);
    }
    root.append(tabs);
    drawCurves=null;
    if(section==='look') {
      let look=project.look??{...lookDefaults,quality:'legacy',bloom:1,contrast:1};
      const quality=el('select');
      for(const [k,v] of Object.entries(qualityNames)) {
        const option=new Option(tr(v),k);
        option.disabled=k==='legacy'&&project.layers.some(l=>l.motion==='volume'&&l.shader);
        quality.add(option);
      }
      quality.value=look.quality;
      const changed=()=>{project.look=look;sync();};
      quality.onchange=()=>{look.quality=quality.value;changed();record();inspector();};
      field(tr('main.gasQuality'),quality);
      root.append(el('div','spatial-help',tr('main.globalQuality')));
      for(const [key,spec] of Object.entries(lookLimits)) root.append(slider(look,key,[tr(spec[0]),...spec.slice(1)],changed,record));
      root.append(el('h3','force-heading',tr('rig.title')));
      const smoke=quality.value!=='legacy'&&project.layers.some(l=>l.enabled&&l.motion==='volume');
      const lit=smoke||project.layers.some(l=>l.enabled&&['rock','debris'].includes(l.motion));
      root.append(el('p','spatial-help',tr(lit?'rig.help':'rig.none')));
      const presets=el('div','force-presets');
      function relight(rig,finish) {
        const next={...look};
        if(rig) next.rig=rig;
        else delete next.rig;
        try {validate({...project,look:next});}
        catch(e) {notice(e.message);inspector();return;}
        look=next;
        changed();
        if(finish) {
          const y=root.scrollTop;
          record();inspector();root.scrollTop=y;
        }
      }
      for(const [key,rig] of Object.entries(rigs)) {
        if(!smoke&&rig.warmth!==undefined) continue;
        presets.append(button(tr(key==='pulse'?'rig.beacon':'rig.'+key),()=>relight({...rig},true)));
      }
      root.append(presets);
      if(look.rig) {
        if(smoke) root.append(el('p','spatial-help',tr('rig.smokeHelp')));
        const state={...rigDefaults,...look.rig};
        for(const [key,spec] of Object.entries(rigLimits)) {
          if(!smoke&&(key==='warmth'||key==='softness')) continue;
          root.append(slider(state,key,[tr(spec[0]),...spec.slice(1)],
            ()=>relight({...look.rig,[key]:state[key]}),record));
        }
        root.append(button(tr('rig.reset'),()=>relight(null,true),'code-edit'));
      }
      root.append(button(tr('main.resetLook'),()=>{project.look={...lookDefaults};sync();record();inspector();},'code-edit'));
      root.append(el('h3','force-heading',tr('lod.title')));
      const toggle=button(project.lod?tr('lod.disable'):tr('lod.enable'),()=>{
        const next={...project};
        if(next.lod) delete next.lod;
        else next.lod={start:8,end:28};
        try {validate(next);}
        catch(e) {notice(e.message);return;}
        const y=root.scrollTop;
        setDistance(0);commit(next);root.scrollTop=y;
      },'code-edit');
      root.append(toggle);
      if(project.lod) {
        root.append(el('p','spatial-help',tr('lod.help')));
        const state={...project.lod};
        function configure() {
          const y=root.scrollTop;
          try {validate({...project,lod:state});project.lod={...state};sync();record();}
          catch(e) {notice(e.message);}
          inspector();root.scrollTop=y;
        }
        const span=Math.max(50,Math.ceil(project.lod.end*1.5));
        for(const key of ['start','end']) {
          const max=key==='start'?999.9:1000;
          root.append(slider(state,key,[tr('lod.'+key),key==='start'?0:.1,max,.1,'m',Math.min(span,max)],null,configure));
        }
        const sim={distance:lodDistance};
        root.append(slider(sim,'distance',[tr('lod.preview'),0,Math.max(project.lod.end,lodDistance),.1,'m'],()=>{
          setDistance(sim.distance);
        }));
        const buttons=el('div','force-presets');
        for(const [key,d] of [['near',0],['far',project.lod.end]]) {
          buttons.append(button(tr('lod.'+key),()=>{
            const y=root.scrollTop;
            setDistance(d);inspector();root.scrollTop=y;
          }));
        }
        root.append(buttons,el('p','spatial-help',tr('lod.local')));
      }
      return;
    }
    if(layer.locked) {
      root.append(el('p','spatial-help',tr('tracks.protected')),
        button(tr('tracks.unlock'),()=>commit(lockLayers(project,[selected],false)),'code-edit','lock'));
      return;
    }
    if(section==='forces') {
      forcePanel(root,project,selected,{el,button,slider,sync,record,notice,refresh:inspector});
      return;
    }
    if(section==='animation') {
      drawCurves=curves(root,project,selected,{sync,notice,record,render:inspector,cue,current:clock,seek});
      return;
    }
    function field(label,control) {
      const row=el('label','field');
      const box=el('div','box'+(control.tagName==='SELECT'?' select':''));
      box.append(control);row.append(el('span','',label),box);root.append(row);
    }
    const name=el('input');
    textField(name,layer,renderLayers);field(tr('main.name'),name);
    for(const [key,label,opts] of [['motion',tr('main.motion'),paths],['surface',tr('surface.label'),surfaces],['shape',tr('main.shape'),shapes]]) {
      if(key==='surface'&&!hasSurface(layer)) continue;
      if(key==='shape'&&['rock','debris'].includes(layer.motion)) continue;
      const choices=key==='shape'&&layer.motion==='shader'?{spark:tr('main.xz'),star:tr('main.xy'),shard:tr('main.yz'),...(layer.surface==='plane'?{mist:tr('main.billboard')}:{})}:key==='shape'&&layer.motion==='volume'?{spark:tr('main.fire'),star:tr('main.explosion'),mist:tr('main.smoke'),shard:tr('main.jet'),dust:tr('shape.dust')}:opts;
      const select=el('select');
      for(const [v,t] of Object.entries(choices)) {
        if(v==='dust'&&layer.motion!=='volume'||v==='petal'&&!continuous(layer)) continue;
        select.add(new Option(choices===opts?tr(t):t,v));
      }
      const current=key==='surface'?layer.surface??'shell':layer[key];
      const value=Object.hasOwn(choices,current)?current:'spark';
      select.value=value;
      select.onchange=()=>{
        const replacement={...layer,[key]:select.value};
        if(replacement.shape==='petal') {
          if(continuous(replacement)) replacement.trail=0;
          else replacement.shape='spark';
        }
        if(key==='motion') {
          if(replacement.motion!=='rock') delete replacement.mesh;
          if(replacement.motion!=='shader') delete replacement.texture;
          if(!carriesTravel(replacement)) delete replacement.travel;
          if(!carriesForces(replacement)) delete replacement.physics;
          if(replacement.motion==='ice') {replacement.shape='shard';replacement.trail=0;}
          if(['wave','horizon','ground','shader'].includes(replacement.motion)) {replacement.trail=0;replacement.count=1;}
          if(['rock','volume'].includes(replacement.motion)) {
            const stone=replacement.motion==='rock';
            Object.assign(replacement,{count:stone?1:Math.min(1024,8192-total(project)+layer.count),size:stone?42:27,
              radius:0,height:0,trail:0,gravity:0,offset:project.focus,turns:.6});
          }
          if(replacement.motion==='debris') Object.assign(replacement,{count:Math.min(27,8192-total(project)+layer.count),
            size:8,radius:226,height:144,gravity:-620,offset:25,turns:2,spread:.8,trail:0});
          if(replacement.motion!=='volume') {
            if(replacement.shape==='dust') replacement.shape='mist';
            delete replacement.linger;
            if(replacement.keys) replacement.keys=replacement.keys.filter(k=>k.channel!=='heat');
          }
          if(hasSurface(replacement)) {
            replacement.surface='shell';replacement.depth=depthOf({motion:replacement.motion});
            if(replacement.motion==='shader'&&replacement.shape==='mist') replacement.shape='spark';
          } else {delete replacement.surface;delete replacement.depth;}
          if(replacement.motion==='shader') replacement.shader=starter;
          else delete replacement.shader;
        }
        if(key==='surface'&&replacement.motion==='shader'&&replacement.surface!=='plane'&&replacement.shape==='mist') replacement.shape='spark';
        const candidate=structuredClone(project);
        candidate.layers[selected]=replacement;
        try {validate(candidate);prepare(candidate);}
        catch(e) {notice(e.message);select.value=value;return;}
        if(replacement.motion==='volume'&&!candidate.look) candidate.look={...lookDefaults};
        commit(candidate);
      };
      field(key==='shape'&&layer.motion==='shader'?tr('main.orientation'):key==='shape'&&layer.motion==='volume'?tr('main.emission'):label,select);
    }
    const stone=layer.motion==='rock',gas=layer.motion==='volume';
    if(layer.motion==='shader') {
      const input=el('input');
      input.type='file';input.id='texture-file';input.hidden=true;input.accept='.png,.webp,.svg';
      input.onchange=()=>{openAsset(input.files[0],selected);input.value='';};
      root.append(input,button(tr('tex.replace'),()=>input.click(),'code-edit','open'));
      if(layer.texture) {
        root.append(el('div','spatial-help',tr('tex.vars')),button(tr('tex.remove'),()=>{
          const next=structuredClone(project);
          delete next.layers[selected].texture;
          next.layers[selected].shader=starter;
          commit(next);
        },'code-edit','undo'));
      }
    }
    if(stone) {
      const file=el('input');
      file.type='file';file.id='model-file';file.hidden=true;file.accept='.obj,.glb';
      file.onchange=()=>{openAsset(file.files[0],selected);file.value='';};
      root.append(file,button(tr('model.replace'),()=>file.click(),'code-edit','open'));
      if(layer.mesh) {
        const {points,faces}=readMesh(layer.mesh);
        root.append(el('div','spatial-help',tr('model.stats',{points,faces})),button(tr('model.restore'),()=>{
          const next=structuredClone(project);
          delete next.layers[selected].mesh;
          commit(next);
        },'code-edit','undo'));
      }
    }
    if(stone) root.append(button(tr(layer.mesh?'model.obj':'main.obj'),async()=>{
      try {
        const {rockOBJ}=await import('./mesh.mjs');
        const text=rockOBJ(await kernel(bytes),project,selected);
        download(new Blob([text],{type:'text/plain'}),'.obj',layer.name);
      } catch(e) {notice(e.message);}
    },'code-edit','rock'));
    if((stone&&!layer.mesh)||gas) root.append(el('div','spatial-help',stone?tr('main.meshHelp'):tr('main.smokeHelp')));
    if(stone) root.append(button(layer.shader?tr('main.editRock'):tr('main.addRock'),()=>editShader(selected),'code-edit','shader'));
    if(gas) root.append(button(layer.shader?tr('main.editSmoke'):tr('main.addSmoke'),()=>editShader(selected),'code-edit','shader'));
    if(layer.motion==='shader') root.append(button(tr('main.editShader'),()=>editShader(selected),'code-edit','shader'));
    const colors=el('div','color-row'),ramp=el('div','ramp');
    const paint=()=>ramp.style.background='linear-gradient(90deg,'+layer.color+','+layer.endColor+')';
    for(const key of ['color','endColor']) {
      if(key==='endColor') colors.append(el('b','','→'));
      const box=el('label','color'),input=el('input'),hex=el('span','',layer[key].toUpperCase());
      box.title=key==='color'?tr('main.color'):tr('main.endColor');
      input.type='color';input.value=layer[key];input.setAttribute('aria-label',box.title);
      input.oninput=()=>{
        layer[key]=input.value;hex.textContent=input.value.toUpperCase();
        paint();sync();renderLayers();
      };
      input.onchange=record;
      box.append(input,hex);colors.append(box);
    }
    paint();root.append(colors,ramp);
    if(carriesTravel(layer)) editTravel(root,layer,project,{button,slider,el,sync,record,refresh:inspector,notice});
    const curved=hasSurface(layer)&&layer.surface!=='plane';
    if(curved) root.append(slider(layer,'depth',[tr(depthLimit[0]),...depthLimit.slice(1)],sync,record,depthOf(layer)));
    const single=['ground','horizon','wave','shader'].includes(layer.motion);
    for(const key of ['delay','life',...Object.keys(limits).filter(k=>k!=='delay'&&k!=='life')]) {
      if(layer.mesh&&key==='spread') continue;
      if(follows(layer)&&['life','height','radius','offset','gravity'].includes(key)) continue;
      if(single&&!(curved&&key==='turns')&&!['delay','life','radius','glow','offset'].includes(key)) continue;
      if((stone||gas||layer.motion==='debris'||layer.shape==='petal')&&key==='trail'||stone&&key==='count') continue;
      const spec=limits[key];
      const range=[tr(spec[0]),...spec.slice(1)];
      if(stone||gas) {
        range[0]=({size:stone?tr('main.rockSize'):tr('main.emitterSize'),radius:tr('main.startX'),height:tr('main.drop'),offset:tr('main.endZ'),
          spread:stone?tr('main.roughness'):tr('main.expansion'),turns:stone?tr('main.spin'):tr('main.swirl'),count:tr('main.fluidCount'),glow:stone?tr('main.cracks'):tr('main.density')})[key]||range[0];
        if(gas&&key==='count') range[2]=2048;
      }
      if(layer.motion==='debris') {
        if(key==='count') range[2]=192;
        range[0]=({count:tr('main.fragments'),height:tr('main.peak'),radius:tr('main.distance'),size:tr('main.fragmentSize'),turns:tr('main.spin'),glow:tr('main.cracks')})[key]||range[0];
      }
      if(key==='delay'&&layer.trigger>=0) range[0]=tr('main.lag');
      if(key==='height'&&layer.motion==='infall') range[0]=tr('main.lens');
      if(key==='delay') range[2]=Math.max(layer.delay??0,project.duration);
      if(key==='count') range[2]=Math.min(range[2],8192-total(project)+layer.count);
      root.append(slider(layer,key,range,()=>{
        sync();
        if(key==='count') renderLayers();
      },record));
      if(gas&&key===(follows(layer)?'delay':'life')) root.append(slider(layer,'linger',[tr('main.linger'),0,3,.01,'s'],sync,record));
    }
  }
  return {
    render:inspector,
    tick:time=>drawCurves?.(time),
    select:key=>{section=key;},
    get showForces() {return section==='forces';}
  };
}
