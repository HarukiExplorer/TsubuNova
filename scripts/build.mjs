import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import {buildSpatial} from './spatial.mjs';
process.chdir(fileURLToPath(new URL('..',import.meta.url)));
const vs = 'C:/Program Files/Microsoft Visual Studio';
const candidates = existsSync(vs) ? readdirSync(vs).reverse().flatMap(v =>
  ['Community','Professional','Enterprise','BuildTools'].map(e => vs+'/'+v+'/'+e+'/VC/Tools/Llvm/x64/bin/clang++.exe')) : [];
export const clang = process.env.CXX || candidates.find(existsSync) || 'clang++';
export const include = 'unreal/TsubuNova/Source/TsubuNova/Public';
export function compile(args) {
  const r = spawnSync(clang, ['-std=c++17','-O3','-Wall','-Wextra','-Werror','-I',include,...args],{stdio:'inherit'});
  if (r.error) throw r.error;
  if (r.status !== 0) throw Error('Compilation failed');
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  buildSpatial();
  const src=readFileSync('unity/TsubuNovaOptics.cginc','utf8').replaceAll('\r','');
  const glsl=src.replaceAll('float4','vec4').replaceAll('frac(','fract(').replaceAll('lerp(','mix(').replace(/(\d)f\b/g,'$1');
  writeFileSync('web/optics.mjs','// Generated from unity/TsubuNovaOptics.cginc\nexport const optics='+JSON.stringify(glsl)+';\n');
  writeFileSync('unreal/TsubuNova/Source/TsubuNovaEditor/Private/TsubuNovaOptics.inl',
    '// Generated from unity/TsubuNovaOptics.cginc\n'+src.split('\n').map(l=>JSON.stringify(l+'\n')+',').join('\n')+'\n');
  const slice=readFileSync('unity/TsubuNovaSlice.cginc','utf8').replaceAll('\r','')
    .replace('sampler2D tex','Texture2D tex,SamplerState smp')
    .replace(/tex2Dlod\(tex,float4\(([ad]),0\.,0\.\)\)/g,'tex.SampleLevel(smp,$1,0.)');
  writeFileSync('unreal/TsubuNova/Source/TsubuNovaEditor/Private/TsubuNovaSlice.inl',
    '// Generated from unity/TsubuNovaSlice.cginc\n'+slice.split('\n').map(l=>JSON.stringify(l+'\n')+',').join('\n')+'\n');
  for(const hd of [false,true]) compile([...(hd?['-DTSUBUNOVA_HD_BAKE']:[]),'--target=wasm32','-mbulk-memory','-nostdlib','-fno-exceptions','-fno-rtti','core/preview.cpp',
    '-Wl,--no-entry,--export=__wasm_call_ctors,--allow-undefined,--export=noise,--export=cloud,--export=shade,--export=buffer,--export=batches,--export=batchCount,--export=canInstance,--export=clearLayers,--export=addLayer,--export=setMesh,--export=setTexture,--export=setTravel,--export=setPose,--export=setForces,--export=setCollider,--export=setLights,--export=addKey,--export=gasBuffer,--export=gasCount,--export=gasEnd,--export=lodCount,--export=frame,--export=volumeSize,--export=volumeSettings,--export=volumeField,--export=volumeDepth,--export=volumeNoise,--export=solveVolume,--export=rayRow',
    '-o',hd?'web/tsubunova-hd.wasm':'web/tsubunova.wasm']);
  console.log('Built web/tsubunova.wasm');
}
