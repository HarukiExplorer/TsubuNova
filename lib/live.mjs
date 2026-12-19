import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {limits} from '../web/project.mjs';
import {forceKeys,forceLimits} from '../web/forces.mjs';
import {liveFrame,liveName,liveStructure,liveStride,liveLimit,receiptName,receiptBytes} from '../web/live.mjs';

const capital=s=>s[0].toUpperCase()+s.slice(1);
const columns=[
  ...['Start.X','Start.Y','Start.Z','End.X','End.Y','End.Z'].map(name=>[name,0,1]),
  ...['size','glow','life','radius','height','turns','spread','trail','gravity','offset','delay'].map(k=>{
    const [,min,max]=limits[k];
    return [capital(k),min,k==='delay'?1200:max]; // longest legal chain is 24 × (30 + 20) seconds
  }),
  ['Obstacle',0,100],
  ...forceKeys.map(k=>{
    const [min,max]=k==='ground'?[0,1]:forceLimits[k];
    return ['Forces.'+capital(k),k==='range'?0:min,max];
  })
];
const literal=n=>Number.isInteger(n)?n+'.0f':String(n)+'f';

// Generate identical range guards in C++ and C#. The only interpolated
// project data is a truncated SHA-256 digest rendered as 16 byte literals.
function patch() {
  if(columns.length!==liveStride) throw Error('Live Link protocol mismatch');
  const rules=columns.map(([name,min,max],i)=>{
    const v='x['+i+']';
    const checks=[v+'>='+literal(min),v+'<='+literal(max)];
    if(name==='Trail') checks.push('('+v+'>0)==(l.Trail>0)');
    if(name==='Forces.Range') checks.push('(l.Forces.Range>0?'+v+'>=5.0f:'+v+'==0)');
    if(name==='Forces.Ground') checks.push('('+v+'==0||'+v+'==1)');
    return 'if(!('+checks.join(' && ')+')) return false;\n            l.'+name+'='+v+';';
  });
  return rules.join('\n            ');
}

export function addLiveFiles(data,projects,engine) {
  const cpp=engine==='unreal';
  const template=cpp?'unreal/TsubuNova/Source/TsubuNova/Private/TsubuNovaLive.h':'unity/TsubuNovaLive.cs';
  const dest=cpp?'TsubuNova/Source/TsubuNova/Private/TsubuNovaLive.h':
    (engine==='unity'?'Assets/TsubuNova/':'addons/tsubunova/')+'TsubuNovaLive.cs';
  const keys=projects.map((project,i)=>{
    const id=createHash('sha256').update(liveStructure(project)).digest().subarray(0,16);
    const name=projects.length===1?liveName:'Live/'+i+'/'+liveName;
    data.set(name,Buffer.from(liveFrame(project,id,{active:false})));
    data.set(name.replace(liveName,receiptName),Buffer.from(receiptBytes(id)));
    return (cpp?'':'new byte[] ')+'{'+Array.from(id).join(',')+'}';
  });
  const text=readFileSync(new URL('../'+template+'.in',import.meta.url),'utf8').replaceAll('\r','')
    .replace('LIVE_EDITOR',engine==='unity'?'UNITY_EDITOR':'TOOLS')
    .replace('/* KEYS */',keys.join(',\n            '))
    .replace('/* RULES */',patch())
    .replaceAll('LIVE_STRIDE',String(liveStride)).replaceAll('LIVE_LIMIT',String(liveLimit));
  data.set(dest,Buffer.from(text));
}
