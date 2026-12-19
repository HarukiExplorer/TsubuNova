import { readFileSync, writeFileSync, mkdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import {exportPackage,zip} from '../lib/export.mjs';
import {maxManifest} from '../lib/export-manifest.mjs';
import { parseProject } from '../web/project.mjs';
import { presets } from '../web/presets.mjs';

const inputs=process.argv.slice(2);
const engine=inputs[0]==='--engine' ? inputs.splice(0,2)[1] : 'unreal';
if(!['unreal','unity','godot'].includes(engine)) throw Error('Specify --engine unreal, unity or godot');
let options;
if(inputs[0]==='--pipeline') {
  if(engine!=='unity'||!['builtin','urp','hdrp'].includes(inputs[1]))
    throw Error('Use --engine unity --pipeline builtin, urp or hdrp');
  options={pipeline:inputs.splice(0,2)[1]};
}
const update={};
if(inputs[0]==='--levels') {inputs.shift();update.allLevels=true;}
if(inputs[0]==='--previous') {
  const file=inputs.splice(0,2)[1];
  if(!file||!statSync(file).isFile()||statSync(file).size>maxManifest) throw Error('Expected a manifest up to 128 KiB.');
  update.previous=JSON.parse(readFileSync(file,'utf8'));
}
if(inputs[0]==='--changes-only') {inputs.shift();update.changesOnly=true;}
if(inputs.some(path=>path.startsWith('--'))) throw Error('Specify --engine, --pipeline, --levels, --previous and --changes-only before project paths, in that order.');
const projects=inputs.length ? inputs.map(path=>parseProject(readFileSync(path,'utf8'))) : presets;
const dir='output';
mkdirSync(dir,{recursive:true});
const suffix=options&&options.pipeline!=='builtin'?'-'+options.pipeline.toUpperCase():'';
const file=join(dir,'TsubuNova'+(engine==='unity'?'-Unity'+suffix:engine==='godot'?'-Godot':'')+(inputs.length?'':'-Samples')+(update.allLevels?'-Levels':'')+(update.changesOnly?'-Patch':'')+'.zip');
const {files,manifest,summary}=exportPackage(projects,engine,options,update);
writeFileSync(file,zip(files));
console.log(file,manifest.effects.map(x=>x.effectId));
if(update.previous) console.log(summary);
