import {bindSkill} from './skill.mjs';
import {tr} from './i18n.mjs';
import {validEffectId} from './effect-id.mjs';
import {castEventTime} from './cast.mjs';
import {markerLimit} from './timeline-range.mjs';
import {validate} from './project.mjs';

// The dialog keeps tentative changes separate from the timeline. An existing
// marker keeps its label even when the game changes its event ID.
export function eventPanel({project,index,now,modal,el,button,accept}) {
  modal(tr('cue.title'));
  const root=el('div','event-editor'),dialog=document.getElementById('dialog');
  document.getElementById('body').append(root);
  const points=project.markers??[];
  const pick=el('select'),id=el('input'),from=el('input'),until=el('input'),loop=el('input');
  const code=el('code'),message=el('p','hint');
  const row=(label,control,key)=>{
    control.id='cue-'+key;
    const field=el('label','cue-row',tr(label));field.append(control);root.append(field);
  };
  pick.add(new Option(tr('cue.new'),'-1'));
  for(const [i,m] of points.entries()) pick.add(new Option(
    m.time.toFixed(3)+' s · '+m.name+(m.cue?' · '+m.cue.id:''),String(i)));
  id.maxLength=48;id.autocomplete='off';id.spellcheck=false;
  for(const field of [from,until]) {
    field.type='number';field.min=0;field.max=project.duration;field.step='0.001';
  }
  row('rail.marker',pick,'marker');
  row('cue.id',id,'id');
  row('cue.from',from,'from');
  row('cue.end',until,'end');
  loop.type='checkbox';row('cue.loop',loop,'loop');
  message.setAttribute('role','status');
  root.append(code,el('p','hint',tr('cue.hint')),message);
  const actions=el('div','buttons');
  const drop=button(tr('cue.clear'),()=>save('clear'));
  const test=button(tr('cue.test'),()=>save('play'),'','play');
  const apply=button(tr('main.apply'),()=>save('apply'),'primary','check');
  drop.id='cue-clear';test.id='cue-test';apply.id='cue-save';
  actions.append(drop,test,apply);root.append(actions);
  if(project.skill) {
    const detach=button(tr('skill.detach'),()=>{
      try {
        accept(validate(bindSkill(project,null)),index,false);
        dialog.close();
      } catch(e) {message.textContent=e.message;}
    });
    detach.id='cue-detach';
    root.append(el('p','hint',tr('skill.keepEvents')),detach);
  }
  const launch=castEventTime(project,false),hit=castEventTime(project,true);
  const suggestions=[];
  if(launch>=.05&&launch!==null) suggestions.push(['charge',0,launch,true]);
  if(launch!==null&&project.duration-launch>=.05) suggestions.push(['release',launch,project.duration,false]);
  if(hit!==null&&project.duration-hit>=.05) suggestions.push(['hit',hit,project.duration,false]);
  if(suggestions.length) {
    const list=el('div','buttons');
    list.append(el('span','hint',tr('cue.cast')));
    for(const [key,start,end,repeat] of suggestions) {
      const b=button(key,()=>{
        pick.value=String(points.findIndex(m=>m.cue?.id===key));
        fill(key,start,end,repeat);
      });
      b.id='cue-'+key;list.append(b);
    }
    root.insertBefore(list,code);
  }

  function read() {
    const key=id.value.trim();
    if(!validEffectId(key)) throw Error(tr('identity.syntax'));
    if(+pick.value<0&&points.length>=markerLimit) throw Error(tr('rail.full',{n:markerLimit}));
    return {time:from.valueAsNumber,cue:{id:key,end:until.valueAsNumber,loop:loop.checked}};
  }
  function update() {
    message.textContent='';
    code.textContent=validEffectId(id.value.trim())?'TriggerEvent("'+id.value.trim()+'")':'TriggerEvent(…)';
    drop.disabled=!points[+pick.value]?.cue;
  }
  function fill(key,start,end,repeat) {
    id.value=key;from.value=start;until.value=end;loop.checked=repeat;update();
  }
  function select() {
    const i=+pick.value,m=points[i],start=m?.time??Math.min(+now.toFixed(5),project.duration-.05);
    const next=points.find(q=>q.time>=start+.05&&q.time<=project.duration);
    const fallback=m&&validEffectId(m.name)?m.name:'event-'+(m?i+1:points.length+1);
    fill(m?.cue?.id??fallback,start,m?.cue?.end??next?.time??project.duration,!!m?.cue?.loop);
  }
  function save(action) {
    try {
      const i=+pick.value,m=points[i],markers=points.slice();
      let entry;
      if(action==='clear') {
        entry={name:m.name,time:m.time};
      } else {
        const {time,cue}=read();
        if(!Number.isFinite(time)||!Number.isFinite(cue.end)||time<0) throw Error(tr('cue.bounds'));
        entry={name:m?.name??cue.id,time,cue};
      }
      if(m) markers[i]=entry;
      else markers.push(entry);
      markers.sort((a,b)=>a.time-b.time);
      const draft={...project,markers};
      if(m?.cue&&entry.cue&&draft.skill&&m.cue.id!==entry.cue.id) {
        const routes={...draft.skill.routes};
        for(const key of Object.keys(routes)) if(routes[key]===m.cue.id) routes[key]=entry.cue.id;
        draft.skill={...draft.skill,routes};
      }
      const next=validate(draft);
      accept(next,markers.indexOf(entry),action==='play');
      dialog.close();
    } catch(e) {message.textContent=e.message;}
  }
  pick.onchange=select;
  for(const field of [id,from,until,loop]) field.oninput=update;
  pick.value=String(points[index]?index:-1);
  select();
}
