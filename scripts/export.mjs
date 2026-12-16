import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { archive } from '../lib/export.mjs';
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
const projects=inputs.length ? inputs.map(path=>parseProject(readFileSync(path,'utf8'))) : presets;
const dir='output';
mkdirSync(dir,{recursive:true});
const suffix=options&&options.pipeline!=='builtin'?'-'+options.pipeline.toUpperCase():'';
const file=join(dir,'TsubuNova'+(engine==='unity'?'-Unity'+suffix:engine==='godot'?'-Godot':'')+(inputs.length?'':'-Samples')+'.zip');
writeFileSync(file,archive(projects,engine,options));
console.log(file,projects.map(p=>p.name));
