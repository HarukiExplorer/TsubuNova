import {capture,differenceCounts,directions,multiview,pack,sequence} from './quality.mjs';
import {drawReport} from './performance.mjs';
import {detailLevels} from '../web/detail.mjs';

const round=n=>+n.toFixed(4);

// The same moments, framing and axes for every tier. Account for the
// timeline too so an isolated impact cannot dominate the measurements.
export async function compareLevels(project,{time,signal,image=true}={}) {
  const width=192,height=108;
  const levels=detailLevels(project);
  const times=sequence(project);
  const timeline=await capture(project,times,width,signal,true);
  const at=time??timeline.reduce((a,b)=>a.info.energy>=b.info.energy?a:b).info.time;
  const axes=multiview(project,{time:at});
  const original=timeline.concat(await capture(project,axes,width,signal,true));
  const rows=[],frames=[];
  for(const {id,project:p,stats,changed,over} of levels) {
    signal?.throwIfAborted();
    const shots=changed?await capture(p,times.concat(axes),width,signal,true):original;
    const cost=drawReport(p,shots);
    let visible=0,different=0;
    for(const [i,{rgb}] of shots.entries()) {
      const diff=differenceCounts(original[i].rgb,rgb,width,height);
      visible+=diff.visible;different+=diff.changed;
    }
    const views=shots.slice(times.length);
    const energy=views.map(v=>v.info.energy),peak=Math.max(...energy);
    rows.push({id,changed,over,...stats,screens:cost.screens,peakFrame:shots[cost.frame].info,
      changedFraction:visible?round(different/visible):null,retention:peak?round(Math.min(...energy)/peak):null});
    if(image) frames.push(...views);
  }
  const sheet=image?pack(frames,width,height,axes.length):{};
  return {image:sheet.image,meta:{layout:sheet.layout,rows,time:at,
    times:times.map(v=>v.time),directions:directions.map(v=>v.direction)}};
}
