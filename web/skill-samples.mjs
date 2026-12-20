import {validate,lookDefaults} from './project.mjs';
import {makeLayer} from './presets.mjs';
import {smoothKeys} from './timing.mjs';
import {defaultSkill,signals} from './skill.mjs';
import {tr} from './i18n.mjs';
import {styles,charges,wakes} from './skill-styles.mjs';
import {impactLayers,terrainLayer,groundSpray,guardLayers} from './skill-impact.mjs';
import * as field from './skill-surfaces.mjs';

export const skillIds=Object.freeze(Object.keys(styles));
const round=t=>+t.toFixed(5);
const fade=smoothKeys('glow',[0,.1],[.09,1],[.43,.68],[.84,.21],[1,0]);
const pulse=smoothKeys('scale',[0,.15],[.21,.65],[.6,1],[1,1.25]);

export function skillSample(id) {
  if(!Object.hasOwn(styles,id)) throw Error(tr('skill.unknown'));
  const style=styles[id],{seed,colors,time,flight,arc,reach,weight,shape,sound,pitch,kind}=style;
  const [white,hot,cold,accent]=colors;
  const start=round(time+flight),earth=round(start+2.58),end=round(earth+1.55);
  const marks=[0,time,start,round(start+1.54),earth,end,round(end+.8)];
  const markers=signals.map((s,i)=>({name:tr('skill.'+s),time:marks[i],
    cue:{id:s,end:marks[i+1],loop:!i}}));
  const layers=[],focus=0;
  const route={x:-reach,y:0,z:0,toX:0,toY:0,toZ:0,lift:arc};
  const origin={...route,toX:-reach,lift:0};
  // Each branch has a distinct group, audio onset and bounded end.
  // Only the launch and the projectile are required to stay linked.
  function add(phase,name,motion,from,to,life,settings={},at=0,voice) {
    const cue=markers[phase];
    const delay=round(cue.time+at-(phase>=2?start:phase?time:0));
    if(round(cue.time+at+life)>cue.cue.end) throw Error('Skill region exceeded: '+id+'/'+phase);
    const sfx=typeof voice==='string'?{voice,gain:-1,pitch}:voice??{voice:'silent'};
    const group=cue.name;
    const link=phase?{trigger:phase>=2?2:0,event:'end'}:{};
    const label=tr(name.includes('.')?name:'action.'+name);
    const layer=makeLayer(label,motion,from,to,{height:0,...link,delay,life,group,sfx,...settings});
    layer.radius=Math.round(layer.radius);
    layer.height=Math.round(layer.height);
    layers.push(layer);
  }

  const wide=kind==='wind'||kind==='rift',bloom=kind==='flower';
  const [orb,altitude,swirl,wake,spread,detail]=charges[kind];
  add(0,'seal','shader',hot,accent,time,{
    castRole:'launch',travel:origin,radius:(bloom?64:44)*weight,depth:wide?.36:.85,shape,surface:bloom?'petals':'shell',
    shader:field[detail],turns:swirl>=0?1:-1,glow:1.59,
    keys:smoothKeys('scale',[0,.78],[.48,1],[.93,.76],[1,.78])},0,sound[0]);
  add(0,'pull','gather',cold,white,time,{
    castRole:'charge',travel:{...origin},count:wake?132:190,size:wake?1.72:3.3,radius:orb,height:altitude,
    shape:kind==='ice'?'shard':wake?'spark':'star',trail:wake,turns:swirl,glow:wake?1.46:1.93,spread});
  const color=field[style.field];
  const arrow=kind==='ice'||kind==='lightning';
  add(1,'core','shader',white,hot,flight,{
    castRole:'flight',travel:route,shader:arrow?(kind==='ice'?field.arrow:field.spear):color,
    shape:arrow?'spark':shape,
    radius:({wind:43,rift:37,sound:39,lightning:45,ice:34,rail:36}[kind]??23*weight),
    turns:arrow?0:bloom?1.22:.47,glow:arrow?2.36:1.96,
    depth:({wind:1.5,rift:.52,sound:.42,lightning:.36,ice:.41,rail:1.5}[kind]??.98),surface:bloom?'petals':'shell',
    keys:smoothKeys('scale',[0,.45],[.16,1.24],[.55,.95],[1,1])},0,sound[1]);
  const tail={castRole:'trail',travel:{...route,x:0,lift:0},radius:reach,height:arc};
  const [width,length,fan,count,grain,extent,form]=wakes[kind];
  add(1,'tail','arc',white,hot,flight,{...tail,count,size:width*weight,
    trail:flight*length,spread:fan,glow:.88});
  add(1,'dust','arc',accent,cold,flight,{...tail,travel:{...tail.travel},
    count:92,size:grain*weight*(wide?1.3:1),shape:form,trail:0,spread:extent,glow:form==='mist'?.16:1.16});
  add(1,'skill.ignition','gather',white,cold,Math.min(.2,flight),{castRole:'charge',travel:{...origin},
    radius:orb*.7,height:altitude*.7,count:67,size:1.46,glow:1.36,turns:-.41,trail:.08,spread:.91},0,
    {voice:wide?'flight':'sparkle',gain:-10,pitch:-pitch});
  impactLayers({add,style,fade,pulse,color});

  guardLayers({add,style,fade});

  add(4,'skill.mark','ground',hot,cold,1.43,{count:1,radius:113*weight,glow:1.18},0,sound[4]);
  // Expand the seal into a low dome. Keep a glowing side
  // profile after the initial flash, even looking across the ground.
  add(4,'wave','shader',hot,accent,1.5,{shader:field[detail],shape:'star',surface:'shell',
    radius:132*weight,depth:kind==='rail'?.67:.43,glow:kind==='rail'?2.35:1.54,offset:11,turns:swirl*.41,
    keys:[...smoothKeys('scale',[0,.12],[.26,.62],[.64,.91],[1,1.12]),
      ...smoothKeys('glow',[0,0],[.16,.83],[.54,.51],[.75,.21],[1,0])]},.015);
  groundSpray({add,style});
  terrainLayer({add,style,fade,pulse,color});
  add(5,'skill.retract','gather',accent,cold,.67,{castRole:'charge',travel:{...origin},radius:orb*.89,
    height:altitude,count:94,trail:Math.max(.12,wake),size:kind==='rock'?3.3:2.3,turns:-swirl,spread,glow:1.43,
    keys:smoothKeys('scale',[0,1],[.41,.72],[1,0])},0,sound[5]);
  add(5,'skill.sparks','gather',white,hot,.41,{castRole:'charge',travel:{...origin},radius:28,
    height:32,count:76,size:3.23,turns:swirl*.44,glow:2.03,spread:.92,shape:'star'},.01);

  return validate({version:1,effectId:id,name:tr('skill.name.'+id),seed,span:Math.ceil((reach+96)*1.92),
    duration:marks.at(-1),focus,loop:false,markers,layers,skill:{...defaultSkill(),seconds:time},
    look:{...lookDefaults,bloom:.84,contrast:1.08,contactFade:9,highlightColor:.74}});
}
