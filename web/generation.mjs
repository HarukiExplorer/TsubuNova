import {review,referenceSheet} from './review.mjs';
import {tr} from './i18n.mjs';
import {icon} from './icons.mjs';
import {editTargets,mergeEdit} from './editing.mjs';
import {requireShader,parseProject,handoff,validate} from './project.mjs';

export function createAngleCheck({$,notice,snapshot,post,current}) {
  let angleTimer,angleRequest;
  function checkAngles() {
    clearTimeout(angleTimer);
    angleRequest?.abort();
    const button=$('quality');
    delete button.dataset.angles;
    button.title=tr('ui.qualityTitle');
    button.removeAttribute('aria-description');
    // Use only committed edits. Scrubbing, dragging and rendering do not
    // trigger more checks, and a stale result cannot replace a newer one.
    angleTimer=setTimeout(async()=>{
      const request=angleRequest=new AbortController();
      const before=snapshot();
      try {
        const result=await (await post('check-angles',current(),request.signal)).json();
        if(request.signal.aborted||snapshot()!==before) return;
        const issue=result.warnings[0];
        button.dataset.angles=issue?'warn':'ok';
        button.title=issue?.message??tr('surface.checked',{ratio:(result.retention*100).toFixed(1)});
        button.setAttribute('aria-description',button.title);
        if(issue&&!$('dialog').open) notice(issue.message,6200);
      } catch(error) {
        if(request.signal.aborted||snapshot()!==before) return;
        button.title=tr('surface.failed',{error:error.message});
        button.setAttribute('aria-description',button.title);
      }
    },650);
  }
  return checkAngles;
}

export function bindGeneration({$,current,selection,aiTarget,modal,dialog,body,button,el,notice,
                                snapshot,post,prepare,acceptEdit,clock,camera,updatePlay,tickTime}) {
  let reference;
  function referencePreview(data) {
    reference=data;
    $('reference-box').hidden=!data;
    if(data) $('reference-image').src='data:image/jpeg;base64,'+data;
    else $('reference-image').removeAttribute('src');
  }
  if(!import.meta.webDemo) bindReference();
  function bindReference() {
    $('drop-reference').onclick=()=>referencePreview();
    $('reference').onclick=()=>$('reference-file').click();
    $('reference-file').onchange=async e=>{
      const file=e.target.files[0];e.target.value='';
      if(!file) return;
      $('reference').disabled=$('generate').disabled=$('quality').disabled=true;
      try {notice(tr('main.reading'),0);referencePreview(await referenceSheet(file));notice(tr('main.ready'));}
      catch(e){notice(e.message);}
      finally {$('reference').disabled=$('generate').disabled=$('quality').disabled=false;}
    };
    $('iterations').onchange=()=>$('iteration-note').hidden=!+$('iterations').value;
  }
  function quality(opts={}) {
    const project=current();
    const wasPlaying=clock.playing,wasSpinning=camera.spinning;
    clock.playing=false;camera.orbitMode(false);updatePlay();
    let changed=false;
    dialog.addEventListener('close',()=>{
      if(!changed) {clock.playing=wasPlaying;camera.orbitMode(wasSpinning);updatePlay();}
    },{once:true});
    return review({project:structuredClone(project),target:aiTarget(),reference,modal,post,prepare,
      apply:p=>{acceptEdit(p,project);changed=true;},
      seek:f=>{
        changed=true;clock.playing=false;clock.time=f.time;updatePlay();tickTime();
        camera.orbitMode(false);
        camera.setView({yaw:f.yaw*Math.PI/180,pitch:f.pitch*Math.PI/180,zoom:f.zoom,ortho:false});
        $('angle').value=f.direction??'custom';
      },...opts});
  }
  if(!import.meta.webDemo) $('quality').onclick=()=>{
    let targets;
    if($('edit').checked&&$('scope').value!=='all') {
      try {targets=editTargets(current(),$('scope').value,selection());}
      catch(e) {notice(e.message);return;}
    }
    quality({targets});
  };
  function external(prompt,base,customShader,targets) {
    modal(tr('main.external'),`
      <p>${tr('main.copyInstruction')}</p>
      ${import.meta.webDemo?'<p class="hint">'+tr('demo.privacy')+'</p>':''}
      <button id="copy">${tr('main.copyPrompt')}</button><textarea id="fallback" readonly hidden></textarea>
      <p>${tr('main.paste')}</p>
      <textarea id="answer" aria-label="${tr('main.response')}" placeholder='{"version": 1, "name": "…", "layers": […]}'></textarea>
      <p class="error" role="alert" id="issue"></p>
      <div class="buttons"><button id="apply" class="primary">${tr('main.preview')}</button></div>`);
    if(reference) {
      const link=el('a','accent',tr('main.saveReference'));
      link.href='data:image/jpeg;base64,'+reference;link.download='TsubuNova-Reference.jpg';
      body.prepend(link);
    }
    const text=handoff(prompt,base,customShader,targets);
    $('copy').onclick=async()=>{
      try {
        await navigator.clipboard.writeText(text);
        if($('copy')) $('copy').textContent=tr('main.copied');
      } catch {
        const a=$('fallback');a.hidden=false;a.value=text;a.select();
        $('copy').textContent=tr('main.copyFallback');
      }
    };
    $('apply').onclick=()=>{
      try {
        const project=parseProject($('answer').value);
        // A new project is a complete, validated file. Only edits need to
        // merge a response with protected fields from the current project.
        const next=base?mergeEdit(base,project,targets):project;
        acceptEdit(requireShader(next,customShader),base);
        dialog.close();
      }
      catch(e) { $('issue').textContent=e.message; }
    };
  }
  $('generate').onclick=async()=>{
    const prompt=$('prompt').value.trim();
    if(!prompt) {notice(tr('main.emptyPrompt'));$('prompt').focus();return;}
    const base=$('edit').checked?structuredClone(current()):null;
    let targets;
    try {targets=editTargets(base,$('scope').value,selection());}
    catch(e) {notice(e.message);return;}
    const customShader=$('custom-shader').checked;
    const target=aiTarget?.();
    if(!target) return external(prompt,base,customShader,targets);
    if(!import.meta.webDemo) await generateLocal(prompt,base,customShader,targets,target);
  };
  async function generateLocal(prompt,base,customShader,targets,target) {
    const b=$('generate'),before=snapshot();
    const rounds=+$('iterations').value,attachment=reference;
    b.setAttribute('aria-busy','true');b.disabled=$('reference').disabled=true;b.textContent=tr('main.generating');
    try {
      const result=validate(await (await post('generate',{prompt,customShader,targets,reference:attachment,project:base,provider:target.provider,model:target.model})).json());
      if(dialog.open) {
        notice(tr('main.newProject'));
        await new Promise(resolve=>dialog.addEventListener('close',resolve,{once:true}));
      }
      prepare(result);
      if(snapshot()===before&&!dialog.open) {
        acceptEdit(result,base);
        if(rounds) await quality({rounds,targets,goal:prompt,customShader,target,reference:attachment});
        else notice(tr('main.loaded'));
      }
      else {
        modal(tr('main.done'),`<p>${tr('main.changed')}</p>`);
        body.append(button(tr('main.use'),()=>{acceptEdit(result,base);dialog.close();},'primary'));
      }
    } catch(e) {notice(e.message,6500);}
    finally {b.removeAttribute('aria-busy');b.disabled=$('reference').disabled=false;b.innerHTML=icon('wand')+'<span data-i18n="ui.create"></span>';b.lastChild.textContent=tr('ui.create');}
  }
}
