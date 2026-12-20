import {tr} from './i18n.mjs';
import {timeline} from './timing.mjs';

export const castRoles=['launch','charge','flight','trail'];

// Only a complete Cast rig has a launch point independent of its impact.
// Use motion and links so renaming a layer or translating the editor is safe.
function legacyRig({layers}) {
  const [seal,pull,core,tail,dust]=layers;
  if(seal?.motion!=='shader'||pull?.motion!=='infall'||core?.motion!=='shader'||
     tail?.motion!=='arc'||dust?.motion!=='arc') return false;
  const a=core.travel;
  if(!a||a.x>=0||a.y!==0||a.toX!==0||a.toY!==0||a.toZ!==0) return false;
  return [seal,pull].every(({travel:t})=>t&&t.x===a.x&&t.toX===a.x&&t.y===0&&
    t.toY===0&&t.z===a.z&&t.toZ===a.z&&t.lift===0)&&
    [core,tail,dust].every(l=>l.trigger===0&&l.event==='end'&&l.travel)&&
    // Old builds did not store roles. Require the original seal, charge,
    // projectile and one intact arc so editing the second arc is harmless.
    [tail,dust].some(({travel:t})=>t.x===0&&t.y===0&&t.z===a.z&&t.toX===0&&
      t.toY===0&&t.toZ===0&&t.lift===0);
}
// Role names are editor metadata, never executable code. Reject two sources
// or projectiles instead of silently routing a spell to the wrong instance.
function taggedRig(layers) {
  let launch=-1,core=-1,anchors=0,trails=0;
  for(const [i,l] of layers.entries()) {
    if(!l.castRole) continue;
    if(!l.travel) return null;
    switch(l.castRole) {
      case 'launch':
        if(launch!==-1||l.motion!=='shader') return null;
        launch=i;
        anchors|=1<<i;
        break;
      case 'charge':
        if(l.motion!=='infall'&&l.motion!=='gather') return null;
        anchors|=1<<i;
        break;
      case 'flight':
        if(core!==-1||l.motion!=='shader') return null;
        core=i;
        break;
      case 'trail':
        if(l.motion!=='arc') return null;
        trails|=1<<i;
        break;
      default: return null;
    }
  }
  if(launch<0||core<0||layers.some(l=>
    (l.castRole==='flight'||l.castRole==='trail')&&(l.trigger!==launch||l.event!=='end'))) return null;
  return {core,anchors,trails};
}

export function castLayout(p) {
  const {layers}=p;
  if(layers.some(l=>l.castRole)) return taggedRig(layers);
  return legacyRig(p)?{core:2,anchors:3,trails:24}:null;
}
export const castRig=p=>!!castLayout(p);

// A miss can still have unrelated layers appended by the artist.
export function castImpact(p) {
  const layout=castLayout(p);
  if(!layout) return false;
  const {core,anchors,trails}=layout;
  return p.layers.some((l,i)=>{
    if(!l.enabled||i===core||((anchors|trails)&(1<<i))) return false;
    for(let n=0;n<p.layers.length&&l&&l.trigger>=0;n++) {
      if(l.trigger===core) return l.event==='end';
      l=p.layers[l.trigger];
    }
    return false;
  });
}

// Exported simulations store both authored times as float32. Check the
// same exclusive end bound when calculating audio offsets and UI status.
export function castEventTime(p,hit) {
  const layout=castLayout(p);
  if(!layout||hit&&!castImpact(p)) return null;
  const l=timeline(p.layers)[layout.core];
  const t=Math.fround(Math.fround(l.delay??0)+(hit?Math.fround(l.life):0));
  return t>=0&&t<Math.fround(p.duration)?t:null;
}

export function castMessage(p) {
  const state=castStatus(p);
  return state?tr('cast.'+state):'';
}

export function castStatus(p) {
  const layout=castLayout(p);
  if(!layout) return p.layers.some(l=>l.castRole)?'disconnected':null;
  if(castEventTime(p,false)===null) return 'outside';
  if(!castImpact(p)) return 'launch';
  return castEventTime(p,true)===null?'outside':'hit';
}
