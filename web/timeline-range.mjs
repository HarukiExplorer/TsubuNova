const step=.05;
export const markerLimit=32;
export function previewRange(clock,p,end) {
  const r=clock.range;
  if(end!=null||!r||!Number.isFinite(r.start)||!Number.isFinite(r.end)||
    r.start<0||r.end>p.duration||r.end-r.start<step-1e-8) return;
  if(r.cueId&&!p.markers?.some(({time,cue})=>cue?.id===r.cueId&&time===r.start&&
    cue.end===r.end&&cue.loop===!r.once)) return;
  return r;
}
export function setBoundary(range,side,time,duration) {
  if(!Number.isFinite(time)||time<0||time>duration||!['start','end'].includes(side)) return;
  const next={start:0,end:duration,...range,[side]:+time.toFixed(5)};
  delete next.once;
  delete next.cueId;
  return previewRange({range:next},{duration});
}
// Plain editing notes never create a runtime entry point. Export only
// validated cue fields. Keep labels, including arbitrary Unicode, local.
export function gameCues(project) {
  return (project.markers??[]).filter(m=>m.cue).map(({time,cue:{id,end,loop}})=>({id,start:time,end,loop}));
}
export function changeMarker(p,index,entry) {
  const markers=(p.markers??[]).slice();
  if(index<0) {
    if(markers.length>=markerLimit) return null;
    markers.push(entry);
    markers.sort((a,b)=>a.time-b.time);
  } else {
    if(!markers[index]) return null;
    markers.splice(index,1);
  }
  const next={...p};
  if(markers.length) next.markers=markers;
  else delete next.markers;
  return next;
}

// Preserve the visible position of the playhead during zoom. If the user
// scrolled away from the playhead, zoom around the middle of the window.
export function zoomOrigin(width,scroll,oldSize,newSize,fraction) {
  const x=fraction*oldSize-scroll;
  const pivot=x>=0&&x<=width?x:width/2;
  return Math.min(Math.max(0,newSize-width),Math.max(0,(scroll+pivot)*newSize/Math.max(1,oldSize)-pivot));
}
