import {direction,directContact} from './impact-camera.mjs';
import {formats,hasFormat} from './formats.mjs';
import {tr} from './i18n.mjs';
import {replayAt,replayPlan} from './replay.mjs';
import {shotLayout,shotCamera,defaultAim} from './playtest.mjs';

export const maxReplayBytes=256*1024;
export const replayRates=[.25,.5,1];
export const startView=()=>({yaw:.34,pitch:.23,zoom:1,ortho:false});
export const zeroOffset=()=>({yaw:0,pitch:0,zoom:1});
const bound=(v,a,b)=>Number.isFinite(v)&&v>=a&&v<=b;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const invalid=()=>{throw Error(tr('replay.invalid'));};
const validPoint=a=>a===null||Array.isArray(a)&&a.length===3&&a.every(v=>bound(v,-2000,2000));
const exact=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&
  Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));

// A recording contains input only, never project layers, prompts, audio or paths.
// Resolve bindings afresh so a shot can be replayed against an edited skill.
export function prepareShot(project,record,offset=zeroOffset(),rate=1) {
  const fields=['format','version','branch','hold','cut','aim','keys'];
  if(record&&Object.hasOwn(record,'camera')) {
    fields.push('camera');direction(record.camera);
  }
  if(!hasFormat(record,formats.replay)||!exact(record,fields)||
    !Array.isArray(record.keys)||!record.keys.length||record.keys.length>960||
    !validPoint(record.aim)||!replayRates.includes(rate)||
    !bound(offset?.yaw,-10000,10000)||!bound(offset?.pitch,-4,4)||!bound(offset?.zoom,.1,8)) invalid();
  const plan=replayPlan(project,record),layout=shotLayout(project);
  if(plan.duration>30) throw Error(tr('replay.long'));
  let previous=-1;
  for(const key of record.keys) {
    if(!exact(key,['at','yaw','pitch','zoom','aim'])||!bound(key.at,0,30)||key.at<=previous||
      !bound(key.yaw,-10000,10000)||!bound(key.pitch,-1.54,1.54)||!bound(key.zoom,.55,2.6)||
      !validPoint(key.aim)) invalid();
    previous=key.at;
  }
  if(record.keys[0].at!==0) invalid();
  return {record,layout,plan,offset,rate,duration:plan.duration/rate};
}

export function readShot(project,text) {
  if(typeof text!=='string'||text.length>maxReplayBytes||new TextEncoder().encode(text).length>maxReplayBytes) invalid();
  let data;
  try {data=JSON.parse(text);} catch {invalid();}
  return prepareShot(project,data).record;
}

const round=x=>Math.round(x*1e5)/1e5;
const point=a=>a?a.map(round):null;
export function shotInput({hold,branch,cut=null,aim=null,keys}) {
  return {...formats.replay,hold,branch,cut,aim:point(aim),keys:keys??[{yaw:.34,pitch:.23,zoom:1,at:0,aim:point(aim)}]};
}

// Store changes at most 30 times per second. Retain the last stationary
// position before a move so a long hold never turns into a slow drift.
export function shotRecorder(at,view,aim) {
  const keys=[];
  let last;
  function push(t,eye,target) {
    const time=round(clamp(t-at,0,30));
    const key={at:time,yaw:round(eye.yaw),pitch:round(eye.pitch),zoom:round(eye.zoom),aim:point(target)};
    const tail=keys.at(-1);
    const unchanged=tail&&tail.yaw===key.yaw&&tail.pitch===key.pitch&&tail.zoom===key.zoom&&
      String(tail.aim)===String(key.aim);
    if(!unchanged) {
      if(tail&&last>tail.at+.067&&time>last&&keys.length<958) keys.push({...tail,at:last});
      const prev=keys.at(-1);
      if(prev&&(time===prev.at||keys.length>=960||keys.length>1&&Math.floor(time*30)===Math.floor(prev.at*30))) {
        keys[keys.length-1]=key;
      } else keys.push(key);
    }
    last=time;
  }
  push(at,view,aim);
  return {push,finish({hold,branch,cut=null,aim:locked}) {
    return shotInput({hold:Math.round(hold*1e9)/1e9,branch,cut,aim:locked,keys});
  }};
}

function viewAt(keys,t) {
  let lo=0,hi=keys.length;
  while(hi-lo>1) {
    const mid=(lo+hi)>>1;
    if(keys[mid].at<=t) lo=mid;
    else hi=mid;
  }
  const a=keys[lo],b=keys[hi];
  if(!b) return a;
  const u=clamp((t-a.at)/(b.at-a.at),0,1),mix=(v,w)=>v+(w-v)*u;
  return {yaw:mix(a.yaw,b.yaw),pitch:mix(a.pitch,b.pitch),zoom:mix(a.zoom,b.zoom),
    aim:a.aim&&b.aim?a.aim.map((v,i)=>mix(v,b.aim[i])):a.aim};
}

export function shotMoment(shot,seconds,turn=0) {
  const {plan,rate,record,layout,offset}=shot;
  const t=seconds*rate,sample=replayAt(plan,t);
  const key=viewAt(record.keys,t),view={yaw:key.yaw+offset.yaw+turn,
    pitch:clamp(key.pitch+offset.pitch,-1.54,1.54),zoom:clamp(key.zoom*offset.zoom,.55,2.6),ortho:false};
  const aim=layout?((sample.signal==='charge'?key.aim:record.aim)??defaultAim(layout,plan.branch)):null;
  return {...directContact(sample,view,record.camera),aim};
}

export function shotPicture(project,shot,seconds,width,height,turn=0) {
  const {sample,view,aim}=shotMoment(shot,seconds,turn);
  const cam=shotCamera(project,shot.layout,aim,sample,view,width,height);
  return {cam,time:sample.time};
}
