import {tr} from './i18n.mjs';
import {detach,timeline} from './timing.mjs';
import {members,selection} from './editing.mjs';
import {parseProject,validate} from './project.mjs';

export const shelfKey='tsubunova.myParts.v1';
// Limit for the original localStorage format, multi-file imports and public packs.
export const shelfLimit=24;
export const localLimit=512;
export const targetName=(p,i)=>p.layers[i].group??p.layers[i].name;

// Only self-contained selections are portable. Keep links as local indices,
// including parents that come later than their children in the layer list.
function subset(layers,indices) {
  const positions=new Map(indices.map((old,i)=>[old,i]));
  return indices.map(i=>{
    const copy=structuredClone(layers[i]);
    if(copy.trigger>=0) {
      if(!positions.has(copy.trigger)) throw Error(tr('reuse.link'));
      copy.trigger=positions.get(copy.trigger);
    }
    return copy;
  });
}

export function extractPart(p,index,name) {
  validate(p);
  selection(p,[index],{allowLocked:true});
  const layers=subset(p.layers,members(p,index));
  return validate({...structuredClone(p),name:name??targetName(p,index),layers});
}

// Collect descendants in authored order, including children stored before
// the selected root. The source project is never unlinked or regrouped.
export function branchIndices(p,root) {
  validate(p);
  selection(p,[root],{allowLocked:true});
  const included=i=>{
    for(let j=i;j>=0;j=p.layers[j].trigger) if(j===root) return true;
    return false;
  };
  return p.layers.flatMap((_,i)=>included(i)?[i]:[]);
}

export function selectionStart(resolved,indices) {
  return Math.min(...indices.map(i=>{
    const l=resolved[i];
    return Math.max(0,+((l.delay??0)+Math.min(0,lead(l))).toFixed(8));
  }));
}
const lead=l=>l.enabled&&l.sfx?.voice!=='silent'?l.sfx?.delay??0:0;

// Crossing edges become local roots with the resolved path and timing.
// Rebase once across the whole selection, not once per disconnected branch.
export function extractSelection(p,indices,name) {
  validate(p);
  const chosen=selection(p,indices,{allowLocked:true});
  const order=p.layers.flatMap((_,i)=>chosen.has(i)?[i]:[]);
  const resolved=timeline(p.layers);
  const start=selectionStart(resolved,order);
  const layers=order.map(i=>{
    const source=p.layers[i];
    if(chosen.has(source.trigger)) return {...structuredClone(source),trigger:order.indexOf(source.trigger)};
    const delay=+((resolved[i].delay??0)-start).toFixed(8);
    if(delay>30) throw Error(tr('flow.long'));
    return {...detach(structuredClone(resolved[i])),delay};
  });
  const end=Math.max(...order.map(i=>{
    const l=resolved[i];
    return (l.delay??0)+l.life+(l.linger??0)+Math.max(0,lead(l));
  }));
  const duration=Math.max(.5,Math.min(30,+((p.loop?Math.max(p.duration,end):end)-start).toFixed(8)));
  const result=validate({...structuredClone(p),name:name??p.layers[order[0]].name,duration,layers});
  return {project:result,indices:order,start};
}

export function replacement(p,index) {
  const removed=members(p,index),chosen=selection(p,removed);
  subset(p.layers,removed);
  const keep=p.layers.map((_,i)=>i).filter(i=>!chosen.has(i));
  const layers=subset(p.layers,keep),first=removed[0];
  // Compose at the tail first. Reinsert once we know the new layer count.
  // Reindex both the untouched layers and the replacement's internal links.
  return {layers,first,restore(next) {
    const order=next.layers.map((_,i)=>i);
    order.splice(first,0,...order.splice(keep.length));
    return validate({...next,layers:subset(next.layers,order)});
  }};
}

// Package credits are plain text. They travel with an imported shelf entry
// but never enter project data, shaders, paths, or standalone JSON exports.
export function partCredit(raw) {
  function field(value,limit,required=true) {
    if(typeof value!=='string'||value.length>limit||required&&!value.trim()||
      /[\p{Cc}\p{Cf}]/u.test(value)) throw Error(tr('pack.metadata'));
    return value.trim();
  }
  return {title:field(raw?.title,64),author:field(raw?.author,64),
    license:field(raw?.license,128),credits:field(raw?.credits??'',512,false)};
}

export function readParts(text) {
  if(text==null) return [];
  if(text.length>2*1024*1024) throw Error(tr('reuse.storage'));
  return checkParts(JSON.parse(text),shelfLimit);
}

export function checkParts(entries,limit=localLimit) {
  if(!Array.isArray(entries)||entries.length>limit) throw Error(tr('reuse.storage'));
  const ids=new Set();
  return entries.map(item=>{
    if(!item||typeof item.id!=='string'||!/^mine-[a-f0-9-]{36}$/.test(item.id)||ids.has(item.id))
      throw Error(tr('reuse.storage'));
    ids.add(item.id);
    return {id:item.id,project:validate(item.project),...(item.credit===undefined?{}:{credit:partCredit(item.credit)})};
  });
}

export function writeParts(storage,previous,next) {
  const text=JSON.stringify(next);
  readParts(text);
  try {
    if(storage.getItem(shelfKey)!==previous) throw Error();
    storage.setItem(shelfKey,text);
  } catch {throw Error(tr('reuse.storage'));}
  return text;
}

export async function importPart(file) {
  if(file.size>65536) throw Error(tr('main.fileSize'));
  return parseProject(await file.text());
}

// Hue rotation leaves black, white and each channel's light/dark limits intact.
export function rotateHue(hex,degrees) {
  if(!degrees) return hex;
  const rgb=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
  const [r,g,b]=rgb,high=Math.max(...rgb),low=Math.min(...rgb),range=high-low;
  if(!range) return hex;
  const h=high===r?(g-b)/range:high===g?2+(b-r)/range:4+(r-g)/range;
  const wheel=(h+degrees/60+12)%6;
  return '#'+[5,3,1].map(offset=>{
    const k=(wheel+offset)%6;
    const v=high-range*Math.max(0,Math.min(k,4-k,1));
    return Math.round(v).toString(16).padStart(2,'0');
  }).join('');
}
