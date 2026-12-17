import {tr} from './i18n.mjs';
import {members,selection} from './editing.mjs';
import {parseProject,validate} from './project.mjs';

export const shelfKey='tsubunova.myParts.v1';
export const shelfLimit=24;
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

export function readParts(text) {
  if(text==null) return [];
  if(text.length>2*1024*1024) throw Error(tr('reuse.storage'));
  const entries=JSON.parse(text);
  if(!Array.isArray(entries)||entries.length>shelfLimit) throw Error(tr('reuse.storage'));
  const ids=new Set();
  return entries.map(item=>{
    if(!item||typeof item.id!=='string'||!/^mine-[a-f0-9-]{36}$/.test(item.id)||ids.has(item.id))
      throw Error(tr('reuse.storage'));
    ids.add(item.id);
    return {id:item.id,project:validate(item.project)};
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
