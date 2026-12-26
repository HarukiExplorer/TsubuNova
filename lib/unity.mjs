import {readFileSync} from 'node:fs';
import {tr} from '../web/i18n.mjs';

const targets={
  builtin:{title:'Built-in Render Pipeline'},
  urp:{
    title:'Universal Render Pipeline (URP)',
    pipeline:'UniversalPipeline',pass:'UniversalForwardOnly',target:'3.5',
    includes:['universal/ShaderLibrary/Core.hlsl','universal/ShaderLibrary/DeclareOpaqueTexture.hlsl','universal/ShaderLibrary/DeclareDepthTexture.hlsl'],
    depth:'SampleSceneDepth(GetNormalizedScreenSpaceUV(i.positionCS))',
    coords:'GetNormalizedScreenSpaceUV(i.positionCS)',sample:'SampleSceneColor(uv)',
    exposure:'// URP composites the unlit surface before post-processing.',
    note:'For lens distortion, enable Opaque Texture in URP and Sample Scene Color on the component. Only opaque objects are sampled.'
  },
  hdrp:{
    title:'High Definition Render Pipeline (HDRP)',
    pipeline:'HDRenderPipeline',pass:'ForwardOnly',target:'4.5',
    includes:['core/ShaderLibrary/Common.hlsl','high-definition/Runtime/ShaderLibrary/ShaderVariables.hlsl'],
    depth:'LoadCameraDepth(uint2(i.positionCS.xy))',
    coords:'i.positionCS.xy*_ScreenSize.zw',sample:'SampleCameraColor(uv,0.)',
    exposure:'f.rgb*=GetCurrentExposureMultiplier();',
    note:'For lens distortion, enable Refraction in the camera frame settings in HDRP and Sample Scene Color on the component. Background color comes from the camera color pyramid.'
  }
};

export function unityPipeline(options={}) {
  if(!options||typeof options!=='object'||Array.isArray(options)||
      Object.keys(options).some(k=>k!=='pipeline')) throw Error(tr('unity.invalid'));
  const {pipeline='builtin'}=options;
  if(typeof pipeline!=='string'||!Object.hasOwn(targets,pipeline)) throw Error(tr('unity.invalid'));
  return pipeline;
}

function srpShader(target) {
  const template=readFileSync(new URL('../unity/TsubuNovaSrp.shader.in',import.meta.url),'utf8');
  const includes=target.includes.map(path=>'#include "Packages/com.unity.render-pipelines.'+path+'"').join('\n            ');
  const values={...target,includes};
  return template.replace(/{{(\w+)}}/g,(_,key)=>{
    if(!Object.hasOwn(values,key)) throw Error('Unknown shader template slot');
    return values[key];
  });
}

export function unityAsset(name,bytes,pipeline) {
  const target=targets[pipeline];
  if(name==='INSTALL.txt') {
    const note=target.note?'\n'+target.note+'\n':'';
    return Buffer.from(bytes.toString().replace('Unity 6 | Built-in Render Pipeline','Unity 6 | '+target.title)+note);
  }
  if(['TsubuNovaEffect.cs','TsubuNovaSkillPool.cs','TsubuNovaPrefab.cs'].includes(name)) {
    // The checkout also contains the Godot TsubuNovaEffect. Keep the two
    // types distinct here and preserve the component identity in every ZIP.
    const component=bytes.toString().replace(/^namespace TsubuNova\.UnityTemplate$/m,'namespace TsubuNova');
    return Buffer.from(pipeline==='builtin'?component:'#define TSUBUNOVA_SRP\n'+component);
  }
  if(pipeline==='builtin') return bytes;
  switch(name) {
    case 'TsubuNovaParticle.shader':
      return Buffer.from(srpShader(target));
    case 'TsubuNovaSlice.cginc':
      return Buffer.from(bytes.toString().replace('sampler2D tex','TEXTURE2D_PARAM(tex,smp)')
        .replace(/tex2Dlod\(tex,float4\(([ad]),0\.,0\.\)\)/g,'SAMPLE_TEXTURE2D_LOD(tex,smp,$1,0.)'));
    default: return bytes;
  }
}
