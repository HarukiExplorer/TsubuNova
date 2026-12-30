import {tr} from './i18n.mjs';
import {validate,validatedSnapshot,serializeProject,limits,canTessellate} from './project.mjs';
import {timeline,follows} from './timing.mjs';

const round=n=>+n.toFixed(5);
const bounded=(n,[,min,max])=>round(Math.max(min,Math.min(max,n)));
export function selection(p,indices,{allowLocked=false}={}) {
  if(!p||!Array.isArray(indices)||!indices.length||indices.length>p.layers.length||
    new Set(indices).size!==indices.length||
    indices.some(i=>!Number.isInteger(i)||i<0||i>=p.layers.length)) throw Error(tr('tracks.selection'));
  if(!allowLocked&&indices.some(i=>p.layers[i].locked)) throw Error(tr('tracks.protected'));
  return new Set(indices);
}
export const members=(p,index)=>p.layers[index]?.group?
  p.layers.flatMap((l,i)=>l.group===p.layers[index].group?[i]:[]):[index];

export function setGroup(p,indices,name) {
  const next=structuredClone(p);
  for(const i of selection(p,indices)) {
    if(name==null) delete next.layers[i].group;
    else next.layers[i].group=name.trim();
  }
  return validate(next);
}
// Parts may repeat. Give each instance a distinct name, including after append.
export function groupParts(p,first,parts) {
  const next=structuredClone(p),names=new Set(p.layers.map(l=>l.group));
  let cursor=first;
  for(const {name,count} of parts) {
    let group=name.slice(0,44);
    for(let n=2;names.has(group);n++) group=name.slice(0,44)+' '+n;
    names.add(group);
    for(let i=0;i<count;i++) next.layers[cursor++].group=group;
  }
  if(cursor!==p.layers.length) throw Error(tr('tracks.selection'));
  return validate(next);
}
export function lockLayers(p,indices,locked) {
  const next=structuredClone(p);
  for(const i of selection(p,indices,{allowLocked:true})) {
    if(locked) next.layers[i].locked=true;
    else delete next.layers[i].locked;
  }
  return validate(next);
}
export function soloPreview(p,indices) {
  if(!indices.length) return p;
  const chosen=selection(p,indices,{allowLocked:true});
  return {...p,layers:p.layers.map((l,i)=>({...l,enabled:chosen.has(i)}))};
}
// Compare resolved motion as well as authored fields. A changed ancestor
// can move a locked cue without writing anything to the child itself.
// Call after validation. Explicit unlocks and index renumbering are safe.
export function protectLocked(base,next,removed=[]) {
  if(!base.layers.some(l=>l.locked)) return next;
  const before=timeline(base.layers),after=timeline(next.layers);
  const index=i=>i-removed.filter(n=>n<i).length;
  for(const [i,l] of before.entries()) {
    if(!l.locked) continue;
    const actual=after[index(i)],expected={...l};
    if(l.trigger>=0) expected.trigger=index(l.trigger);
    if(removed.includes(i)||!actual||removed.includes(l.trigger)||
      serializeProject({...actual,locked:true})!==serializeProject(expected))
      throw Error(tr('tracks.lockedChild',{name:l.name}));
  }
  return next;
}

// Commit boundary used by direct manipulation, AI edits and MCP commands.
// Always compare against the state before the edit, even on explicit unlock.
export function checkEdit(base,next,removed=[]) {
  const snapshot=validatedSnapshot(next);
  if(base) protectLocked(base,next,removed);
  return snapshot;
}

export function shiftLayers(p,indices,seconds) {
  const chosen=selection(p,indices);
  if(!Number.isFinite(seconds)) throw Error(tr('tracks.selection'));
  // A selected ancestor already moves this layer, even across an unselected link.
  const roots=indices.filter(i=>{
    for(let j=p.layers[i].trigger;j>=0;j=p.layers[j].trigger) if(chosen.has(j)) return false;
    return true;
  });
  const delays=roots.map(i=>p.layers[i].delay??0);
  const delta=Math.max(-Math.min(...delays),Math.min(seconds,limits.delay[2]-Math.max(...delays)));
  const next=structuredClone(p);
  if(delta) for(const i of roots) next.layers[i].delay=bounded((p.layers[i].delay??0)+delta,limits.delay);
  return protectLocked(p,validate(next));
}
export function resizeLayer(p,i,seconds) {
  selection(p,[i]);
  if(follows(p.layers[i])||!Number.isFinite(seconds)) throw Error(tr('tracks.inherited'));
  const next=structuredClone(p);
  next.layers[i].life=bounded(seconds,limits.life);
  return protectLocked(p,validate(next));
}

// A diamond moves the authored keys at that instant together. Keep progress
// endpoints fixed and leave inherited keys with the parent that owns them.
export function moveKeys(p,i,at,seconds) {
  selection(p,[i]);
  const keys=p.layers[i].keys??[],track=keys.filter(k=>k.at===at);
  if(!track.length||!Number.isFinite(seconds)||track.some(k=>k.channel==='progress'&&(at===0||at===1)))
    throw Error(tr('curve.locked'));
  const others=keys.filter(k=>k.at!==at&&track.some(t=>t.channel===k.channel));
  const min=Math.max(0,...others.filter(k=>k.at<at).map(k=>k.at+.0001));
  const max=Math.min(1,...others.filter(k=>k.at>at).map(k=>k.at-.0001));
  const target=at+seconds/timeline(p.layers)[i].life;
  const next=structuredClone(p);
  const value=seconds&&min<=max?Math.min(max,Math.max(min,round(target))):at;
  for(const k of next.layers[i].keys) if(k.at===at) k.at=value;
  return protectLocked(p,validate(next));
}

export function editTargets(p,scope='all',index=0) {
  if(!p) return undefined;
  if(scope==='all'&&!p.layers.some(l=>l.locked||l.keys?.some(k=>k.handles)||l.mesh||l.texture||l.tessellation||l.travel||l.castRole||l.pose||l.sfx||l.physics?.collider)) return undefined;
  const indices=scope==='all'?p.layers.map((_,i)=>i):scope==='group'?members(p,index):[index];
  const targets=indices.filter(i=>!p.layers[i]?.locked);
  if(!targets.length) throw Error(tr('tracks.protected'));
  return [...selection(p,targets)];
}
// Validate scope on the server too. The model never decides which layers are writable.
export function resolveTargets(p,indices) {
  if(indices===undefined) return editTargets(p);
  return [...selection(p,indices)];
}
export function mergeEdit(base,candidate,indices) {
  const targets=resolveTargets(base,indices);
  validate(candidate);
  // A full-project response has no base to protect: keep locally authored
  // transforms, tessellation and sound verbatim instead of stripping them.
  if(!base) return validate(candidate);
  if(targets&&(candidate.layers.length!==base.layers.length||
    candidate.layers.some((l,i)=>l.name!==base.layers[i].name))) throw Error(tr('tracks.identity'));
  const next=structuredClone(targets?base:candidate);
  if(base?.effectId) next.effectId=base.effectId;
  else delete next.effectId;
  if(base?.markers) next.markers=structuredClone(base.markers);
  else delete next.markers;
  if(base?.skill) next.skill=structuredClone(base.skill);
  else delete next.skill;
  if(base?.audio) next.audio={...base.audio};
  if(base?.lod) next.lod={...base.lod};
  if(base?.look) for(const key of ['contactFade','highlightColor']) {
    if(base.look[key]!==undefined) (next.look??={...base.look})[key]=base.look[key];
  }
  const localFields=['group','locked','mesh','texture','flow','tessellation','travel','castRole','pose','sfx'];
  for(const i of targets??candidate.layers.keys()) {
    const layer=structuredClone(candidate.layers[i]);
    const old=base?.layers[i];
    // A whole-project response is authoritative for locally authored fields;
    // carry over only those the existing layer actually authored. Explicit
    // edit scopes still strip them all from provider output.
    const data=targets?Object.fromEntries(Object.entries(layer).filter(([key])=>!localFields.includes(key))):layer;
    if(!targets&&old) for(const key of localFields)
      if(old[key]!==undefined) data[key]=structuredClone(old[key]);
    // Provider responses only model linear and smooth segments. Keep the
    // entire hand-tuned channel so a control never moves to a different span.
    const tuned=new Set(old?.keys?.filter(k=>k.handles).map(k=>k.channel));
    if(tuned.size) data.keys=[...(data.keys??[]).filter(k=>!tuned.has(k.channel)),
      ...structuredClone(old.keys.filter(k=>tuned.has(k.channel)))];
    if(old?.sfx) data.sfx={...old.sfx};
    if(data.physics) delete data.physics.collider;
    if(old?.physics?.collider) data.physics={...data.physics,collider:{...old.physics.collider}};
    if(old?.travel) data.travel=old.travel;
    if(old?.pose) data.pose={...old.pose};
    if(old?.castRole&&old.name===data.name) data.castRole=old.castRole;
    if(old?.texture) {
      if(data.motion!=='shader') throw Error(tr('tex.shader'));
      data.texture=old.texture;
      if(old.flow) data.flow={...old.flow};
    }
    if(old?.mesh) {
      if(data.motion!=='rock') throw Error(tr('model.rock'));
      data.mesh=old.mesh;
    }
    if(old?.tessellation&&canTessellate(data)) data.tessellation=old.tessellation;
    if(old?.group&&old.name===data.name) data.group=old.group;
    next.layers[i]=data;
  }
  if(targets) {
    validate(next);
    const before=timeline(base.layers),after=timeline(next.layers);
    if(before.some((l,i)=>!targets.includes(i)&&serializeProject(l)!==serializeProject(after[i])))
      throw Error(tr('tracks.dependent'));
  }
  checkEdit(base,next);
  return next;
}
