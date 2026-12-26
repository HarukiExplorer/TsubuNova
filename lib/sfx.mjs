import {createSoundSettings} from './settings.mjs';
import {elevenLabs} from './elevenlabs.mjs';
import {spawn} from 'node:child_process';
import {stableRunner} from './stable-runner.mjs';
export {checkLocalWave} from './stable-runner.mjs';
import {batchType,defaultStableModel,stableModels,validBatch} from '../web/takes.mjs';
import {tr} from '../web/i18n.mjs';

const bad=()=>Error(tr('sfx.invalid'));
function fields(data,keys) {
  if(!data||typeof data!=='object'||Array.isArray(data)||Object.keys(data).some(k=>!keys.includes(k))) throw bad();
}
function localModel(data) {
  // Editors opened before the upgrade omit this field.
  const id=Object.hasOwn(data,'model')?data.model:defaultStableModel;
  if(typeof id!=='string'||!Object.hasOwn(stableModels,id)) throw bad();
  return id;
}
function description({prompt,seconds}) {
  if(typeof prompt!=='string'||!prompt.trim()||prompt.length>450||!prompt.isWellFormed()||
      /[\u0000-\u0008\u000b-\u001f\u007f]/.test(prompt)||!Number.isFinite(seconds)||seconds<.5||seconds>30) throw bad();
  return {prompt:prompt.trim(),seconds};
}

export function createSoundService({env=process.env,launch=spawn,timeout=300000,idleMs=120000,send=fetch,settings}={}) {
  const engine=stableRunner({env,launch,timeout,idleMs});
  let busy=false;
  // Only the cloud panel needs to read the saved audio credential.
  const secrets=()=>(settings??=createSoundSettings({env}));
  const service=async(action,data,signal)=>{
    const cloud=data?.provider==='elevenlabs';
    if(action==='status') {
      fields(data,cloud?['provider']:[]);
      return {body:cloud?secrets().status():engine.status()};
    }
    if(cloud&&action==='settings') {
      fields(data,['provider','key','remember']);
      if(typeof data.remember!=='boolean') throw bad();
      return {body:secrets().apply(data)};
    }
    if(cloud&&action==='clear') {
      fields(data,['provider']);
      return {body:secrets().clear()};
    }
    if(!cloud&&data?.provider!=='stable') throw bad();
    let input;
    if(!cloud&&action==='unload') {
      fields(data,['provider']);
      if(busy) throw Error(tr('sfx.busy'));
      engine.unload();
      return {body:engine.status()};
    }
    if(!cloud&&action==='diagnose') {
      fields(data,['provider','model']);
      input={diagnose:true,model:localModel(data)};
    } else if(!cloud&&action==='check') {
      fields(data,['provider','model','keep']);
      input={check:true,model:localModel(data)};
    } else if(cloud&&action==='generate') {
      fields(data,['provider','prompt','seconds','influence']);
      if(!Number.isFinite(data.influence)||data.influence<0||data.influence>1) throw bad();
      input={...description(data),influence:data.influence};
    } else if(!cloud&&action==='events') {
      fields(data,['provider','model','events','keep']);
      if(!Array.isArray(data.events)||data.events.length<1||data.events.length>4) throw bad();
      const events=data.events.map(event=>{
        fields(event,['prompt','seed','seconds']);
        if(!Number.isInteger(event.seed)||event.seed<0||event.seed>2147483647) throw bad();
        return {...description(event),seed:event.seed};
      });
      if(events.reduce((n,e)=>n+e.seconds,0)>30) throw bad();
      input={model:localModel(data),events};
    } else if(action==='generate') {
      fields(data,['provider','model','prompt','seconds','seed','count','keep']);
      if(!Number.isInteger(data.seed)||data.seed<0||data.seed>2147483647) throw bad();
      input={model:localModel(data),...description(data),seed:data.seed};
      if(Object.hasOwn(data,'count')) {
        if(!validBatch(data.count,data.seconds)) throw bad();
        if(data.count>1) input.count=data.count;
      }
    } else throw bad();
    if(Object.hasOwn(data,'keep')&&typeof data.keep!=='boolean') throw bad();
    if(busy) throw Error(tr('sfx.busy'));
    busy=true;
    try {
      const body=cloud?await elevenLabs(input,secrets().key(),signal,{send,timeout}):
        await engine.execute(input,signal,data.keep===true);
      return {body,type:input.count||input.events?batchType:Buffer.isBuffer(body)?'audio/wav':undefined};
    } finally {busy=false;}
  };
  service.close=engine.unload;
  return service;
}
