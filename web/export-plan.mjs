import {supportsManifest} from './formats.mjs';
import {tr} from './i18n.mjs';
import {detailLevels} from './detail.mjs';
import {effectId,levelId,validEffectId} from './effect-id.mjs';

export const maxManifest=128*1024;
const bad=()=>{throw Error(tr('identity.invalid'));};
const record=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
const only=(x,keys)=>record(x)&&Object.keys(x).every(k=>keys.includes(k));

// Allow old projects with identical names to be exported together once.
// Pin distinct IDs before using such a library as an update base.
export function identities(projects) {
  const ids=projects.map(effectId),taken=new Set(ids);
  return ids.map((id,i)=>{
    if(!validEffectId(id)) bad();
    const explicit=projects[i].effectId!==undefined;
    if(explicit) {
      if(projects.some((p,j)=>i!==j&&p.effectId===id)) throw Error(tr('identity.conflict',{id}));
      return {effectId:id,source:'pinned'};
    }
    if(ids.indexOf(id)===ids.lastIndexOf(id)) return {effectId:id,source:'name'};
    let n=1,key;
    do {key=id.slice(0,44)+'-'+n++;} while(taken.has(key));
    taken.add(key);
    return {effectId:key,source:'duplicate'};
  });
}

// Previous paths are comparison keys only. Never open, extract or remove them.
function readBase(x,engine,pipeline) {
  if(!only(x,['format','version','engine','pipeline','effects','files'])||
      !supportsManifest(x)||
      !Array.isArray(x.effects)||!x.effects.length||x.effects.length>64||
      !record(x.files)||Object.keys(x.files).length>896||new TextEncoder().encode(JSON.stringify(x)).length>maxManifest) bad();
  if(engine!==x.engine||pipeline!==x.pipeline) throw Error(tr('identity.target'));
  const ids=new Set();
  for(const [i,row] of x.effects.entries()) {
    if(!only(row,['index','effectId','source'])||row.index!==i||!validEffectId(row.effectId)||
       ids.has(row.effectId)||!['pinned','name','duplicate'].includes(row.source)) bad();
    ids.add(row.effectId);
    if(!Object.hasOwn(x.files,'Projects/'+i+'.tsubunova.json')) bad();
  }
  for(const [path,sum] of Object.entries(x.files)) {
    if(!/^[a-zA-Z0-9_.\/-]{1,180}$/.test(path)||path.split('/').some(part=>!part||part==='.'||part==='..')||
       typeof sum!=='string'||!/^[a-f0-9]{64}$/.test(sum)) bad();
  }
  return x;
}

export function planUpdate(inputs,engine,pipeline,update={}) {
  if(!only(update,['previous','changesOnly','allLevels'])) bad();
  const {previous,changesOnly=false,allLevels=false}=update;
  if(typeof changesOnly!=='boolean'||typeof allLevels!=='boolean'||(changesOnly&&previous===undefined)) bad();
  if(allLevels&&inputs.length!==1) throw Error(tr('detail.one'));
  const base=previous===undefined?null:readBase(previous,engine,pipeline);
  const variants=allLevels?detailLevels(inputs[0]):null;
  const projects=variants?variants.map(({id,project})=>({...project,effectId:levelId(project,id)})):inputs;
  if(variants&&base&&base.effects.length!==projects.length) throw Error(tr('detail.base'));
  const ids=identities(projects);
  if(base&&[...ids,...base.effects].some(x=>x.source==='duplicate')) throw Error(tr('identity.duplicate'));
  const order=(base?.effects??[]).map(row=>{
    const i=ids.findIndex(x=>x.effectId===row.effectId);
    if(i<0) throw Error(tr('identity.missing',{id:row.effectId}));
    return i;
  });
  for(const i of ids.keys()) if(!order.includes(i)) order.push(i);
  const effects=order.map((i,index)=>({index,...ids[i]}));
  return {order,effects,engine,pipeline,base,changesOnly,
    projects:order.map(i=>projects[i]),levels:variants?order.map(i=>variants[i].id):undefined};
}
