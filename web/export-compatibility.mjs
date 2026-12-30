import {cueSheet} from './score.mjs';
import {needsVolume} from './detail.mjs';
import {tr} from './i18n.mjs';

// The same checklist is returned to MCP and the CLI and shown in the
// editor. These are facts about the package, never guesses about the host.
export function compatibility({projects,engine,pipeline,base,changesOnly},audio) {
  const checks=[];
  const add=(code,values={},level='setup')=>checks.push({code,level,message:tr('compat.'+code,values)});
  const skills=projects.filter(p=>p.skill).length;
  const enabled=motion=>projects.some(p=>p.layers.some(l=>l.enabled&&l.motion===motion));
  const depth=projects.some(p=>p.look?.contactFade>0);
  const volume=projects.some(needsVolume);
  const lens=enabled('horizon');
  if(engine==='pixi3d') {
    add('pixi3d-setup');
    add('pixi3d-package',{},'info');
    if(skills) add('pixi3d-skills',{n:skills},'info');
    if(volume) add('pixi3d-volume',{},'info');
    return {target:'PixiJS 3D (pixi.js 8.24+, @pixi/3d 0.2.x)',skills,playableSkills:0,
      depth:false,lens:false,volume,checks};
  }
  const hosts={unreal:'Unreal Engine 5.8',unity:'Unity 6',godot:'Godot 4.8 .NET'};
  const target=hosts[engine]+(pipeline?' · '+(pipeline==='builtin'?'Built-in':pipeline.toUpperCase()):'');
  add(engine);
  if(changesOnly) add('patch',{},'attention');
  if(skills) add('pool-'+engine,{n:skills});
  if(audio) {
    if(!projects.some(p=>cueSheet(p).length)) add('silent',{},'attention');
    if(skills) add('audio-'+engine);
    if(skills<projects.length) add('events');
  } else if(Object.hasOwn(base?.files??{},'TsubuNova.audio.json')) add('retire',{},'attention');
  else if(skills) add('muted',{},'info');
  if(depth) add(engine==='unity'?'depth-unity':'depth');
  if(lens&&engine==='unity'&&pipeline!=='builtin') checks.push({code:'lens-'+pipeline,level:'setup',message:tr('unity.'+pipeline)});
  else if(lens) add('lens',{},'info');
  if(volume) add(engine==='godot'?'volume-godot':'volume',{},'info');
  if(enabled('blade')) add('weapon');
  if(skills) add('collision',{},'info');
  return {target,skills,depth,lens,volume,checks};
}
