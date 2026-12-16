// All engines use centimeters, seconds and a Z-up effect space. The radius
// doubles as the opt-in flag in the native layer, so old files take the old path.
export const carriesForces=l=>['vortex','orbit','burst','fountain','rain','drift','nova','arc','surge'].includes(l.motion);
const acceleration=[-980,980,1,'cm/s²'],position=[-500,500,1,'cm'];
export const forceLimits={
  windX:acceleration,windY:acceleration,windZ:acceleration,
  drag:[0,6,.01,'/s'],pull:[-2000,2000,1,'cm/s²'],spin:[-2000,2000,1,'cm/s²'],
  gust:[0,800,1,'cm/s²'],range:[5,1000,1,'cm'],
  x:position,y:position,z:position,floorZ:position,sphere:[0,500,1,'cm'],
  bounce:[0,1,.01,''],friction:[0,1,.01,'']
};
export const forceDefaults={windX:0,windY:0,windZ:0,drag:0,pull:0,spin:0,gust:0,
  range:180,x:0,y:0,z:75,floorZ:0,sphere:0,bounce:.42,friction:.18,ground:false};
export const forceKeys=Object.keys(forceDefaults);
export function forceValues(physics) {
  const f={...forceDefaults,...physics};
  return forceKeys.map(k=>Number(f[k]));
}
export const forceProfiles={
  breeze:{windX:54,windY:12,drag:.62,gust:48},
  attract:{pull:430,drag:1.2},repel:{pull:-335,drag:1.1},
  whirl:{spin:315,pull:180,drag:1.4,gust:35},
  eddies:{gust:220,drag:1.15},
  bounce:{ground:true,bounce:.58,friction:.22,drag:.14},
  deflect:{sphere:34,ground:true,bounce:.56,friction:.15,windX:18,drag:.12}
};
export function forceProfile(id,p) {
  if(!Object.hasOwn(forceProfiles,id)) throw Error('Unknown force profile');
  return {z:p.focus,range:Math.max(20,Math.min(1000,Math.round(p.span*.64))),...forceProfiles[id]};
}
