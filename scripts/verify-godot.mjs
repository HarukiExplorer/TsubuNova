// Optional integration test. GODOT_DOTNET points to the .NET Godot executable.
import {spawnSync} from 'node:child_process';
import {copyFileSync,existsSync,mkdirSync,mkdtempSync,readFileSync,writeFileSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {buildShot} from '../web/action.mjs';
import {composeParts} from '../web/parts.mjs';
import {placedBeamFixture,colliderFixture,godotSkillFixtures,modelFixtures,textureFixture} from '../test/fixtures.mjs';
import {materialNames,materialStudy} from '../web/materials.mjs';
import {exportPackage} from '../lib/export.mjs';
import {liveFrame,liveKey,liveName,receiptName,receiptBytes} from '../web/live.mjs';
import {lookDefaults,parseProject} from '../web/project.mjs';
import {makeLayer,presets} from '../web/presets.mjs';

const engine=process.env.GODOT_DOTNET||'godot';
const render=process.argv.includes('--render');
const examples=['AstralBloom','Stone','AzureHelix','MoonGarden','AuroraWeave'].map(name=>
  parseProject(readFileSync(new URL('../examples/'+name+'.tsubunova.json',import.meta.url),'utf8')));
// Exercise scene-depth reads on the exported shader, with no change to
// default projects or materials that were authored without contact fading.
examples[1].look={...lookDefaults,...examples[1].look,contactFade:8};
const gas={...examples[2],name:'Gas',duration:1,focus:15,span:145,look:lookDefaults,
  layers:[makeLayer('Cloud','volume','#ffef9b','#d54b18',{count:600,life:1,shape:'spark',radius:0,height:20,size:26})]};
const lens={...gas,name:'Glass',layers:[makeLayer('Lens','horizon','#ff9236','#7a48ef',
  {count:1,life:1,radius:40,size:48,height:0,offset:15})]};
mkdirSync('.build',{recursive:true});
const dir=mkdtempSync(resolve('.build/godot-test-'));
console.log('Godot test directory',dir);
const depthTest={...gas,name:'Depth fade',effectId:'depth-test',focus:0,look:{...lookDefaults,contactFade:12},
  layers:[makeLayer('Flash','burst','#ffcc88','#ff9955',{count:6,life:1,shape:'spark',size:16,glow:.45,
    trail:0,radius:0,height:0,spread:0,turns:0,gravity:0,offset:0})]};
const clips=[...examples,gas,lens,depthTest,...presets,...modelFixtures(),textureFixture(),colliderFixture(),
  {...composeParts([{id:'silver-fang'}],{name:'Socket sweep'}),effectId:'blade-test'},
  {...placedBeamFixture(),effectId:'helix-beam'},
  {...buildShot({element:'storm'}).project,effectId:'storm-bolt',markers:[{name:'A',time:.1,cue:{id:'charge',end:.4,loop:true}},
  {name:'B',time:.5,cue:{id:'release',end:1.25,loop:false}}]},{...presets[0],name:'Distance test',lod:{start:1,end:3}}];
// The combined gallery can exceed the runtime limit of 32 shader slots.
if(process.argv.includes('--materials')) {
  clips.length=0;
  for(const id of materialNames) clips.push(materialStudy(id),materialStudy(id,'rock'));
}
const allLevels=process.argv.includes('--levels');
const impacts=process.argv.includes('--impacts'),skills=impacts||process.argv.includes('--skills');
if([allLevels,impacts,process.argv.includes('--skills'),process.argv.includes('--materials')].filter(Boolean).length>1)
  throw Error('Choose one Godot fixture set.');
if(skills) {
  clips.length=0;
  clips.push(...godotSkillFixtures(impacts));
}
const gameAudio=process.argv.includes('--materials')?undefined:{mode:allLevels?'stereo':'spatial'};
const {files}=exportPackage(allLevels?[presets[0]]:clips,'godot',undefined,{allLevels},{gameAudio});
const count=allLevels?5:clips.length;
for(const [file,bytes] of files) {
  const target=join(dir,file);
  mkdirSync(dirname(target),{recursive:true});
  writeFileSync(target,bytes);
}
const first=parseProject(files.get('Projects/0.tsubunova.json').toString());
const moved=structuredClone(first);
for(const layer of moved.layers) layer.offset+=25;
const key=await liveKey(first);
const packet=liveFrame(moved,key,{time:.375,request:Uint8Array.of(1,3,4,7,2,2,0,4)});
writeFileSync(join(dir,liveName),packet);
writeFileSync(join(dir,receiptName),receiptBytes(key));
copyFileSync(new URL('./GodotProbe.cs',import.meta.url),join(dir,'GodotProbe.cs'));
writeFileSync(join(dir,'Probe.tscn'),`[gd_scene load_steps=2 format=3]

[ext_resource type="Script" path="res://GodotProbe.cs" id="1"]

[node name="Probe" type="Node3D"]
script = ExtResource("1")
`);
// An official standalone .NET distribution includes all required Godot packages.
const packages=join(dirname(resolve(engine)),'GodotSharp','Tools','nupkgs');
if(existsSync(packages)) {
  const source=packages.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;');
  writeFileSync(join(dir,'NuGet.Config'),'<configuration><packageSources><clear/><add key="Godot" value="'+source+'"/></packageSources></configuration>');
}
function run(command,args) {
  const result=spawnSync(command,args,{cwd:dir,encoding:'utf8',timeout:120000,windowsHide:true});
  if(result.error) throw result.error;
  const log=result.stdout+result.stderr;
  console.log(log.trim());
  if(result.status!==0||/ERROR:|SHADER ERROR|SCRIPT ERROR/.test(log)) throw Error('Godot verification failed');
  return log;
}
run('dotnet',['build','--nologo','--verbosity','quiet']);
const options=['--path',dir,'--audio-driver','Dummy','--log-file',join(dir,'runtime.log')];
run(engine,[...options,'--headless','--quit-after','5']);
const check=run(engine,[...options,...(render?[]:['--headless']),'--quit-after','500','res://Probe.tscn']);
if(!readFileSync(join(dir,receiptName)).equals(Buffer.from(receiptBytes(key,packet))))
  throw Error('The game did not acknowledge the current Live Link request.');
if(render&&!skills&&!allLevels&&!process.argv.includes('--materials')&&(check.match(/Petal coverage /g)??[]).length!==3)
  throw Error('Missing a Sakura Drift coverage check.');
if(render&&!skills&&!allLevels&&!process.argv.includes('--materials')&&!check.includes('Verified opaque contact'))
  throw Error('The contact probe did not run.');
if(skills&&!check.includes('Verified GDScript, pooled contacts, reuse and 74400-frame game sound.'))
  throw Error('The GDScript skill pool did not run.');
if(skills&&!check.includes('Verified 10 playable skills')) throw Error('Missing skill checks.');
if(gameAudio&&!check.includes('Verified game sound on '+count+' clips'))
  throw Error('The game sound probe did not run.');
if(!check.includes('TSUBUNOVA_VERIFIED '+count+' clips')) throw Error('The scene did not finish verification');
