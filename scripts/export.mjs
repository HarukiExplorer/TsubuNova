import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { archive } from '../lib/export.mjs';
import { parseProject } from '../web/project.mjs';
import { presets } from '../web/presets.mjs';

const inputs=process.argv.slice(2);
const engine=inputs[0]==='--engine' ? inputs.splice(0,2)[1] : 'unreal';
if(!['unreal','unity','godot'].includes(engine)) throw Error('Specify --engine unreal, unity or godot');
const projects=inputs.length ? inputs.map(path=>parseProject(readFileSync(path,'utf8'))) : presets;
const dir='output';
mkdirSync(dir,{recursive:true});
const file=join(dir,'TsubuNova'+(engine==='unity'?'-Unity':engine==='godot'?'-Godot':'')+(inputs.length?'':'-Samples')+'.zip');
writeFileSync(file,archive(projects,engine));
console.log(file,projects.map(p=>p.name));
