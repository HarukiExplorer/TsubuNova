// Stable IDs are part of saved runtime data. Append new IDs, never reorder
// existing ones. scripts/runtime.mjs generates the C++ and C# equivalents.
export const motionId=Object.freeze({
  vortex:0,orbit:1,burst:2,fountain:3,rain:4,drift:5,infall:6,horizon:7,wave:8,nova:9,
  fireball:10,ground:11,ice:12,bolt:13,arc:14,surge:15,shader:16,rock:17,volume:18,debris:19,beam:20,blade:21,gather:22
});
export const shapeId=Object.freeze({spark:0,star:1,mist:2,shard:3,dust:4,petal:5});
export const profileId=Object.freeze({shell:0,petals:1,plane:2});
export const channelId=Object.freeze({glow:0,scale:1,color:2,progress:3,heat:4});
export const scalarFields=Object.freeze([
  'size','glow','life','radius','height','turns','spread','trail','gravity','offset','delay'
]);
// One view-aligned core strip and a cylindrical sheath per section, two
// endpoint flares, moving rings and a fixed pool of impact sparks.
const bladeSteps=48;
const beam={BeamSections:32,BeamSides:16,BeamRings:3,BeamSparks:24};
export const runtime=Object.freeze({
  BladeHistory:96,BladeSteps:bladeSteps,BladeQuads:3*bladeSteps,
  ...beam,BeamQuads:beam.BeamSections*(1+beam.BeamSides)+2+beam.BeamRings+beam.BeamSparks,
  MaxLayers:24,MaxParticles:8192,MaxKeys:32,MaxSpatial:6,MaxTextures:3,
  MaxSpatialQuads:3072,RockQuads:1536,TrailSteps:8,SurfaceSectors:96,SurfaceRings:12,
  TextureSteps:64,ShaderSlots:32,RockShaderBase:128,FacingFlag:256,
  ProfileStride:4,MediumSectors:72,MediumRings:12,LowSectors:64,LowRings:8,
  GridMedium:1,GridLow:2,GridAuto:3,GridCompact:4
});
export const defaultLook=Object.freeze({
  quality:'medium',exposure:0,bloom:.8,contrast:1.06,light:1,shadow:1,turbulence:1
});
export const choices=(prefix,ids)=>Object.freeze(Object.fromEntries(
  Object.keys(ids).map(key=>[key,prefix+'.'+key])));
