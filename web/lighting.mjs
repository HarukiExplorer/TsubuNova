// The native and managed mesh samplers receive the same Z-up vector as the
// volume solver. Glow and emissive colors stay in their respective materials.
export const rigLimits={
  azimuth:['rig.azimuth',-180,180,1,'°'],elevation:['rig.elevation',-90,90,1,'°'],
  key:['rig.key',0,3,.01,''],fill:['rig.fill',0,2,.01,''],rim:['rig.rim',0,3,.01,''],
  point:['rig.point',0,4,.01,''],x:['rig.x',-500,500,1,'cm'],y:['rig.y',-500,500,1,'cm'],z:['rig.z',-500,500,1,'cm'],
  reach:['rig.reach',5,1000,1,'cm'],pulse:['rig.pulse',0,4,.01,'Hz']
};
export const rigDefaults={azimuth:-52,elevation:53,key:1,fill:1,rim:1,point:0,x:54,y:-65,z:120,reach:140,pulse:0};
export const rigs={
  studio:{azimuth:-48,elevation:42,fill:1.32,key:1.12,rim:.76},
  edge:{azimuth:109,elevation:26,fill:.18,key:1.75,rim:2.14},
  under:{azimuth:-97,elevation:-41,fill:.36,key:1.16,rim:1.18,point:1.65,x:-52,y:-48,z:9,reach:120},
  pulse:{azimuth:164,elevation:47,key:.52,fill:.25,rim:1.36,point:2.84,pulse:1.5}
};
export function lightValues(rig) {
  const f={...rigDefaults,...rig};
  const a=f.azimuth*Math.PI/180,b=f.elevation*Math.PI/180;
  return [Math.cos(a)*Math.cos(b),Math.sin(a)*Math.cos(b),Math.sin(b),
    f.key,f.fill,f.rim,f.point,f.x,f.y,f.z,f.reach,f.pulse];
}
export function volumeLights(rig,time) {
  if(!rig) return [.72,-.77,1.31,1,0,0,0,0,1,1,0,0];
  const [dx,dy,dz,key,fill,,power,x,y,z,reach,pulse]=lightValues(rig);
  const intensity=power*(.68+.32*Math.cos(2*Math.PI*time*pulse));
  return [dx*1.68,dy*1.68,dz*1.68,key,x,y,z,intensity,fill,1/reach,0,1];
}
