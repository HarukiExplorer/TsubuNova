// Compile the actual embedded and Unity fragment sources outside either engine.
// Assets and engine-specific importer code still need a host project test.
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
const clips=['Stone','AstralBloom','AzureHelix','MoonGarden'].map(k=>JSON.parse(readFileSync('examples/'+k+'.tsubunova.json','utf8')));
clips[0].layers.find(l=>l.motion==='rock').shader=rockStarter;
clips.push(...presets);
const ue=entries(clips),unity=entries(clips,'unity');
const read=(archive,name)=>[...archive].find(([key])=>key.endsWith('/'+name))[1].toString('utf8').replaceAll('\r','');
const body=read(ue,'TsubuNovaEditor.cpp').split('+ ShaderText + TEXT(')[1].split(');");')[0]+');"';
const code=body.trim().split('\n').map(line=>JSON.parse(line.trim())).join('');
const include=name=>read(ue,name).trim().split('\n').filter(l=>!l.startsWith('//')).map(l=>JSON.parse(l.slice(0,-1))).join('');
const inc=include('TsubuNovaOptics.inl');
if(inc.trim()!==read(unity,'TsubuNovaOptics.cginc').trim()) throw Error('Shader mismatch');
const ueSource='Texture2D AtlasTex;SamplerState AtlasTexSampler;\n'+
 'float4 main(float2 TsubuNovaUV:TEXCOORD0,float2 TsubuNovaInfo:TEXCOORD1,float2 TsubuNovaPhase:TEXCOORD2,float4 TsubuNovaTint:COLOR):SV_Target {\nstruct TsubuNovaSurfaceFunctions {\n'+inc+'\n'+include('TsubuNovaSlice.inl')+'\n'+code+'\n}\n';
const shader=read(unity,'TsubuNovaParticle.shader');
const src='float _TsubuNovaSlope;\n'+shader.slice(shader.indexOf('struct Output'),shader.indexOf('Output vert'))+shader.slice(shader.indexOf('float4 frag'),shader.indexOf('ENDCG'));
const unitySource=inc+'\nTexture2D grabScene,_TsubuNovaVolume; SamplerState s;\n'+read(unity,'TsubuNovaSlice.cginc')
  .replace('sampler2D tex','Texture2D tex').replace(/tex2Dlod\(tex,float4\(([ad]),0\.,0\.\)\)/g,'tex.SampleLevel(s,$1,0.)')+
  src.replace('tex2D(_TsubuNovaScene,','grabScene.Sample(s,');
for(const [name,text] of Object.entries({ue:ueSource,unity:unitySource})) {
  const file='.build/verified-'+name;
  writeFileSync(file+'.hlsl',text);
  execFileSync(dxc,['-T','ps_6_0','-E',name==='ue'?'main':'frag','-Fo',file+'.dxil',file+'.hlsl'],{stdio:'inherit'});
  console.log('DXC passed:',name);
}
