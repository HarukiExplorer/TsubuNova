// Optional Windows integration test for an installed Unreal Engine 5.8.
// Use only generated fixtures, a new project and the explicitly chosen engine.
import {spawnSync} from 'node:child_process';
import {copyFileSync,existsSync,mkdirSync,mkdtempSync,readFileSync,writeFileSync} from 'node:fs';
import {dirname,isAbsolute,join,resolve} from 'node:path';
import {exportPackage} from '../lib/export.mjs';
import {studyIds,studyInfo,factoryProject} from '../web/impact-studies.mjs';
import {gameCues} from '../web/timeline-range.mjs';
import {skillSample} from '../web/skill-samples.mjs';
import {materialStudy} from '../web/materials.mjs';
import {composeParts} from '../web/parts.mjs';
import {buildShot} from '../web/action.mjs';
import {lookDefaults,parseProject} from '../web/project.mjs';
import {placedBeamFixture,spatialFixture} from '../test/fixtures.mjs';

const impacts=process.argv.includes('--impacts');
const render=impacts||process.argv.includes('--render');
const views=impacts?3:1;
const root=process.env.UE_ROOT;
if(process.platform!=='win32'||!root||!isAbsolute(root))
  throw Error('On Windows, set UE_ROOT to the absolute path of the Unreal Engine 5.8 installation.');
const engine=join(root,'Engine');
const version=JSON.parse(readFileSync(join(engine,'Build','Build.version'),'utf8'));
if(version.MajorVersion!==5||version.MinorVersion!==8) throw Error('Expected Unreal Engine 5.8.');
const ubt=join(engine,'Binaries/DotNET/UnrealBuildTool/UnrealBuildTool.exe');
const editor=join(engine,'Binaries/Win64/UnrealEditor-Cmd.exe');
if(!existsSync(ubt)||!existsSync(editor)) throw Error('Missing UnrealBuildTool or editor.');

function standardClips() {
  const bloom=parseProject(readFileSync(new URL('../examples/AstralBloom.tsubunova.json',import.meta.url),'utf8'));
  const smoke=spatialFixture();
  smoke.look={...lookDefaults,...smoke.look,contactFade:8,quality:'medium'};
  smoke.duration=.8;
  const beam=placedBeamFixture();
  const clips=[bloom,smoke,beam,buildShot({element:'storm'}).project];
  clips[3].markers=[{name:'A',time:.1,cue:{id:'charge',end:.4,loop:true}},
    {name:'B',time:.5,cue:{id:'release',end:1.25,loop:false}}];
  clips.push({...composeParts([{id:'silver-fang'}],{name:'Socket sweep'}),effectId:'blade-test'});
  clips.push(materialStudy('corona'),skillSample('thunder-lance'));
  return clips;
}

const clips=impacts?studyIds.map(factoryProject):standardClips();

// Use the catalog's contact and framing, with room for the square D3D12
// capture. The fixture table is only compiled in the disposable project.
function fixtureTable() {
  const rows=impacts?clips.map(project=>{
    const {branch,portrait}=studyInfo(project.effectId);
    const cue=gameCues(project).find(c=>c.id===project.skill.routes[branch]);
    return [portrait.span/.56,portrait.focus,(cue.end-cue.start)*portrait.fraction,branch];
  }):[
    [575,120,1.4],[425,55,.41],[495,54,.85],[920,84,1.48],
    [415,0,.23],[450,0,.81],[642,48,.29]
  ];
  if(rows.length!==clips.length) throw Error('Expected one capture profile per clip.');
  return rows.map(([distance,height,time,branch])=>{
    const data=[distance,height,time];
    if(!data.every(Number.isFinite)||impacts&&!['hit','guard','ground'].includes(branch))
      throw Error('Invalid capture profile.');
    const event=impacts?'TEXT("'+branch+'")':'nullptr';
    return '{ '+data.map(v=>v.toFixed(6)+'f').join(', ')+', '+event+' },\n';
  }).join('');
}

const {files}=exportPackage(clips,'unreal',undefined,undefined,{gameAudio:{mode:'spatial'}});
const material=files.get('README.txt').toString().match(/M_TsubuNovaOptics_[0-9a-f]+/)?.[0];
if(!material) throw Error('Missing generated material name.');

mkdirSync('.build',{recursive:true});
const dir=mkdtempSync(resolve('.build/ue-test-'));
console.log('Unreal Engine 5.8.'+version.PatchVersion,'probe',dir);
const project=join(dir,'Probe.uproject');
const plugin=join(dir,'Plugins/TsubuNova/TsubuNova.uplugin');
mkdirSync(join(dir,'Content'));
mkdirSync(join(dir,'Config'));
writeFileSync(project,JSON.stringify({FileVersion:3,Plugins:[{Name:'TsubuNova',Enabled:true}]}));
writeFileSync(join(dir,'Config/DefaultEngine.ini'),'[/Script/EngineSettings.GameMapsSettings]\nEditorStartupMap=/Engine/Maps/Entry\nGameDefaultMap=/Engine/Maps/Entry\n');
if(process.argv.includes('--cook')) writeFileSync(join(dir,'Config/DefaultGame.ini'),
  '[/Script/UnrealEd.ProjectPackagingSettings]\n+DirectoriesToAlwaysCook=(Path="/Game/TsubuNova")\n');
function materialize(folder) {
  for(const [name,body] of files) {
    const path=/^Audio\/Clip[0-9]+\.wav$/.test(name)?'TsubuNova/'+name:name;
    if(!path.startsWith('TsubuNova/')) continue;
    if(!/^TsubuNova\/[a-zA-Z0-9_.\/-]+$/.test(path)||path.includes('..')) throw Error('Invalid export path.');
    const target=join(folder,'Plugins',path);
    mkdirSync(dirname(target),{recursive:true});
    writeFileSync(target,body);
  }
}
materialize(dir);
if(render) {
  const probe=join(dirname(plugin),'Source/TsubuNova/Private');
  copyFileSync(new URL('./UnrealProbe.cpp',import.meta.url),join(probe,'Probe.cpp'));
  writeFileSync(join(probe,'ProbeViews.inl'),fixtureTable());
}

function run(file,args,log,timeout=360000) {
  const result=spawnSync(file,args,{cwd:dir,timeout,windowsHide:true,stdio:'inherit'});
  if(result.error) throw result.error;
  if(result.status!==0) throw Error('Unreal process failed. Check '+log);
  return readFileSync(log,'utf8');
}
const build=join(dir,'Build.log');
run(ubt,['UnrealEditor','Win64','Development','-Project='+project,'-plugin='+plugin,
  '-log='+build,'-NoHotReload','-NoUBTMakefiles','-NoUBA','-NoXGE','-MaxParallelActions=4'],build);
for(const module of ['TsubuNova','TsubuNovaEditor'])
  if(!existsSync(join(dirname(plugin),'Binaries/Win64/UnrealEditor-'+module+'.dll')))
    throw Error('Missing '+module+' DLL.');

function install(name) {
  const log=join(dir,name+'.log');
  const text=run(editor,[project,'-NullRHI','-NoSound','-NoSplash','-NoLiveCoding','-Unattended',
    '-NoSourceControl','-NoAnalytics','-NoCrashDialog','-NoEngineAnalytics','-DDC=NoShared','-Culture=en',
    '-Seconds=15','-NoP4','-RenderOffscreen','-AbsLog='+log,'-ExecCmds=TsubuNova.InstallMaterial,QUIT_EDITOR'],log);
  if(/Fatal error:|LogTemp: Error: TsubuNova:|Ensure condition failed|LogWindows: Error:/.test(text)||
     !text.includes('LogExit: Editor shut down')) throw Error('Editor failed. Check '+log);
  return text;
}
const asset=join(dir,'Content/TsubuNova',material+'.uasset');
if(!install('Install').includes('TsubuNova: saved ')||!existsSync(asset))
  throw Error('The material was not saved.');
const original=readFileSync(asset);
if(!original.length||!install('Reload').includes('already exists, left unchanged.')||
   !original.equals(readFileSync(asset))) throw Error('Reload changed the material.');
console.log('Verified Win64 editor and runtime modules, creation and non-destructive reload of',material);

if(render) {
  const log=join(dir,'Render.log');
  const text=run(editor,[project,'/Engine/Maps/Entry','-game','-d3d12','-windowed','-ForceRes',
    '-ResX=640','-ResY=360','-NoSound','-NoSplash','-NoLiveCoding','-Unattended','-NoP4',
    '-NoSourceControl','-NoAnalytics','-NoCrashDialog','-NoEngineAnalytics','-DDC=NoShared',
    '-Culture=en','-Seconds=180','-RenderOffscreen','-AbsLog='+log,'-ExecCmds=TsubuNova.Probe'],log,900000);
  const frames=[...text.matchAll(/TSUBUNOVA_FRAME (\d+) vertices (\d+) lit (\d+) cyan (\d+)/g)];
  if(/Fatal error:|Failed to compile|Ensure condition failed|Log(?:Windows|ShaderCompilers|Material|Temp): Error:/.test(text)||
     frames.length!==clips.length*views||(text.match(/TSUBUNOVA_SKILL_OK/g)||[]).length!==(impacts?frames.length:1)||
     !text.includes('TSUBUNOVA_POOL_OK')||!text.includes('TSUBUNOVA_FRAMES_DONE')) throw Error('Render failed. Check '+log);
  const captured=[];
  for(const [i,match] of frames.entries()) {
    const [,index,vertices,lit,cyan]=match.map(Number);
    const clip=clips[Math.floor(i/views)],path=join(dir,'Clip'+i+'.png');
    if(index!==i||vertices<4||lit<256||lit>=448*448*.95||!impacts&&i===1&&cyan>16||!existsSync(path))
      throw Error('Unexpected output for '+clip.name+'. Check '+log);
    if(i%views===0) captured.length=0;
    const image=readFileSync(path);
    if(!image.length||captured.some(other=>other.equals(image))) throw Error('Empty or repeated view for '+clip.name);
    captured.push(image);
    console.log(clip.name,vertices,'vertices,',lit,'visible pixels,',cyan,'blue pixels');
  }
  console.log(impacts?'Verified three D3D12 views per impact and pooled skill playback in':
    'Verified D3D12 frames, moving blade sockets, skill signals, pooled voices and Cast controls in',dir);
}

// Emulate a game that spawns the actor without a placed reference. Use
// loose cooked files so the check does not depend on a Zen storage layout.
if(process.argv.includes('--cook')) {
  const log=join(dir,'CookWin.log');
  const text=run(editor,[project,'-run=cook','-TargetPlatform=Windows','-Map=/Engine/Maps/Entry',
    '-CookCultures=en','-SkipZenStore','-NoSound','-NoSplash','-Unattended','-NoP4','-NoLiveCoding',
    '-NoCrashDialog','-NoAnalytics','-NoEngineAnalytics','-NoSourceControl','-DDC=NoShared','-Culture=en',
    '-NullRHI','-AbsLog='+log],log,1800000);
  const cooked=join(dir,'Saved/Cooked/Windows/Probe');
  const base=join(cooked,'Content/TsubuNova',material);
  if(/Fatal error:|Failed to compile|Ensure condition failed|Log\w+: Error:/.test(text)||
     !readFileSync(join(cooked,'AssetRegistry.bin')).includes('/Game/TsubuNova/'+material)||
     !existsSync(base+'.uasset')||!readFileSync(base+'.uasset').length)
    throw Error('Missing or invalid cooked material. Check '+log);
  console.log('Verified the generated material in the Windows cook:',material);
}

// Compile a shipping consumer without the editor, Live Link or the render probe.
function shipping() {
  const folder=join(dir,'ShippingHost');
  const source=join(folder,'Source');
  const module=join(source,'NovaClient');
  const host=join(folder,'NovaClient.uproject');
  mkdirSync(module,{recursive:true});
  mkdirSync(join(folder,'Content'));
  writeFileSync(host,JSON.stringify({FileVersion:3,Modules:[{Name:'NovaClient',Type:'Runtime'}],
    Plugins:[{Name:'TsubuNova',Enabled:true}]}));
  writeFileSync(join(source,'NovaClient.Target.cs'),`using UnrealBuildTool;
public class NovaClientTarget : TargetRules {
    public NovaClientTarget(TargetInfo target) : base(target) {
        Type = TargetType.Game;
        DefaultBuildSettings = BuildSettingsVersion.V7;
        IncludeOrderVersion = EngineIncludeOrderVersion.Unreal5_8;
        ExtraModuleNames.Add("NovaClient");
    }
}
`);
  writeFileSync(join(module,'NovaClient.Build.cs'),`using UnrealBuildTool;
public class NovaClient : ModuleRules {
    public NovaClient(ReadOnlyTargetRules target) : base(target) {
        PCHUsage = PCHUsageMode.UseExplicitOrSharedPCHs;
        PrivateDependencyModuleNames.AddRange(new[] { "Core", "CoreUObject", "Engine", "TsubuNova" });
    }
}
`);
  writeFileSync(join(module,'NovaClient.cpp'),`#include "CoreMinimal.h"
#include "TsubuNovaEffectActor.h"
#include "TsubuNovaSkillPool.h"
#include "Modules/ModuleManager.h"
IMPLEMENT_PRIMARY_GAME_MODULE(FDefaultGameModuleImpl, NovaClient, "NovaClient");
static_assert(!WITH_EDITOR, "Expected a shipping game");
void TestPool(ATsubuNovaSkillPool& Pool)
{
    Pool.PlayExample(FVector::ZeroVector, FVector(240,0,0), ETsubuNovaContact::Guard);
}
void PlayDemo(ATsubuNovaEffectActor& Actor)
{
    Actor.SetRadius(1.5f);
    Actor.SetTargetLocation(FVector(0.0, 500.0, 0.0));
    Actor.SetWeaponEndpoints(FVector::ZeroVector, FVector(0.0, 0.0, 60.0));
    Actor.ClearWeaponEndpoints();
    Actor.Play();
}
`);
  materialize(folder);
  const log=join(dir,'Shipping.log');
  run(ubt,['NovaClient','Win64','Shipping','-Project='+host,'-log='+log,'-NoHotReload',
    '-NoUBTMakefiles','-NoUBA','-NoXGE','-MaxParallelActions=4'],log,900000);
  const base=join(folder,'Binaries/Win64/NovaClient-Win64-Shipping');
  const receipt=JSON.parse(readFileSync(base+'.target','utf8'));
  const assets=receipt.RuntimeDependencies.filter(row=>row.Type==='UFS').map(row=>row.Path.replaceAll('\\','/'));
  const tracks=assets.filter(path=>path.includes('/TsubuNova/Audio/'));
  const skills=clips.flatMap((clip,i)=>clip.skill?[i]:[]);
  const volumes=[...files.keys()].filter(path=>/^TsubuNova\/Bakes\/Volume\d+\.bytes$/.test(path));
  if(tracks.length!==skills.length||skills.length!==(impacts?10:1)||!existsSync(base+'.exe')||
     receipt.Configuration!=='Shipping'||receipt.TargetType!=='Game'||
     !skills.every(i=>tracks.some(path=>path.endsWith('/TsubuNova/Audio/Clip'+i+'.wav')))||
     !(impacts?volumes.length:volumes.includes('TsubuNova/Bakes/Volume1.bytes'))||
     !volumes.every(file=>assets.some(path=>path.endsWith('/'+file))))
    throw Error('Expected a Shipping game with volume and skill audio dependencies. Check '+log);
  console.log('Verified the Win64 Shipping executable and',volumes.length,'volumes and',tracks.length,'skill audio entries.');
}

if(process.argv.includes('--shipping')) shipping();
