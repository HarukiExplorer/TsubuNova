import {tr} from './i18n.mjs';
import {effectPattern} from './effect-id.mjs';
import {gameCues} from './timeline-range.mjs';

// Order is shared with the generated game bindings. Every edge refers to
// a project marker, never a path or a user expression.
export const signals=Object.freeze(['charge','release','hit','guard','ground','cancel']);
export const contacts=Object.freeze(signals.slice(2,5));
export const skillControls=Object.freeze({
  seconds:[.15,4,.05],intensity:[.1,2,.05],radius:[.5,1.8,.05],volume:[0,1,.01]
});
export const defaultSkill=()=>({seconds:1.2,intensity:1,radius:1,volume:.94,
  routes:Object.fromEntries(signals.map(s=>[s,s]))});
export function skillSchema(object) {
  const routes=object(Object.fromEntries(signals.map(s=>[s,{type:'string',pattern:effectPattern}])));
  const limits=Object.entries(skillControls).map(([key,[minimum,maximum]])=>[key,{type:'number',minimum,maximum}]);
  return object({...Object.fromEntries(limits),routes});
}

export function checkSkill(p) {
  if(!p.skill) return;
  const cues=gameCues(p);
  for(const key of signals) {
    const id=p.skill.routes[key];
    const cue=cues.find(c=>c.id===id);
    if(!cue) throw Error(tr('skill.missing',{id}));
    if(cue.loop!==(key==='charge')) throw Error(tr('skill.loop',{id}));
  }
}

export function skillMix(skill,seconds) {
  const power=Math.min(1,Math.max(0,seconds/skill.seconds));
  return {power,
    intensity:skill.intensity*(.52+.48*power),
    radius:skill.radius*(.72+.28*power),
    volume:skill.volume*(.48+.52*power)};
}

export function canSignal(last,signal) {
  if(signal==='charge') return last!=='charge'&&last!=='release';
  if(last==='charge') return signal==='release'||signal==='cancel';
  return last==='release'&&(contacts.includes(signal)||signal==='cancel');
}

// Contact is supplied by the caller. A late collision can resolve a finished
// flight. No clock advance automatically turns a miss into a hit.
export function signalSkill(p,previous,signal,seconds=0) {
  if(!p.skill||!canSignal(previous?.signal,signal)||!Number.isFinite(seconds)||seconds<0) return null;
  const cue=gameCues(p).find(c=>c.id===p.skill.routes[signal]);
  if(!cue) return null;
  const hold=signal==='charge'?0:previous.signal==='charge'?seconds:previous.hold;
  return {signal,hold,cue,...skillMix(p.skill,hold)};
}

export function bindSkill(project,skill) {
  const next=structuredClone(project);
  if(skill) next.skill=structuredClone(skill);
  else delete next.skill;
  return next;
}
