import {tr} from './i18n.mjs';
import {contacts} from './skill.mjs';
import {stableModels} from './takes.mjs';
import {planSounds,eventText} from './sound-events.mjs';

const label=k=>tr('sfx.'+k);
const title=k=>tr(k==='tail'?'sfx.tail':'skill.'+k);
export const kitMarkup=()=>`<details id="sfx-kit" hidden>
  <summary>${label('kit')}</summary>
  <p class="hint">${label('kitInfo')}</p>
  <div class="mix-row">
    <select id="sfx-branch" aria-label="${label('route')}"></select>
    <button id="sfx-group-run" class="primary">${label('generateKit')}</button>
  </div>
  <div id="sfx-group"></div>
  <div class="mix-row" id="sfx-group-result" hidden>
    <small></small>
    <button id="sfx-group-preview">${label('audition')}</button>
    <button id="sfx-group-apply" class="primary">${label('useKit')}</button>
  </div>
  <div class="hint" id="sfx-group-note"></div>
</details>`;

// Batch inputs and results stay separate from the four individually
// generated takes. No project or layer names are sent to the model.
export function bindKit({root,project,examples,request,settings,preview,apply,stop,copy,notice}) {
  const $=id=>root.querySelector('#sfx-'+id);
  const panel=$('kit'),route=$('branch'),run=$('group-run'),result=$('group-result'),note=$('group-note');
  const fields=$('group');
  for(const branch of contacts) route.add(new Option(title(branch),branch));
  let inputs=[],group=[],busy,full,local;
  function buttons() {
    route.disabled=busy;
    run.disabled=busy||!local||!inputs.length||inputs.some(({input})=>!input.value.trim());
    for(const {input,button} of inputs) {
      input.disabled=busy;
      button.disabled=busy||full;
    }
    for(const button of result.querySelectorAll('button')) button.disabled=busy;
  }
  function clear() {
    stop();
    group=[];result.hidden=true;
    for(const {button} of inputs) button.hidden=true;
  }
  function plan() {
    clear();
    fields.replaceChildren();
    inputs=planSounds(project,route.value).map(event=>{
      const {signal,index,seconds,kind}=event;
      const row=document.createElement('div'),header=document.createElement('div');
      const labelNode=document.createElement('label'),input=document.createElement('textarea');
      const button=document.createElement('button');
      header.className='mix-row';
      input.id='sfx-event-'+signal;input.maxLength=450;input.rows=2;input.autocomplete='off';
      input.value=eventText(signal,kind,examples);
      input.oninput=()=>{clear();buttons();};
      labelNode.htmlFor=input.id;
      labelNode.textContent=title(signal)+' · '+(index+1)+' · '+project.layers[index].name+' · '+seconds+' s';
      labelNode.title=labelNode.textContent;
      button.hidden=true;button.textContent=label('copyTake');
      button.onclick=()=>copy(group.find(item=>item.index===index));
      header.append(labelNode,button);row.append(header,input);fields.append(row);
      return {event,input,button};
    });
    note.textContent=!inputs.length?label('noLayers'):label('kitLimits');
    buttons();
  }
  route.onchange=plan;
  run.onclick=()=>{
    if(run.disabled) return;
    stop();
    const {model,seed,keep}=settings();
    if(!Number.isInteger(seed)||seed<0||seed>2147483647) {notice(label('invalid'),true);return;}
    const events=inputs.map(({input,event},i)=>({
      prompt:input.value.trim(),seed:(seed+i)%2147483648,seconds:event.seconds
    }));
    const data={model,provider:'stable',events,...(keep?{keep:true}:{})};
    request('events',data,tr('sfx.batchRun',{count:events.length,model:stableModels[model]}),waves=>{
      group=waves.map((bytes,i)=>{
        const {event,button}=inputs[i];
        button.hidden=false;
        return {event,index:event.index,bytes:bytes.slice(),provider:'stable',model,...events[i]};
      });
      result.querySelector('small').textContent=stableModels[model]+' · '+label('seed')+' '+seed;
      result.hidden=false;
      notice(label('kitReady'));
      result.scrollIntoView({block:'nearest'});
    });
  };
  $('group-preview').onclick=()=>preview(group,route.value);
  $('group-apply').onclick=()=>apply(group);
  panel.ontoggle=()=>{if(panel.open&&!inputs.length) plan();};
  return ({disabled,cloud,available,filled})=>{
    panel.hidden=cloud||!project.skill;
    busy=disabled;local=available;full=filled;
    buttons();
  };
}
