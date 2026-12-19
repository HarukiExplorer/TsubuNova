import {tr} from './i18n.mjs';
import {protectLocked} from './editing.mjs';
import {limits,validate,serializeProject} from './project.mjs';
import {selection} from './editing.mjs';
import {follows,timeline,continuous} from './timing.mjs';

// Each row pairs an accent and a tail. Motion and light ratios are relative
// to the input, so small sparks stay small next to a large emitter.
export const themes=[
  ['ember','#ff6925','#ffd077',1.19,1.08,1.13],
  ['frost','#68e5ff','#b8baff',.83,.88,1.03],
  ['storm','#8897ff','#e4fbff',1.38,1.16,1.31],
  ['void','#ab54ff','#ff78cf',.76,.78,.76],
  ['venom','#c3ff44','#28c892',.91,.94,.91],
  ['sun','#ffdb54','#fff4cc',1.03,1.04,1.26],
  ['tide','#2db3ff','#67ffd9',.86,1.21,1.02],
  ['wind','#70ffc7','#d8ffff',1.24,1.29,.84],
  ['petal','#ffa3d8','#ffdfc7',.72,.91,1.14]
];
export const dimensions=['palette','motion','light','timing'];
const random=seed=>()=>{
  seed=(Math.imul(seed,1664525)+1013904223)>>>0;
  return seed/4294967296;
};
const clamp=(n,min,max)=>Math.max(min,Math.min(n,max));
const blend=(a,b,k)=>a*(1-k)+b*k;
const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
function paint(from,to,amount,tone) {
  const color=rgb(from),palette=rgb(to);
  const value=Math.max(...color)/255;
  const light=clamp(.23+.77*value+tone,0,1);
  return '#'+color.map((v,i)=>Math.round(blend(v,palette[i]*light,amount)).toString(16).padStart(2,'0')).join('');
}
function scale(layer,key,ratio,amount) {
  const [,lo,hi,step]=limits[key],v=layer[key];
  const n=clamp(blend(v,v*ratio,amount),lo,hi);
  layer[key]=step===1?Math.round(n):+n.toFixed(5);
}
function isolated(p,allowed) {
  // Do not retime or move any ancestor whose animation feeds a fixed layer.
  const free=new Set(allowed);
  for(let i=0;i<p.layers.length;i++) {
    if(allowed.has(i)) continue;
    for(let k=p.layers[i].trigger;k>=0;k=p.layers[k].trigger) free.delete(k);
  }
  return free;
}

// Pick a shared time within an active layer when a stopped editor is
// resting on the first or last frame of a burst.
export function variationTime(p,time) {
  const layers=timeline(p.layers).filter(l=>l.enabled&&(l.delay??0)<p.duration);
  const active=(l,t)=>t>(l.delay??0)&&(continuous(l)||t<(l.delay??0)+l.life+(l.linger??0));
  if(time>0&&time<p.duration&&layers.some(l=>active(l,time))) return time;
  let best=p.duration*.4,score=-1;
  for(const layer of layers) {
    const start=layer.delay??0;
    const stamp=start+.36*Math.min(layer.life,p.duration-start);
    const count=layers.reduce((sum,l)=>sum+(active(l,stamp)?continuous(l)?1:2:0),0);
    if(count>score) {best=stamp;score=count;}
  }
  return best;
}

export function variations(project,{indices,seed=project.seed,amount=.85,change=dimensions}={}) {
  validate(project);
  if(!Number.isInteger(seed)||seed<0||seed>999999||!Number.isFinite(amount)||amount<.05||amount>1||
     !Array.isArray(change)||!change.length||new Set(change).size!==change.length||
     change.some(k=>!dimensions.includes(k))) throw Error(tr('variants.invalid'));
  if(indices!==undefined&&!Array.isArray(indices)) throw Error(tr('tracks.selection'));
  const list=indices??project.layers.flatMap((l,i)=>l.locked?[]:[i]);
  if(!list.length) throw Error(tr('variants.noLayers'));
  const chosen=selection(project,list),free=isolated(project,chosen);
  const before=timeline(project.layers),active=k=>change.includes(k);
  const original=serializeProject(project);
  return themes.map(([id,accent,tail,rate,width,gain],slot)=>{
    const next=structuredClone(project);
    const jitter=random(seed^Math.imul(slot+1,0x9e3779b9));
    for(const [i,l] of next.layers.entries()) {
      const noise=jitter()-.5,tint=jitter()-.5,mix=jitter();
      if(!chosen.has(i)) continue;
      if(active('palette')) {
        l.color=paint(l.color,accent,amount,tint*.18);
        l.endColor=paint(l.endColor,tail,amount,noise*.17);
      }
      if(active('light')) scale(l,'glow',gain*(1+noise*.32),amount);
      if(!free.has(i)) continue;
      if(active('motion')) {
        scale(l,'size',1+(width-1)*.58+noise*.26,amount);
        scale(l,'turns',rate*(1+tint*.48),amount);
        scale(l,'spread',width*(.84+.32*mix),amount);
        if(!follows(l)) scale(l,'radius',width*(1+noise*.21),amount);
      }
      // Change the duration of individual bursts without pushing an event
      // past the end of the clip. Keep continuous loops on their period.
      if(active('timing')&&!follows(l)&&!continuous(l)) {
        scale(l,'life',1/(rate*(.89+.22*mix)),amount);
        const available=project.duration-(before[i].delay??0)-(l.linger??0);
        l.life=Math.min(l.life,Math.max(project.layers[i].life,+available.toFixed(5)));
      }
    }
    if(active('timing')){
      const after=timeline(next.layers);
      const cropped=after.some((l,i)=>{
        const end=a=>(a.delay??0)+a.life+(a.linger??0);
        return (l.delay??0)>Math.max(before[i].delay??0,project.duration-.005)||
          end(l)>Math.max(end(before[i]),project.duration)+1e-5;
      });
      if(cropped) for(const i of chosen) next.layers[i].life=project.layers[i].life;
    }
    try {
      protectLocked(project,validate(next));
      return {id,slot,project:next,changed:original!==serializeProject(next)};
    } catch(error) {
      return {id,slot,error:error.message};
    }
  });
}
