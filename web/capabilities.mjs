// Protocol shape is independent from the release number. Source builds can
// add features before the next download ships with the same JSON envelope.
import {compileShader} from './shader.mjs';
import {hasHandles} from './timing.mjs';
import {formats} from './formats.mjs';
import {parts} from './parts.mjs';
import {tr} from './i18n.mjs';

const requirements=[
  ['skill','skill.title','5.0.0',(_,p)=>!!p.skill],
  ['gather','motion.gather','5.0.0',l=>l.motion==='gather'],
  ['flow','uv.title','5.0.0',l=>!!l.flow],
  ['facing','material.facing','5.0.0',l=>l.motion==='shader'&&!l.texture&&l.shader&&compileShader(l.shader).facing],
  ['events','cue.title','4.7.0',(_,p)=>p.markers?.some(m=>m.cue)],
  ['blade','motion.blade','4.7.0',layer=>layer.motion==='blade'],
  ['beam','motion.beam','4.7.0',layer=>layer.motion==='beam'],
  ['cast','cast.binding','4.7.0',layer=>!!layer.castRole],
  ['path','path.cubic','4.7.0',layer=>hasHandles(layer.travel)],
  ['pose','pose.title','4.7.0',layer=>!!layer.pose]
];
const combinations=parts.filter(p=>p.group==='recipes').length;
const features=[...requirements.map(([key])=>key),'impact','replay'];
export const capabilityCode=['TN'+formats.project,parts.length,...features].join('-');

export function capabilities() {
  return {code:capabilityCode,projectFormat:formats.project,features:[...features],
    parts:parts.length-combinations,combinations};
}

// Include disabled layers. Every saved layer must pass the reader's schema.
export function projectFeatures(p) {
  return requirements.filter(([,,,test])=>p.layers.some(l=>test(l,p))).map(([key,label,since])=>({key,label,since}));
}
export function handoffHint(p) {
  const used=projectFeatures(p);
  if(!used.length) return '';
  const version=used.map(f=>f.since).sort((a,b)=>a.localeCompare(b,'en',{numeric:true})).at(-1);
  return tr('compat.handoff',{features:used.map(f=>tr(f.label)).join(' / '),version});
}

export function diagnose(value) {
  const code=value.trim();
  if(!code) return '';
  if(code===capabilityCode) return tr('compat.match');
  return tr(/^TN\d+[-\w]*$/.test(code)?'compat.restart':'compat.invalid');
}
