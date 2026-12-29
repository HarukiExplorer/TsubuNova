import {mkdirSync,readFileSync,statSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {parseArgs} from 'node:util';
import {exportPackage,planExport,zip} from '../lib/export.mjs';
import {maxManifest} from '../lib/export-manifest.mjs';
import {parseProject} from '../web/project.mjs';
import {presets} from '../web/presets.mjs';

const text={type:'string'},flag={type:'boolean'};
const {values,positionals:inputs,tokens}=parseArgs({
  options:{engine:text,pipeline:text,levels:flag,previous:text,'changes-only':flag,
    'game-audio':text,near:text,far:text,plan:flag},
  allowPositionals:true,tokens:true
});
const seen=new Set();
for(const token of tokens) {
  if(token.kind!=='option') continue;
  if(seen.has(token.name)) throw Error('Repeated --'+token.name);
  seen.add(token.name);
}

const {engine='unreal',pipeline,levels=false,previous,near,far}=values;
if(!['unreal','unity','godot','pixi3d'].includes(engine)) throw Error('Specify --engine unreal, unity, godot or pixi3d');
if(engine==='pixi3d'&&(previous!==undefined||values['changes-only']||values['game-audio']||levels))
  throw Error('Pixi3D exports are complete ZIP packages and do not use --previous, --changes-only, --levels or --game-audio.');
if(pipeline!==undefined&&(engine!=='unity'||!['builtin','urp','hdrp'].includes(pipeline)))
  throw Error('Use --engine unity --pipeline builtin, urp or hdrp');
const options=pipeline===undefined?undefined:{pipeline};
const update={allLevels:levels,changesOnly:values['changes-only']??false};
if(previous!==undefined) {
  const info=statSync(previous);
  if(!info.isFile()||info.size>maxManifest) throw Error('Expected a manifest up to 128 KiB.');
  update.previous=JSON.parse(readFileSync(previous,'utf8'));
}
const mode=values['game-audio'];
if(mode!==undefined&&!['spatial','stereo'].includes(mode)) throw Error('Use --game-audio spatial or stereo.');
if((near!==undefined||far!==undefined)&&mode!=='spatial')
  throw Error('Use --near and --far only with --game-audio spatial.');
const gameAudio=mode?{mode}:undefined;
if(near!==undefined) gameAudio.nearMeters=Number(near);
if(far!==undefined) gameAudio.farMeters=Number(far);
const projects=inputs.length?inputs.map(path=>parseProject(readFileSync(path,'utf8'))):presets;
const args=[projects,engine,options,update,{gameAudio}];

if(values.plan) {
  console.log(JSON.stringify(planExport(...args),null,2));
} else {
  const {files,manifest,summary}=exportPackage(...args);
  const suffix=[
    engine==='unity'?'Unity':engine==='godot'?'Godot':engine==='pixi3d'?'Pixi3D':'',
    pipeline&&pipeline!=='builtin'?pipeline.toUpperCase():'',
    inputs.length?'':'Samples',levels?'Levels':'',
    mode==='spatial'?'Spatial':mode==='stereo'?'Stereo':'',
    update.changesOnly?'Patch':''
  ].filter(Boolean);
  const file=join('output',['TsubuNova',...suffix].join('-')+'.zip');
  mkdirSync('output',{recursive:true});
  writeFileSync(file,zip(files,{compress:engine==='pixi3d'}));
  console.log(file,manifest.effects.map(x=>x.effectId));
  if(update.previous||gameAudio) console.log(summary);
}
