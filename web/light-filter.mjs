// Convolve tiny light sources with a pixel footprint. Conserve total light as the
// profile widens, matching the end points shared by consecutive ribbon quads.
export function filterLights(data,cam,h) {
  if(!cam.cinematic) return;
  const pixel=cam.span/h;
  function widen(i,j,k) {
    for(let a=0;a<3;++a) {
      const dx=(data[j+a]-data[i+a])*(k-1)*.5;
      data[i+a]-=dx; data[j+a]+=dx;
    }
  }
  function scale(i) {
    const dx=data[i+10]-data[i],dy=data[i+11]-data[i+1],dz=data[i+12]-data[i+2];
    const w2=.25*(dx*dx+dy*dy+dz*dz);
    return Math.sqrt(1+2.56*pixel*pixel/Math.max(1e-9,w2));
  }
  for(let i=0;i<data.length;i+=40) {
    const kind=data[i+9];
    if(kind>=8 || data[i+8]===0) continue;
    const k=scale(i);
    if(kind>=4) {
      const end=scale(i+20);
      widen(i,i+10,k);widen(i+20,i+30,end);
      for(let j=i;j<i+40;j+=10) data[j+8]*=2/(k+end);
    } else {
      widen(i,i+20,k);widen(i+10,i+30,k);
      for(let j=i;j<i+40;j+=10) data[j+8]/=k*k;
    }
  }
}
