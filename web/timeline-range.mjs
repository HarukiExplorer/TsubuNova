const step=.05;
export const markerLimit=32;
export function previewRange(clock,p,end) {
  const r=clock.range;
  if(end!=null||!r||!Number.isFinite(r.start)||!Number.isFinite(r.end)||
    r.start<0||r.end>p.duration||r.end-r.start<step-1e-8) return;
  return r;
}
export function setBoundary(range,side,time,duration) {
  if(!Number.isFinite(time)||time<0||time>duration||!['start','end'].includes(side)) return;
  const next={start:0,end:duration,...range,[side]:+time.toFixed(5)};
  return previewRange({range:next},{duration});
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
