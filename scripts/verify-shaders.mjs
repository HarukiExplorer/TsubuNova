// Compile the actual embedded and Unity fragment sources outside either engine.
// Assets and engine-specific importer code still need a host project test.
import {studyIds,factoryProject} from '../web/impact-studies.mjs';
import {skillIds,skillSample} from '../web/skill-samples.mjs';
import {buildShot} from '../web/action.mjs';
import {modelFixtures,textureFixture} from '../test/fixtures.mjs';
import {materialNames,materialStudy} from '../web/materials.mjs';
import {entries} from '../lib/export.mjs';
import {presets} from '../web/presets.mjs';
import {rockStarter} from '../web/shader.mjs';
import {readFileSync,mkdirSync,writeFileSync,existsSync,readdirSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
process.chdir(fileURLToPath(new URL('..',import.meta.url)));
const root='C:/Program Files (x86)/Windows Kits/10/bin/';
const dxc=process.env.DXC||(existsSync(root)&&readdirSync(root).sort().reverse().map(x=>root+x+'/x64/dxc.exe').find(existsSync))||'dxc';
mkdirSync('.build',{recursive:true});
const clips=['Stone','AstralBloom','AzureHelix','MoonGarden','AuroraWeave'].map(k=>JSON.parse(readFileSync('examples/'+k+'.tsubunova.json','utf8')));
clips[0].layers.find(l=>l.motion==='rock').shader=rockStarter;
clips.push(...presets,...modelFixtures(),textureFixture(),buildShot({element:'storm'}).project);
// The combined gallery can exceed the runtime limit of 32 shader slots.
if(process.argv.includes('--impacts')) {
  clips.length=0;
  clips.push(...studyIds.map(factoryProject));
} else if(process.argv.includes('--skills')) {
  clips.length=0;
  clips.push(...skillIds.map(skillSample));
} else if(process.argv.includes('--materials')) {
  clips.length=0;
  for(const id of materialNames) clips.push(materialStudy(id),materialStudy(id,'rock'));
}
const ue=entries(clips),unity=entries(clips,'unity');
const read=(archive,name)=>[...archive].find(([key])=>key.endsWith('/'+name))[1].toString('utf8').replaceAll('\r','');
const body=read(ue,'TsubuNovaEditor.cpp').split('+ ShaderText + TEXT(')[1].split(');");')[0]+');"';
const code=body.trim().split('\n').map(line=>JSON.parse(line.trim())).join('');
const include=name=>read(ue,name).trim().split('\n').filter(l=>!l.startsWith('//')).map(l=>JSON.parse(l.slice(0,-1))).join('');
const inc=include('TsubuNovaOptics.inl');
if(inc.trim()!==read(unity,'TsubuNovaOptics.cginc').trim()) throw Error('Shader mismatch');
const ueSource='Texture2D AtlasTex;SamplerState AtlasTexSampler;float3 TsubuNovaColor;float TsubuNovaIntensity,TsubuNovaContactCm,TsubuNovaVisibility;\n'+
 'float4 main(float2 TsubuNovaUV:TEXCOORD0,float2 TsubuNovaInfo:TEXCOORD1,float2 TsubuNovaPhase:TEXCOORD2,float4 TsubuNovaTint:COLOR):SV_Target {\nstruct TsubuNovaSurfaceFunctions {\n'+inc+'\n'+include('TsubuNovaSlice.inl')+'\n'+code+'\n}\n';
const shader=read(unity,'TsubuNovaParticle.shader');
const src=`float _TsubuNovaSlope,_TsubuNovaContact;
float4 _TsubuNovaResponse,_ProjectionParams,unity_OrthoParams,_ZBufferParams;
Texture2D _CameraDepthTexture;
#define UNITY_PROJ_COORD(x) (x)
#define SAMPLE_DEPTH_TEXTURE_PROJ(t,p) t.Sample(s,(p).xy/(p).w).r
float LinearEyeDepth(float d){return 1./(_ZBufferParams.z*d+_ZBufferParams.w);}
`+shader.slice(shader.indexOf('struct Output'),shader.indexOf('Output vert'))+shader.slice(shader.indexOf('float4 frag'),shader.indexOf('ENDCG'));
const unitySource=inc+'\n'+read(unity,'TsubuNovaSprite.cginc')+'\nTexture2D grabScene,_TsubuNovaVolume; SamplerState s;\n'+read(unity,'TsubuNovaSlice.cginc')
  .replace('sampler2D tex','Texture2D tex').replace(/tex2Dlod\(tex,float4\(([ad]),0\.,0\.\)\)/g,'tex.SampleLevel(s,$1,0.)')+
  src.replace('tex2D(_TsubuNovaScene,','grabScene.Sample(s,');
for(const [name,text] of Object.entries({ue:ueSource,unity:unitySource})) {
  const file='.build/verified-'+name;
  writeFileSync(file+'.hlsl',text);
  execFileSync(dxc,['-T','ps_6_0','-E',name==='ue'?'main':'frag','-Fo',file+'.dxil',file+'.hlsl'],{stdio:'inherit'});
  console.log('DXC passed:',name);
}

// Optional real package headers. Point this at a folder containing Packages/
// with the matching Core, URP and HDRP sources. No dependency is downloaded.
const headers=process.env.TSUBUNOVA_SRP_ROOT;
if(headers) for(const pipeline of ['urp','hdrp']) {
  const data=entries(clips,'unity',{pipeline});
  const folder='.build/verified-'+pipeline;
  mkdirSync(folder,{recursive:true});
  for(const file of ['TsubuNovaSlice.cginc','TsubuNovaSprite.cginc','TsubuNovaOptics.cginc'])
    writeFileSync(folder+'/'+file,read(data,file));
  const source=read(data,'TsubuNovaParticle.shader').split('HLSLPROGRAM')[1].split('ENDHLSL')[0];
  writeFileSync(folder+'/particle.hlsl',source);
  for(const [entry,model,stage] of [['vert','vs','VERTEX'],['frag','ps','FRAGMENT']]) {
    execFileSync(dxc,['-E',entry,'-T',model+'_6_0','-HV','2018','-I',headers,
      '-D','SHADER_API_D3D11=1','-D','SHADER_STAGE_'+stage+'=1','-D','UNITY_COMPILER_HLSL=1',
      '-D','SHADER_TARGET='+(pipeline==='urp'?35:45),'-D','UNITY_VERSION=600000',
      '-Fo',folder+'/'+entry+'.dxil',folder+'/particle.hlsl'],{stdio:'inherit'});
    console.log('DXC passed:',pipeline,entry,'with Unity 6 package headers');
  }
}
