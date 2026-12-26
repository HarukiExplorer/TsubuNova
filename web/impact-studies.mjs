import {forceDefaults} from './forces.mjs';
import {tr} from './i18n.mjs';
import {samplePreview} from './response-builder.mjs';
import {alignZ,checkResponse} from './response-geometry.mjs';
import {skillSample} from './skill-samples.mjs';
import {makeLayer} from './presets.mjs';
import {gameCues} from './timeline-range.mjs';
import {smoothKeys,timeline} from './timing.mjs';
import {runtime} from './runtime-schema.mjs';
import {validate} from './project.mjs';
import {defaultAim,shotLayout} from './playtest.mjs';
import {shotInput} from './shot-record.mjs';
import {replayPlan} from './replay.mjs';
import * as field from './skill-surfaces.mjs';
import {studyInfo} from './impact-catalog.mjs';
export {studyInfo,studyIds} from './impact-catalog.mjs';

const round=value=>Math.round(value*1e5)/1e5;

export function factoryPreview(id,branch,options,skill) {
  const item=studyInfo(id);
  if(!item) return samplePreview(id,branch,options,skill);
  const {sample,surface,hot,cold}=item;
  const {project,trimmed}=samplePreview(sample,branch,options,skill);
  project.effectId=id;
  project.name=tr('skill.name.'+id);
  project.look={...project.look,bloom:1.07,exposure:.45,highlightColor:.85};
  const cue=gameCues(project).find(c=>c.id===project.skill.routes[branch]);
  const {normal}=checkResponse(options);
  const cooked=timeline(project.layers);
  // Share a palette across charge, cancel and the new surface, while
  // preserving the bright flight core. Shader slots depend on both source
  // and colors. This keeps all ten examples in one portable shader bank.
  const primary=project.layers[0].shader;
  const release=gameCues(project).find(c=>c.id==='release');
  const flight=project.layers.find((l,i)=>l.motion==='shader'&&
    cooked[i].delay>=release.start-1e-6&&cooked[i].delay<release.end-1e-6);
  for(const [i,layer] of project.layers.entries()) {
    const {delay}=cooked[i];
    if(delay<cue.start-1e-6||delay>=cue.end-1e-6) {
      if(layer.motion==='shader'&&layer.shader===primary&&
        (layer.color!==flight?.color||layer.endColor!==flight?.endColor))
        Object.assign(layer,{color:hot,endColor:cold});
      continue;
    }
    if(layer.motion==='bolt') Object.assign(layer,{endColor:cold,size:2.34,glow:3.24,spread:.093});
    if(layer.motion==='beam') Object.assign(layer,{endColor:hot,size:4.18,glow:2.18});
    if(layer.motion==='ice') Object.assign(layer,{endColor:hot,size:6.35,glow:1.92});
    if(layer.motion==='debris') Object.assign(layer,{color:hot,endColor:cold,glow:3.34,radius:123,size:8.7});
    if(layer.motion==='volume'&&id==='cinder-fan') Object.assign(layer,{color:'#ffb240',endColor:'#af2714',glow:2.87});
    if(layer.motion==='volume'&&id==='rift-storm') Object.assign(layer,{color:cold,endColor:'#ac3aee'});
    if(layer.motion==='shader'&&layer.travel) Object.assign(layer,{endColor:hot,radius:id==='cinder-fan'?24:19,glow:2.84});
    if(id==='cinder-fan'&&layer.motion==='burst') Object.assign(layer,{count:296,glow:2.81,trail:.175,radius:121});
    if(id==='cinder-fan'&&layer.motion==='wave') Object.assign(layer,{endColor:cold,radius:125,depth:.46,glow:2.88});
  }
  // Optional hand-colored layers use spare slots only. Changing material or
  // path should never displace a real cue or one of the response layers.
  if(surface&&project.layers.length<runtime.MaxLayers) {
    const life=round((cue.end-cue.start)*.8);
    project.layers.push(makeLayer(project.name,'shader',hot,cold,{
      group:tr('skill.'+branch),delay:cue.start,life,sfx:{voice:'silent'},
      shader:field[surface],surface:surface==='petal'?'petals':'shell',pose:alignZ(normal),
      count:1,height:0,radius:94,depth:.54,shape:'star',glow:1.62,turns:.38,
      keys:[...smoothKeys('scale',[0,.18],[.21,.82],[.57,1],[1,1.23]),
        ...smoothKeys('glow',[0,.16],[.11,1],[.54,.67],[1,0])]
    }));
  }
  if(project.layers.length<runtime.MaxLayers&&['arc-furnace','magma-fault','rift-storm','blade-parry'].includes(id)) {
    const cinders=id==='magma-fault',arc=id==='arc-furnace';
    const life=round((cue.end-cue.start)*.68);
    project.layers.push(makeLayer(tr('skill.sparks'),cinders?'fountain':'nova',hot,cold,{
      group:tr('skill.'+branch),delay:round(cue.start+.052),life,sfx:{voice:'silent'},
      pose:alignZ(normal),count:cinders?290:158,height:cinders?196:116,gravity:cinders?-232:-112,
      radius:arc?146:125,shape:cinders?'star':'spark',glow:2.16,spread:.84,trail:cinders?.055:.11,size:1.92,
      physics:{...forceDefaults,ground:true,bounce:.26,friction:.31,drag:.42,gust:83,spin:cinders?0:125},
      keys:smoothKeys('glow',[0,.11],[.12,1],[.38,.83],[.76,.29],[1,0])
    }));
  }
  return {project:validate(project),trimmed};
}

export function factoryProject(id) {
  const item=studyInfo(id);
  if(!item) return skillSample(id);
  const {project,trimmed}=factoryPreview(id,item.branch,item.options);
  if(trimmed) throw Error(tr('impact.invalid'));
  return project;
}

export function studyReplay(id,project) {
  const item=studyInfo(id);
  if(!item) throw Error(tr('skill.unknown'));
  const {branch,portrait:{yaw,pitch}}=item;
  const hold=project.skill.seconds;
  const aim=defaultAim(shotLayout(project),branch);
  const plan=replayPlan(project,{hold,branch});
  const contact=plan.parts.at(-1);
  const direction=yaw>0?1:-1;
  const key=(time,angle,elevation,zoom)=>({at:round(time),yaw:round(angle),pitch:round(elevation),zoom,aim});
  const input=shotInput({hold,branch,aim,keys:[
    key(0,yaw-direction*.82,.18,1.1),
    key(hold,yaw-direction*.35,.19,.94),
    key(contact.at,yaw-direction*.14,pitch*.81,1.05),
    key(contact.at+.27*(contact.until-contact.at),yaw,pitch,item.branch==='guard'?1.09:1.16),
    key(contact.until,yaw+direction*.82,pitch+.18,.93)
  ]});
  input.camera={shake:.15,flash:0,freeze:.045};
  return input;
}
