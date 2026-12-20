import {tr} from './i18n.mjs';
import {follows} from './timing.mjs';
import {canPose,defaultPose,poseLimits} from './pose.mjs';
import {validate} from './project.mjs';
import {protectLocked} from './editing.mjs';

// Preview immediately, but keep a slider gesture as one history entry.
export function posePanel(root,p,i,{el,button,slider,sync,record,refresh,notice}) {
  const layer=p.layers[i];
  if(!canPose(layer)) return;
  if(follows(layer)) {
    root.append(el('p','spatial-help',tr('pose.follows')));
    return;
  }
  const state={...defaultPose,...layer.pose};
  const box=el('details','path-block');
  box.id='layer-transform';
  box.append(el('summary','',tr('pose.title')),el('p','spatial-help',tr('pose.about')));
  function apply(value) {
    const layers=p.layers.slice();
    const next={...layer};
    if(value) next.pose={...value};
    else delete next.pose;
    layers[i]=next;
    try {
      protectLocked(p,validate({...p,layers}));
    } catch(e) {
      notice(e.message);refresh();
      return false;
    }
    if(value) layer.pose=next.pose;
    else delete layer.pose;
    sync();
    return true;
  }
  for(const [key,[min,max]] of Object.entries(poseLimits)) {
    const scale=key==='scale',rotation=key.startsWith('r');
    const label=scale?tr('pose.scale'):tr(rotation?'pose.rotate':'pose.move')+' '+key.at(-1).toUpperCase();
    const row=slider(state,key,[label,min,max,scale?.01:.1,scale?'×':rotation?'°':'cm'],()=>apply(state),record);
    row.dataset.pose=key;box.append(row);
  }
  const reset=button(tr('pose.reset'),()=>{
    if(layer.pose&&apply(null)) {record();refresh();}
  },'code-edit','undo');
  reset.id='reset-transform';box.append(reset);
  root.append(box);
}
