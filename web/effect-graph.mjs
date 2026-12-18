import {tr} from './i18n.mjs';
import {detach,events,spatial,timeline} from './timing.mjs';
import {selection} from './editing.mjs';
import {validate,serializeProject} from './project.mjs';

export const canFollow=(p,child,parent)=>spatial(p.layers[child])&&!!p.layers[parent]&&spatial(p.layers[parent]);

// The graph, animation inspector, saved file and runtime all use the same
// layer indices. Never store a parallel list of links or baked timestamps.
export function editLink(p,child,{parent,event,delay,cueAt}={}) {
  selection(p,[child]);
  const source=p.layers[child],before=timeline(p.layers),previous=source.trigger??-1;
  parent??=previous;
  if(!Number.isInteger(parent)||parent< -1||parent>=p.layers.length) throw Error(tr('timing.missing'));
  if(parent===child) throw Error(tr('timing.cycle'));
  const next=structuredClone(p);
  let layer=next.layers[child];
  if(parent<0) {
    if(previous>=0) {
      layer=detach(structuredClone(before[child]));
      if(layer.delay!==before[child].delay) throw Error(tr('flow.long'));
    }
  } else {
    event??=previous>=0?source.event??'start':'end';
    if(!Object.hasOwn(events,event)) throw Error(tr('timing.missing'));
    if(event==='follow'&&!canFollow(p,child,parent)) throw Error(tr('timing.pair'));
    if(event==='follow'&&layer.keys?.some(k=>k.channel==='progress')) throw Error(tr('flow.progress'));
    layer.trigger=parent;
    layer.event=event;
    if(event==='cue') layer.cueAt=cueAt??source.cueAt??.5;
    else delete layer.cueAt;
    if(previous!==parent) layer.delay=0;
  }
  if(delay!==undefined) layer.delay=delay;
  next.layers[child]=layer;
  validate(next);
  const after=timeline(next.layers);
  for(let i=0;i<before.length;i++) {
    if(p.layers[i].locked&&serializeProject(after[i])!==serializeProject(before[i]))
      throw Error(tr('tracks.dependent'));
  }
  return next;
}

// Give every subtree its own rows, even for forward references or muted
// parents. A parent sits halfway between its outermost children.
export function flowLayout(p) {
  const layers=timeline(p.layers),children=layers.map(()=>[]),roots=[];
  p.layers.forEach(({trigger},i)=>(trigger>=0?children[trigger]:roots).push(i));
  const nodes=[],edges=[];
  let rows=0,columns=0;
  function place(i,col) {
    const nested=children[i].map(child=>place(child,col+1));
    const row=nested.length?(nested[0]+nested.at(-1))/2:rows++;
    const {name,enabled,locked=false}=p.layers[i];
    const start=layers[i].delay??0,end=+(start+layers[i].life).toFixed(8);
    nodes[i]={name,enabled,locked,row,col,start,end};
    columns=Math.max(columns,col+1);
    for(const child of children[i]) {
      const {event='start',delay=0,cueAt}=p.layers[child];
      edges.push({parent:i,child,event,delay,...(event==='cue'?{cueAt}:{})});
    }
    return row;
  }
  for(const root of roots) place(root,0);
  return {nodes,edges,rows,columns};
}
