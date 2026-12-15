import {tr} from '../web/i18n.mjs';
import {bakeVolume,needsVolume} from './bake.mjs';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { shaderPlan,shaderKey,injectShaders } from '../web/shader.mjs';
import { crc32 } from 'node:zlib';
import { rockOBJ } from '../web/mesh.mjs';
import { createKernel } from '../web/renderer.mjs';
import {timeline,keyArgs} from '../web/timing.mjs';
import { fields,validate,serializeProject } from '../web/project.mjs';

const root = new URL('../unreal/TsubuNova/',import.meta.url);
const files=[
  'TsubuNova.uplugin','Source/TsubuNova/TsubuNova.Build.cs',
  'Source/TsubuNova/Public/TsubuNovaBake.h','Source/TsubuNova/Public/TsubuNovaCore.h','Source/TsubuNova/Public/TsubuNovaSpatial.h','Source/TsubuNova/Public/TsubuNovaEffectActor.h',
  'Source/TsubuNova/Private/TsubuNovaEffectActor.cpp','Source/TsubuNovaEditor/TsubuNovaEditor.Build.cs',
  'Source/TsubuNovaEditor/Private/TsubuNovaEditor.cpp','Source/TsubuNovaEditor/Private/TsubuNovaOptics.inl','Source/TsubuNovaEditor/Private/TsubuNovaSlice.inl'
];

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
function layerValues(values) {
  return [...values.slice(0,-1).map(literal),String(values.at(-1))];
}
function keyData(k) {
  const [channel,t,v,e]=keyArgs(k);
  return [channel,literal(t),literal(v),e].join(', ');
}
export function library(projects) {
  validateClips(projects);
  const {slots}=shaderPlan(projects);
  const layers=[], clips=[];
  projects.forEach((p,i)=>{
    const layersForClip = timeline(p.layers);
    const list=layersForClip.map((l,j)=>{
      const name='Keys'+i+'_'+j;
      if(l.keys?.length) layers.push('inline constexpr Key '+name+'[] = {'+
        l.keys.map(k=>'{'+keyData(k)+'}').join(', ')+'};');
      const [motion,style,count,...values]=fields(l,slots.get(shaderKey(l)),p.look);
      const a=layerValues(values);
      return '    {Motion('+motion+'), Shape('+style+'), '+count+', {'+a.slice(0,3).join(', ')+
        '}, {'+a.slice(3,6).join(', ')+'}, '+a.slice(6).join(', ')+(l.keys?.length?', '+name+', '+l.keys.length:'')+'}';
    });
    layers.push('inline constexpr Layer Layers'+i+'[] = {\n'+list.join(',\n')+'\n};');
    clips.push('    {Layers'+i+', '+layersForClip.length+', '+p.seed+'u, '+literal(p.duration)+', '+p.loop+', '+!!needsVolume(p)+', '+literal(p.look?.turbulence??1)+'}');
  });
  return [
    '#pragma once','#include "TsubuNovaCore.h"','namespace TsubuNova {',
    'struct Clip { const Layer* Layers; int LayerCount; unsigned Seed; float Duration; bool Loop; bool Baked; float Turbulence; };',
    ...layers,'inline constexpr Clip Library[] = {',clips.join(',\n'),'};',
    'inline constexpr int ClipCount = '+projects.length+';','}', ''
  ].join('\n');
}

export function unityLibrary(projects) {
  validateClips(projects);
  const {slots}=shaderPlan(projects);
  const clips=projects.map(p=>{
    const items=timeline(p.layers).map(l=>{
      const [path,shape,count,...values]=fields(l,slots.get(shaderKey(l)),p.look);
      const extra=l.keys?.length?', new Key[] {'+l.keys.map(k=>'new Key('+keyData(k)+')').join(', ')+'}':'';
      return '                new Layer('+[path,shape,count,...layerValues(values)].join(', ')+extra+')';
    });
    return '            new Clip('+p.seed+'u, '+literal(p.duration)+', '+p.loop+', new Layer[] {\n'+
      items.join(',\n')+'\n            }, '+!!needsVolume(p)+', '+literal(p.look?.turbulence??1)+')';
  });
  return ['namespace TsubuNova','{','    internal static class Library','    {',
    '        public static readonly Clip[] Clips = new Clip[] {',clips.join(',\n'),'        };','    }','}',''].join('\n');
}
export function entries(projects,engine='unreal') {
  validateClips(projects);
  const data=new Map();
  const {programs}=shaderPlan(projects);
  let material='M_TsubuNovaOptics_20';
  let optics;
  if(programs.length) {
    const src=readFileSync(new URL('../unity/TsubuNovaOptics.cginc',import.meta.url),'utf8').replaceAll('\r','');
    optics=injectShaders(src,programs);
    // Custom material assets must not silently reuse a previous project's shader.
    material='M_TsubuNovaOptics_'+createHash('sha256').update('2.0').update(optics).digest('hex').slice(0,12);
  }
  if(engine==='unreal') {
    const header=library(projects);
    for(const f of files) {
      let body=readFileSync(new URL(f,root));
      if(optics && f.endsWith('TsubuNovaOptics.inl')) {
        // Separate strings avoid the MSVC concatenated-literal size limit.
        body=Buffer.from(optics.split('\n').map(line=>JSON.stringify(line+'\n')+',').join('\n')+'\n');
      }
      if(f.endsWith('.cpp')) {
        body=Buffer.from(body.toString().replaceAll('M_TsubuNovaOptics',material));
      }
      data.set('TsubuNova/'+f,body);
    }
    data.set('TsubuNova/Source/TsubuNova/Private/TsubuNovaLibrary.h',Buffer.from(header));
  } else if(engine==='unity') {
    const prefix='Assets/TsubuNova/';
    data.set(prefix+'TsubuNovaLibrary.cs',Buffer.from(unityLibrary(projects)));
    for(const f of ['TsubuNovaEffect.cs','TsubuNovaSimulation.cs','TsubuNovaSpatial.cs','TsubuNovaBake.cs','TsubuNovaParticle.shader','TsubuNovaOptics.cginc','TsubuNovaSlice.cginc']) {
      const target=/\.(shader|cginc)$/.test(f)?'Resources/TsubuNova/'+f:f;
      data.set(prefix+target,optics&&f==='TsubuNovaOptics.cginc'?Buffer.from(optics):readFileSync(new URL('../unity/'+f,import.meta.url)));
    }
  } else throw Error(tr('render.engine'));
  let bakeBudget=192*1024*1024;
  projects.forEach((p,i)=>{
    if(!needsVolume(p)) return;
    const file=bakeVolume(p,{maxBytes:bakeBudget});
    bakeBudget-=file.length;
    const folder=engine==='unity'?'Assets/TsubuNova/Resources/TsubuNova/':'TsubuNova/Bakes/';
    data.set(folder+'Volume'+i+'.bytes',file);
  });
  let meshKernel;
  projects.forEach((p,i)=>p.layers.forEach((l,j)=>{
    if(l.motion!=='rock'||!l.enabled) return;
    meshKernel??=createKernel(new WebAssembly.Module(readFileSync(new URL('../web/tsubunova.wasm',import.meta.url))));
    data.set('Meshes/'+i+'-Rock-'+j+'.obj',Buffer.from(rockOBJ(meshKernel,p,j)));
  }));
  const license=readFileSync(new URL('../LICENSE',import.meta.url));
  data.set(engine==='unity'?'Assets/TsubuNova/LICENSE.txt':'TsubuNova/LICENSE.txt',license);
  const names=projects.map((p,i)=>i+'   '+p.name);
  data.set('README.txt',Buffer.from(readFileSync(new URL('../'+engine+'/INSTALL.txt',import.meta.url),'utf8').replaceAll('M_TsubuNovaOptics',material)+'\nEffectIndex\n'+names.join('\n')+'\n'));
  projects.forEach((p,i)=>data.set('Projects/'+i+'.tsubunova.json',Buffer.from(serializeProject(p))));
  return data;
}

// Stored ZIP entries. Names come exclusively from the template and numeric indices.
export function archive(projects,engine='unreal') {
  return zip(entries(projects,engine));
}
export function zip(entries) {
  const local=[], central=[];
  let offset=0,size=0;
  for(const [name,body] of entries) {
    const filename=Buffer.from(name);
    const h=Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50); h.writeUInt16LE(20,4); h.writeUInt16LE(0x800,6);
    h.writeUInt16LE(0x21,12); h.writeUInt32LE(crc32(body),14);
    h.writeUInt32LE(body.length,18); h.writeUInt32LE(body.length,22);
    h.writeUInt16LE(filename.length,26);
    const c=Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50); c.writeUInt16LE(20,4);
    h.copy(c,6,4,30); c.writeUInt32LE(offset,42);
    local.push(h,filename,body); central.push(c,filename);
    offset+=30+filename.length+body.length;
    size+=46+filename.length;
  }
  const end=Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(central.length/2,8); end.writeUInt16LE(central.length/2,10);
  end.writeUInt32LE(size,12); end.writeUInt32LE(offset,16);
  return Buffer.concat([...local,...central,end]);
}
