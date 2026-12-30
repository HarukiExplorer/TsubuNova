import {compatibility} from '../web/export-compatibility.mjs';
import {playbackTable,cppCueMap,managedCueMap} from './skill-kit.mjs';
import {audioPlan,addGameSound} from './game-audio.mjs';
import {exportCosts,bakeLimit} from '../web/export-cost.mjs';
import {volumeKey,meshKey,opticsKey} from './export-memo.mjs';
import {finishExport,identities,planUpdate} from './export-manifest.mjs';
import {colliderData} from '../web/colliders.mjs';
import {signals} from '../web/skill.mjs';
import {gameCues} from '../web/timeline-range.mjs';
import {castLayout,castRig,castImpact} from '../web/cast.mjs';
export {castRig,castImpact};
import {addLiveFiles} from './live.mjs';
import {readTexture} from '../web/texture.mjs';
import {optics as glslOptics} from '../web/optics.mjs';
import {tr} from '../web/i18n.mjs';
import {bakeVolume,needsVolume} from './bake.mjs';
import {unityPipeline,unityAsset} from './unity.mjs';
import { readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { createHash } from 'node:crypto';
import { shaderPlan,shaderKey,injectShaders } from '../web/shader.mjs';
import { buildNativeSurfaceShaders } from './pixi3d-shader.mjs';
import { crc32,deflateRawSync } from 'node:zlib';
import { rockOBJ } from '../web/mesh.mjs';
import { createKernel } from '../web/renderer.mjs';
import {poseValues} from '../web/pose.mjs';
import {timeline,keyArgs,travelValues} from '../web/timing.mjs';
import {lightValues} from '../web/lighting.mjs';
import {forceValues} from '../web/forces.mjs';
import {readMesh} from '../web/geometry.mjs';
import { fields,validate,serializeProject } from '../web/project.mjs';

const root = new URL('../unreal/TsubuNova/',import.meta.url);
const files=[
  'Source/TsubuNova/Public/TsubuNovaSkillPool.h','Source/TsubuNova/Private/TsubuNovaSkillPool.cpp',
  'Source/TsubuNova/Private/TsubuNovaSkillAudio.h',
  'TsubuNova.uplugin','Source/TsubuNova/TsubuNova.Build.cs',
  'Source/TsubuNova/Public/TsubuNovaBake.h','Source/TsubuNova/Public/TsubuNovaCore.h','Source/TsubuNova/Public/TsubuNovaSpatial.h','Source/TsubuNova/Public/TsubuNovaEffectActor.h',
  'Source/TsubuNova/Private/TsubuNovaEffectActor.cpp','Source/TsubuNovaEditor/TsubuNovaEditor.Build.cs',
  'Source/TsubuNovaEditor/Private/TsubuNovaEditor.cpp','Source/TsubuNovaEditor/Private/TsubuNovaOptics.inl','Source/TsubuNovaEditor/Private/TsubuNovaSlice.inl'
];

function flowValues({tiles,u,v,ripple,mirror}) {
  return [tiles,u,v,literal(ripple),mirror].join(', ');
}
function literal(n) {
  // Only finite, validated numbers enter the translation unit. Round to the Wasm ABI.
  const f=Math.fround(n);
  let s=String(f);
  for(let i=1;i<=9;i++) {
    const shorter=String(Number(f.toPrecision(i)));
    if(Math.fround(Number(shorter))===f) {s=shorter;break;}
  }
  return s+(/[.e]/i.test(s)?'f':'.0f');
}
function validateClips(projects) {
  if(!Array.isArray(projects)||!projects.length || projects.length>64) throw Error(tr('render.projects'));
  for(const p of projects) {
    validate(p);
    if(!p.layers.some(l=>l.enabled)) throw Error(tr('render.visible'));
  }
}
// The last field is the integer surface profile in both runtime structs.
function meshLights(p,l) {
  return p.look?.rig&&['rock','debris'].includes(l.motion)?lightValues(p.look.rig).map(literal).join(', '):'';
}
function layerValues(values) {
  return [...values.slice(0,-1).map(literal),String(values.at(-1))];
}
function keyData(k) {
  const [channel,t,v,e]=keyArgs(k);
  return [channel,literal(t),literal(v),e].join(', ');
}
// Emit only decoded, validated numbers. Split rows for compiler line limits.
function meshValues(values,format) {
  const rows=[];
  for(let i=0;i<values.length;i+=24)
    rows.push('    '+Array.from(values.subarray(i,i+24),format).join(', '));
  return '{\n'+rows.join(',\n')+'\n}';
}
function skillSettings(p,managed) {
  if(!p.skill) return [];
  const {seconds,intensity,radius,volume,routes}=p.skill;
  const values=[seconds,intensity,radius,volume].map(literal).join(', ');
  const cues=gameCues(p);
  const links=signals.map(key=>cues.findIndex(c=>c.id===routes[key]));
  if(links.includes(-1)) throw Error('Unbound skill event.');
  const ids=links.join(', ');
  return [managed?'new SkillBinding('+values+', '+ids+')':'SkillBinding{'+values+', {'+ids+'}}'];
}
function clipSettings(p,events,managed=false) {
  const rig=castLayout(p);
  return [!!needsVolume(p),literal(p.look?.turbulence??1),literal(p.lod?.start??0),
    literal(p.lod?.end??0),literal(p.focus),!!rig,castImpact(p),literal(p.look?.contactFade??0),
    ...(rig?[rig.core,rig.anchors,rig.trails]:events?[-1,0,0]:[]),...(events?[events]:[]),...skillSettings(p,managed)].join(', ');
}
// Keep generated translation units free of interpolated user text.
const codes=id=>Array.from(id,c=>c.charCodeAt(0));
function cppLookup(projects) {
  return [
    'inline constexpr char EffectIds[][49] = {',
    ...identities(projects).map(row=>'    {' + codes(row.effectId).join(',') + ',0},'),
    '};',
    'inline constexpr int FindEffectIndex(const char* Id) {',
    '    if (!Id) return -1;',
    '    for (int i = 0; i < ClipCount; ++i) {',
    '        const char* Key = EffectIds[i];',
    '        int j = 0;',
    '        while (Key[j] && Key[j] == Id[j]) ++j;',
    '        if (!Key[j] && !Id[j]) return i;',
    '    }',
    '    return -1;',
    '}'
  ];
}
function managedLookup(projects) {
  return [
    '        private static readonly string[] EffectIds = {',
    ...identities(projects).map(row=>'            new string(new char[] {'+
      codes(row.effectId).map(n=>'(char)'+n).join(',')+'}),'),
    '        };',
    '        public static int FindEffectIndex(string id) { return System.Array.IndexOf(EffectIds, id); }'
  ];
}
export function library(projects) {
  validateClips(projects);
  const {slots}=shaderPlan(projects);
  const layers=[], clips=[];
  projects.forEach((p,i)=>{
    const events=gameCues(p);
    if(events.length) layers.push('inline constexpr GameCue Events'+i+'[] = {\n'+events.map(c=>
      '    {{'+codes(c.id).join(',')+',0}, '+literal(c.start)+', '+literal(c.end)+', '+c.loop+'}').join(',\n')+'\n};');
    const layersForClip = timeline(p.layers);
    const list=layersForClip.map((l,j)=>{
      const name='Keys'+i+'_'+j;
      if(l.keys?.length) layers.push('inline constexpr Key '+name+'[] = {'+
        l.keys.map(k=>'{'+keyData(k)+'}').join(', ')+'};');
      const [motion,style,count,...values]=fields(l,slots.get(shaderKey(l)),p.look);
      const a=layerValues(values);
      const rig=meshLights(p,l);
      let mesh='';
      if(l.mesh) {
        const {xyz,ids,points,faces}=readMesh(l.mesh);
        const key='Mesh'+i+'_'+j;
        layers.push('inline constexpr float '+key+'XYZ[] = '+meshValues(xyz,literal)+';',
          'inline constexpr int '+key+'IDs[] = '+meshValues(ids,String)+';');
        mesh=', 1.f, 1.f, '+key+'XYZ, '+key+'IDs, '+points+', '+faces;
      }
      if(l.texture) {
        const key='Image'+i+'_'+j;
        layers.push('inline constexpr unsigned char '+key+'[] = '+meshValues(readTexture(l.texture),String)+';');
        mesh=', 1.f, 1.f, nullptr, nullptr, 0, 0, '+key;
      }
      if(l.travel) {
        const v=travelValues(l.travel).map(literal);
        if(!mesh) mesh=', 1.f, 1.f, nullptr, nullptr, 0, 0, nullptr';
        mesh+=', Travel{true, {'+v.slice(0,3).join(', ')+'}, {'+v.slice(3,6).join(', ')+'}, '+v[6]+
          ', false, {'+v.slice(7,10).join(', ')+'}, {'+v.slice(10).join(', ')+'}}';
      }
      if(l.pose) {
        if(!mesh) mesh=', 1.f, 1.f, nullptr, nullptr, 0, 0';
        if(!l.texture&&!l.travel) mesh+=', nullptr';
        if(!l.travel) mesh+=', Travel{}';
        const v=poseValues(l.pose).map(literal);
        const xyz=i=>'{'+v.slice(i,i+3).join(', ')+'}';
        mesh+=', LayerPose{true, '+[xyz(0),v[3],xyz(4),xyz(7),xyz(10)].join(', ')+'}';
      }
      if(l.flow) {
        if(!l.pose) mesh+=l.travel?', LayerPose{}':', Travel{}, LayerPose{}';
        mesh+=', TextureFlow{'+flowValues(l.flow)+'}';
      }
      const keys=l.keys?.length?', '+name+', '+l.keys.length:l.physics||rig||mesh?', nullptr, 0':'';
      let collider='';
      if(l.physics?.collider) {
        const key='Collider'+i+'_'+j,data=colliderData(l.physics.collider);
        layers.push('inline constexpr float '+key+'[] = '+meshValues(data,literal)+';');
        collider=', '+key+', '+data.length;
      }
      const forces=l.physics?', ForceField{'+forceValues(l.physics).map(literal).join(', ')+collider+'}':rig||mesh?', ForceField{}':'';
      return '    {Motion('+motion+'), Shape('+style+'), '+count+', {'+a.slice(0,3).join(', ')+
        '}, {'+a.slice(3,6).join(', ')+'}, '+a.slice(6).join(', ')+keys+forces+(rig||mesh?', LightRig{'+rig+'}':'')+mesh+'}';
    });
    layers.push('inline constexpr Layer Layers'+i+'[] = {\n'+list.join(',\n')+'\n};');
    clips.push('    {Layers'+i+', '+layersForClip.length+', '+p.seed+'u, '+literal(p.duration)+', '+p.loop+', '+clipSettings(p,events.length?'Events'+i+', '+events.length:null)+'}');
  });
  return [
    '#pragma once','#include "TsubuNovaCore.h"','namespace TsubuNova {',
    'struct GameCue { char Id[49]; float Start, End; bool Loop; };',
    'struct Clip { const Layer* Layers; int LayerCount; unsigned Seed; float Duration; bool Loop; bool Baked; float Turbulence; float LodStart,LodEnd,Focus; bool Cast,Impact; float ContactFadeCm;',
    '    int Projectile=-1,Anchors=0,Trails=0;',
    '    const GameCue* Events=nullptr; int EventCount=0;',
    '    SkillBinding Skill{};',
    '    const GameCue* EnterSkill(SkillState& State,const char* Signal,float Held=0.f) const {',
    '        const int Index=Skill.Enter(State,Signal,Held,EventCount);',
    '        return Index<0?nullptr:Events+Index;',
    '    }',
    '    constexpr const GameCue* FindEvent(const char* Id) const {',
    '        if (!Id) return nullptr;',
    '        for (int i=0;i<EventCount;++i) {',
    '            const char* Key=Events[i].Id;',
    '            int j=0;',
    '            while (Key[j] && Key[j]==Id[j]) ++j;',
    '            if (!Key[j] && !Id[j]) return Events+i;',
    '        }',
    '        return nullptr;',
    '    }',
    '    CastBinding Binding(int I) const {',
    '        if (!Cast || I<0 || I>=LayerCount) return CastBinding::Fixed;',
    '        if (I==Projectile) return CastBinding::Projectile;',
    '        if (Anchors & (1<<I)) return CastBinding::Origin;',
    '        return Trails & (1<<I) ? CastBinding::Trail : CastBinding::Fixed;',
    '    }',
    '    float EventTime(bool Hit) const {',
    '        if (!Cast || Projectile < 0 || Projectile >= LayerCount || (Hit && !Impact)) return -1.f;',
    '        const float At = Layers[Projectile].Delay + (Hit ? Layers[Projectile].Life : 0.f);',
    '        return At >= 0.f && At < Duration ? At : -1.f;',
    '    }',
    '    float DistanceLod(float meters) const {return LodEnd>LodStart&&meters>LodStart?Clamp01((meters-LodStart)/(LodEnd-LodStart)):0.f;}',
    '};',
    ...layers,'inline constexpr Clip Library[] = {',clips.join(',\n'),'};',
    'inline constexpr int ClipCount = '+projects.length+';',...cppLookup(projects),'}', ''
  ].join('\n');
}

export function unityLibrary(projects) {
  validateClips(projects);
  const {slots}=shaderPlan(projects);
  const clips=projects.map(p=>{
    const items=timeline(p.layers).map(l=>{
      const [path,shape,count,...values]=fields(l,slots.get(shaderKey(l)),p.look);
      const extra=l.keys?.length?', new Key[] {'+l.keys.map(k=>'new Key('+keyData(k)+')').join(', ')+'}':'';
      const rig=meshLights(p,l);
      const collider=l.physics?.collider?', new float[] '+meshValues(colliderData(l.physics.collider),literal):'';
      const forces=l.physics?(extra?'':', null')+', new ForceField('+forceValues(l.physics).map(literal).join(', ')+collider+')':'';
      let mesh='';
      if(l.mesh) {
        const {xyz,ids}=readMesh(l.mesh);
        mesh=', meshPoints: new float[] '+meshValues(xyz,literal)+', meshIndices: new int[] '+meshValues(ids,String);
      }
      if(l.texture) mesh=', texture: new byte[] '+meshValues(readTexture(l.texture),String);
      if(l.travel) mesh+=', route: new Travel('+travelValues(l.travel).map(literal).join(', ')+')';
      if(l.pose) mesh+=', pose: new LayerPose('+poseValues(l.pose).map(literal).join(', ')+')';
      if(l.flow) mesh+=', flow: new TextureFlow('+flowValues(l.flow)+')';
      return '                new Layer('+[path,shape,count,...layerValues(values)].join(', ')+extra+forces+(rig?', lights: new LightRig('+rig+')':'')+mesh+')';
    });
    const events=gameCues(p);
    const table=events.length?'new GameCue[] {'+events.map(c=>
      'new GameCue(new string(new char[] {'+codes(c.id).map(n=>'(char)'+n).join(',')+'}), '+
      literal(c.start)+', '+literal(c.end)+', '+c.loop+')').join(', ')+'}':null;
    return '            new Clip('+p.seed+'u, '+literal(p.duration)+', '+p.loop+', new Layer[] {\n'+
      items.join(',\n')+'\n            }, '+clipSettings(p,table,true)+')';
  });
  return ['namespace TsubuNova','{','    internal static class Library','    {',
    ...managedLookup(projects),
    '        public static readonly Clip[] Clips = new Clip[] {',clips.join(',\n'),'        };','    }','}',''].join('\n');
}
// The managed simulation has no engine dependencies. Both C# targets
// ship the same typed clip data, 3D simulation and volume decoder.
const managedFiles=['TsubuNovaSkillRuntime.cs','TsubuNovaSimulation.cs','TsubuNovaSpatial.cs','TsubuNovaBake.cs'];
function surfaces(source,programs,gl,memo) {
  if(!memo||!programs.length) return injectShaders(source,programs,gl);
  return memo.get(opticsKey(source,programs,gl),()=>Buffer.from(injectShaders(source,programs,gl))).toString('utf8');
}
function addControllers(data,prefix,projects,audio) {
  const table=playbackTable(projects,audio?.metadata);
  data.set(prefix+'TsubuNovaCueMap.cs',Buffer.from(managedCueMap(table)));
}
function godotEntries(data,projects,programs,memo,audio) {
  const prefix='addons/tsubunova/';
  const template=f=>readFileSync(new URL('../godot/'+f,import.meta.url),'utf8').replaceAll('\r','');
  for(const f of ['project.godot.in','TsubuNovaPreview.csproj.in','Preview.cs','PreviewMix.cs','Preview.tscn','SkillArena.gd','SkillArena.tscn']) {
    data.set(f.replace(/\.in$/,''),Buffer.from(template(f)));
  }
  addControllers(data,prefix,projects,audio);
  for(const f of ['TsubuNovaEffect.cs','TsubuNovaEffect.tscn','TsubuNovaSkillPool.cs','GameWave.cs']) data.set(prefix+f,Buffer.from(template(f)));
  for(const f of managedFiles) data.set(prefix+f,readFileSync(new URL('../unity/'+f,import.meta.url)));
  data.set(prefix+'TsubuNovaLibrary.cs',Buffer.from(unityLibrary(projects)));
  const values=k=>projects.map(p=>literal(p[k])).join(', ');
  const mix=audio?.metadata;
  data.set('Framing.cs',Buffer.from([
    'internal static class Framing','{',
    '    public static readonly int AudioChannels = '+(mix?.channels??0)+';',
    '    public static readonly bool SharedMix = '+(!!audio&&audio.summary.files===1)+';',
    '    public static readonly float NearMeters = '+literal(mix?.spatial?.nearMeters??1)+';',
    '    public static readonly float FarMeters = '+literal(mix?.spatial?.farMeters??30)+';',
    '    public static readonly float[] Focus = { '+values('focus')+' };',
    '    public static readonly float[] Span = { '+values('span')+' };','}',''
  ].join('\n')));
  // Avoid a screen copy for effects that don't need scene refraction.
  const lens=projects.some(p=>p.layers.some(l=>l.enabled&&l.motion==='horizon'));
  const depth=projects.some(p=>p.look?.contactFade>0);
  const surface=surfaces(glslOptics,programs,true,memo);
  const shader=template('TsubuNova.gdshader.in').replace('// GENERATED SURFACES',()=>surface);
  data.set(prefix+'TsubuNova.gdshader',Buffer.from((lens?'#define TSUBUNOVA_REFRACTION\n':'')+(depth?'#define TSUBUNOVA_DEPTH\n':'')+shader));
}

// Browser ES modules needed by the exported Pixi3D runtimes, discovered from
// the relative import graph so future web module changes stay in sync.
export function webModuleClosure() {
  const root=new URL('../web/',import.meta.url);
  const seen=new Set(),queue=['renderer.mjs','optics.mjs'];
  while(queue.length) {
    const rel=queue.shift();
    if(seen.has(rel)) continue;
    seen.add(rel);
    const src=readFileSync(new URL(rel,root),'utf8');
    for(const m of src.matchAll(/from\s+['"](\.[^'"]+)['"]|import\s*\(\s*['"](\.[^'"]+)['"]/g)) {
      const spec=m[1]||m[2];
      const next=posix.normalize(posix.join(posix.dirname(rel),spec));
      // Archive entries are named after these paths, so they must stay inside web/.
      if(next==='..'||next.startsWith('../')||posix.isAbsolute(next)) throw Error('web/'+rel+' imports outside web/: '+spec);
      queue.push(next);
    }
  }
  return [...seen].sort();
}

// Data-only asset library: project JSON and precompiled GLSL/WGSL surface
// shaders. Runtime code and WASM kernels are deployed once by the host app.
export function buildPixi3DLibraryData(projects,ids=projects.map(p=>p.name)) {
  const surfaceShaders=[],surfaceKeys=new Map();
  const effects=projects.map((project,i)=>{
    const sp=shaderPlan([project]);
    const key=JSON.stringify(sp.programs);
    let surfaceIndex=surfaceKeys.get(key);
    if(surfaceIndex===undefined) {
      surfaceIndex=surfaceShaders.length;
      surfaceKeys.set(key,surfaceIndex);
      surfaceShaders.push(buildNativeSurfaceShaders(sp.programs));
    }
    const effectId=ids[i];
    return {id:effectId,effectId,name:project.name,duration:project.duration,surface:surfaceIndex,project};
  });
  return {format:'tsubunova.pixi3d/1',effects,surfaceShaders};
}

export function pixi3dRuntimeEntries(data) {
  const readPkg=rel=>readFileSync(new URL(rel,import.meta.url));
  for(const rel of webModuleClosure())
    data.set('runtime/web/'+rel,readPkg('../web/'+rel));
  data.set('runtime/web/offscreen.mjs',readPkg('../pixi3d/offscreen.mjs'));
  data.set('runtime/lib/pixi3d-shader.mjs',readPkg('./pixi3d-shader.mjs'));
  for(const wasm of ['tsubunova.wasm','tsubunova-hd.wasm'])
    data.set('runtime/web/'+wasm,readPkg('../web/'+wasm));
  for(const name of ['library.mjs','framing.mjs','playback.mjs','TsubuNovaPixi3DNative.mjs','TsubuNovaPixi3D.mjs','TsubuNovaNativeMaterials.mjs','TsubuNovaPixi3DMaterial.mjs']) {
    const src=readPkg('../pixi3d/'+name).toString()
      .replaceAll('./runtime/web/','./web/')
      .replaceAll('./runtime/lib/','./lib/');
    data.set('runtime/'+name,Buffer.from(src));
  }
  // Fixed allowlist of third-party UI/render libraries bundled locally so exported pages never need a CDN.
  const vendorFiles=['DATGUI-LICENSE.txt','PIXI3D-LICENSE.txt','PIXIJS-LICENSE.txt','dat.gui.module.mjs','pixi.min.mjs',
    'pixijs-3d-extras.min.mjs','pixijs-3d-meshopt.min.mjs','pixijs-3d-webgl.min.mjs','pixijs-3d-webgpu.min.mjs','pixijs-3d.min.mjs'];
  for(const name of vendorFiles)
    data.set('runtime/vendor/'+name,readPkg('../pixi3d/vendor/'+name));
}

function pixi3dEntries(data,projects,plan) {
  const library=buildPixi3DLibraryData(projects,plan.effects.map(row=>row.effectId));
  data.set('TsubuNovaLibrary.json',Buffer.from(JSON.stringify(library)));
  data.set('index.html',readFileSync(new URL('../pixi3d/index.html',import.meta.url)));
  pixi3dRuntimeEntries(data);
}

function prepareExport(inputs,engine,options,update) {
  if(!['godot','unity','unreal','pixi3d'].includes(engine)) throw Error(tr('render.engine'));
  if(engine==='pixi3d'&&(update?.previous||update?.changesOnly||update?.allLevels))
    throw Error('Pixi3D exports are complete ZIP packages without patch or multi-level modes.');
  const pipeline=engine==='unity'?unityPipeline(options):null;
  validateClips(inputs);
  const plan=planUpdate(inputs,engine,pipeline,engine==='pixi3d'?{}:update);
  const {projects}=plan;
  // Pinned tier IDs also count toward the per-project size limit.
  if(plan.levels) validateClips(projects);
  return plan;
}

export function planExport(inputs,engine,options,update,{memo,gameAudio}={}) {
  const plan=prepareExport(inputs,engine,options,update);
  const {projects,pipeline,changesOnly,effects,levels}=plan;
  const audio=engine==='pixi3d'?null:audioPlan(inputs,plan,gameAudio);
  const costs=exportCosts(projects);
  const clips=costs.clips.map((row,i)=>{
    const p=projects[i];
    const cachedVolume=!!(memo&&row.frames&&memo.has(volumeKey(p)));
    const cachedMeshes=memo?p.layers.filter((l,j)=>l.enabled&&l.motion==='rock'&&memo.has(meshKey(p,j))).length:0;
    return {...row,effectId:effects[i].effectId,...(levels?{level:levels[i]}:{}),cachedVolume,cachedMeshes};
  });
  const compat=engine==='pixi3d'
    ? {target:'PixiJS 3D (pixi.js 8.24+, @pixi/3d 0.2.x)',skills:0,depth:false,lens:false,
        volume:projects.some(needsVolume),
        checks:[{code:'pixi3d-setup',level:'setup',
          message:'Self-contained package: index.html, TsubuNovaLibrary.json and a single runtime/ folder (scripts and WASM inside runtime/, no root clutter). Deploy the Pixi3D runtime once (node scripts/pixi3d-runtime.mjs) and load TsubuNovaLibrary.json via libraryUrl or library. Complete ZIP only: patch, quality-level and game-audio modes do not apply.'}]}
    : compatibility(plan,audio);
  return {engine,pipeline,changesOnly,...costs,clips,compatibility:compat,
    ...(audio?{gameAudio:audio.summary}:{})};
}

export function exportPackage(inputs,engine='unreal',options,update,{memo,gameAudio,recordingMix}={}) {
  const plan=prepareExport(inputs,engine,options,update);
  const audio=engine==='pixi3d'?null:audioPlan(inputs,plan,gameAudio,recordingMix);
  const {projects,pipeline}=plan;
  const data=new Map();
  const {programs}=shaderPlan(projects);
  let material='M_TsubuNovaOptics_33';
  let optics;
  if(engine!=='godot'&&engine!=='pixi3d'&&programs.length) {
    const src=readFileSync(new URL('../unity/TsubuNovaOptics.cginc',import.meta.url),'utf8').replaceAll('\r','');
    optics=surfaces(src,programs,false,memo);
    // Custom material assets must not silently reuse a previous project's shader.
    material='M_TsubuNovaOptics_'+createHash('sha256').update('3.3').update(optics).digest('hex').slice(0,12);
  }
  if(engine==='unreal') {
    const depth=projects.some(p=>p.look?.contactFade>0);
    // A material made before integer tag recovery can render baked fields as
    // cyan rectangles. Keep the existing asset and give the fixed graph its own name.
    material='M_TsubuNovaOptics_'+createHash('sha256').update(depth?'kind-1-depth:':'kind-1:')
      .update(material).digest('hex').slice(0,12);
    const header=library(projects);
    const table=playbackTable(projects,audio?.metadata);
    const tracks=[...new Set(table.rows.map(r=>r.track).filter(n=>n>=0))];
    data.set('TsubuNova/Source/TsubuNova/Private/TsubuNovaCueMap.h',
      Buffer.from(cppCueMap(table)));
    for(const f of files) {
      let body=readFileSync(new URL(f,root));
      if(f.endsWith('/TsubuNova.Build.cs'))
        body=Buffer.from(body.toString().replace('/* TSUBUNOVA_TRACKS */',tracks.join(', ')));
      if(optics && f.endsWith('TsubuNovaOptics.inl')) {
        // Separate strings avoid the MSVC concatenated-literal size limit.
        body=Buffer.from(optics.split('\n').map(line=>JSON.stringify(line+'\n')+',').join('\n')+'\n');
      }
      if(f.endsWith('.cpp')) {
        body=Buffer.from(body.toString().replaceAll('M_TsubuNovaOptics',material)
          .replace('constexpr bool bContactDepth=false;','constexpr bool bContactDepth='+depth+';'));
      }
      data.set('TsubuNova/'+f,body);
    }
    data.set('TsubuNova/Source/TsubuNova/Private/TsubuNovaLibrary.h',Buffer.from(header));
  } else if(engine==='unity') {
    const prefix='Assets/TsubuNova/';
    addControllers(data,prefix,projects,audio);
    data.set(prefix+'Editor/TsubuNovaPrefab.cs',unityAsset('TsubuNovaPrefab.cs',
      readFileSync(new URL('../unity/TsubuNovaPrefab.cs',import.meta.url)),pipeline));
    data.set(prefix+'TsubuNovaLibrary.cs',Buffer.from(unityLibrary(projects)));
    for(const f of ['TsubuNovaEffect.cs','TsubuNovaSkillPool.cs',...managedFiles,'TsubuNovaParticle.shader','TsubuNovaOptics.cginc','TsubuNovaSlice.cginc','TsubuNovaSprite.cginc']) {
      const target=/\.(shader|cginc)$/.test(f)?'Resources/TsubuNova/'+f:f;
      const body=optics&&f==='TsubuNovaOptics.cginc'?Buffer.from(optics):readFileSync(new URL('../unity/'+f,import.meta.url));
      data.set(prefix+target,unityAsset(f,body,pipeline));
    }
  } else if(engine==='godot') godotEntries(data,projects,programs,memo,audio);
  else if(engine==='pixi3d') pixi3dEntries(data,projects,plan);
  else throw Error(tr('render.engine'));
  if(engine!=='pixi3d') {
    addLiveFiles(data,projects,engine);
    let bakeBudget=bakeLimit;
    projects.forEach((p,i)=>{
      if(!needsVolume(p)) return;
      const make=()=>bakeVolume(p,{maxBytes:bakeBudget});
      const file=memo?memo.get(volumeKey(p),make):make();
      if(file.length>bakeBudget) throw Error(tr('render.large'));
      bakeBudget-=file.length;
      const folder=engine==='unity'?'Assets/TsubuNova/Resources/TsubuNova/':engine==='godot'?'addons/tsubunova/':'TsubuNova/Bakes/';
      data.set(folder+'Volume'+i+'.bytes',file);
    });
    let meshKernel;
    projects.forEach((p,i)=>p.layers.forEach((l,j)=>{
      if(l.motion!=='rock'||!l.enabled) return;
      const make=()=>{
        meshKernel??=createKernel(new WebAssembly.Module(readFileSync(new URL('../web/tsubunova.wasm',import.meta.url))));
        return Buffer.from(rockOBJ(meshKernel,p,j));
      };
      data.set('Meshes/'+i+'-Rock-'+j+'.obj',memo?memo.get(meshKey(p,j),make):make());
    }));
  }
  const license=readFileSync(new URL('../LICENSE',import.meta.url));
  data.set(engine==='unity'?'Assets/TsubuNova/LICENSE.txt':engine==='godot'?'addons/tsubunova/LICENSE.txt':engine==='pixi3d'?'LICENSE.txt':'TsubuNova/LICENSE.txt',license);
  const names=projects.map((p,i)=>{
    const entries=engine==='pixi3d'?[]:gameCues(p).map(e=>'    TriggerEvent("'+e.id+'")    '+e.start+'–'+e.end+'s '+(e.loop?'loop':'once'));
    if(engine!=='pixi3d'&&p.skill) {
      entries.push('    Full charge '+p.skill.seconds+'s');
      for(const signal of signals) entries.push('    TriggerSkill("'+signal+'") -> '+p.skill.routes[signal]);
    }
    return [i+'   '+p.name+(castRig(p)?'   [Cast]':'')+'   '+plan.effects[i].effectId,...entries].join('\n');
  });
  const source=readFileSync(new URL('../'+engine+'/INSTALL.txt',import.meta.url));
  const guide=engine==='unity'?unityAsset('INSTALL.txt',source,pipeline):source;
  data.set('README.txt',Buffer.from(guide.toString().replaceAll('M_TsubuNovaOptics',material)+'\nEffectIndex   Name   Effect ID\n'+names.join('\n')+'\n'));
  if(engine!=='pixi3d') projects.forEach((p,i)=>data.set('Projects/'+i+'.tsubunova.json',Buffer.from(serializeProject(p))));
  if(audio) addGameSound(data,audio);
  const result=finishExport(data,plan);
  if(audio) result.summary.gameAudio=audio.summary;
  return result;
}
export function entries(projects,engine='unreal',options,update) {
  return exportPackage(projects,engine,options,update).files;
}

// The desktop editor, CLI and MCP ship the same PixiJS runtime. Keep other
// engine archives uncompressed for compatibility with existing importers.
export function zipForEngine(files,engine) {
  return zip(files,{compress:engine==='pixi3d'});
}
export function archive(projects,engine='unreal',options,update,context) {
  return zipForEngine(exportPackage(projects,engine,options,update,context).files,engine);
}
export function zip(entries,{compress=false}={}) {
  const local=[], central=[];
  let offset=0,size=0;
  for(const [name,body] of entries) {
    const filename=Buffer.from(name);
    const packed=compress?deflateRawSync(body):body;
    const h=Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50); h.writeUInt16LE(20,4); h.writeUInt16LE(0x800,6);
    if(compress) h.writeUInt16LE(8,8);
    h.writeUInt16LE(0x21,12); h.writeUInt32LE(crc32(body),14);
    h.writeUInt32LE(packed.length,18); h.writeUInt32LE(body.length,22);
    h.writeUInt16LE(filename.length,26);
    const c=Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50); c.writeUInt16LE(20,4);
    h.copy(c,6,4,30); c.writeUInt32LE(offset,42);
    local.push(h,filename,packed); central.push(c,filename);
    offset+=30+filename.length+packed.length;
    size+=46+filename.length;
  }
  const end=Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(central.length/2,8); end.writeUInt16LE(central.length/2,10);
  end.writeUInt32LE(size,12); end.writeUInt32LE(offset,16);
  return Buffer.concat([...local,...central,end]);
}
