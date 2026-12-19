import {tr} from './i18n.mjs';
import {unitRange} from './timing.mjs';

const round=v=>+v.toFixed(8);
const keep=(v,a,b)=>Math.max(a,Math.min(b,v));
export const pinned=k=>k.channel==='progress'&&(k.at===0||k.at===1);

export function snapAt(at,snap,start,life) {
  if(at<=0||at>=1||!snap) return keep(at,0,1);
  if(snap<0) return keep(round(Math.round(-at*snap)/-snap),0,1);
  const frame=Math.round((start+life*at)*snap);
  return keep(round((frame/snap-start)/life),0,1);
}

// Limit the movement of a whole selection by its nearest unselected
// neighbors. Using the drag origin keeps relative times and levels intact.
export function translateKeys(source,selected,dt,dv) {
  const moving=j=>selected.has(j)&&source[j]&&!pinned(source[j]);
  let left=-1,right=1,down=-4,up=4;
  for(const [j,k] of source.entries()) {
    if(!moving(j)) continue;
    const prev=source[j-1],next=source[j+1];
    const time=k.channel==='progress';
    if(!moving(j-1)) {
      left=Math.max(left,(prev?prev.at+.0001:0)-k.at);
      down=Math.max(down,(time?prev.value:0)-k.value);
    }
    if(!moving(j+1)) {
      right=Math.min(right,(next?next.at-.0001:1)-k.at);
      up=Math.min(up,(time?next.value:unitRange(k.channel)?1:4)-k.value);
    }
  }
  dt=keep(dt,Math.min(0,left),Math.max(0,right));
  dv=keep(dv,down,up);
  return source.map((k,j)=>moving(j)?
    {...k,at:dt?round(k.at+dt):k.at,value:dv?round(k.value+dv):k.value}:k);
}

export function pasteKeys(source,keys,channel,at) {
  if(!keys.length||!Number.isFinite(at)) throw Error(tr('curve.noRoom'));
  const existing=[...source],first=keys[0].at;
  if(channel==='progress'&&!existing.length)
    for(const t of [0,1]) existing.push({channel,at:t,value:t,ease:'linear'});
  const copied=structuredClone(keys).map(k=>({...k,channel,at:round(at+k.at-first)}));
  const track=[...existing,...copied].sort((a,b)=>a.at-b.at);
  if(track.some((k,i)=>k.at<0||k.at>1||k.value>(unitRange(channel)?1:4)||
    (i&&(k.at-track[i-1].at<.00009||channel==='progress'&&k.value<track[i-1].value))))
    throw Error(tr('curve.noRoom'));
  return {track,selected:new Set(copied.map(k=>track.indexOf(k)))};
}
