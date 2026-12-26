import {canPose,poseSchema} from './pose.mjs';
import {castRoles} from './cast.mjs';
import {motionId,shapeId,profileId,choices,runtime,scalarFields,defaultLook} from './runtime-schema.mjs';
import {formats} from './formats.mjs';
import {skillSchema,checkSkill} from './skill.mjs';
import {effectPattern} from './effect-id.mjs';
import {minClip} from './clip.mjs';
import {toneLimits} from './tone.mjs';
import {gestures,styles,soundLimits} from './score.mjs';
import {readTexture,textureLength,textureLimit,textureQuads,flowFields} from './texture.mjs';
import {readMesh} from './geometry.mjs';
import {tr} from './i18n.mjs';
import {markerLimit} from './timeline-range.mjs';
import {rigLimits} from './lighting.mjs';
import {colliderLimits,validateColliders} from './colliders.mjs';
import {carriesForces,forceLimits} from './forces.mjs';
import {travelKeys,handleKeys,carriesTravel,channels,events,timeline,continuous} from './timing.mjs';
import {instructions,requestText} from './prompt.mjs';
export {instructions,requestText};
import {shaderPlan,compileShader} from './shader.mjs';
export const paths=choices('motion',motionId);
export const shapes=choices('shape',shapeId);
export const surfaces=choices('surface',profileId);
export const depthLimit=['surface.depth',.1,1.5,.01,'×'];
export const hasSurface=l=>l.motion==='shader'||l.motion==='wave';
export const depthOf=l=>l.depth??(l.motion==='wave'?.48:.86);
export const surfaceQuads=2*runtime.SurfaceSectors*runtime.SurfaceRings;
export const surfaceGrids=Object.freeze({
  full:{id:0,quads:surfaceQuads},
  medium:{id:runtime.GridMedium,quads:2*runtime.MediumSectors*runtime.MediumRings},
  low:{id:runtime.GridLow,quads:2*runtime.LowSectors*runtime.LowRings},
  compact:{id:runtime.GridCompact,quads:surfaceQuads/4},
  auto:{id:runtime.GridAuto,quads:surfaceQuads}
});
export const gridChoices=choices('grid',surfaceGrids);
export const canTessellate=l=>hasSurface(l)&&l.surface!=='plane'&&!l.texture;
const gridOf=l=>surfaceGrids[l.tessellation??'full'];
// The scalar profile slot also identifies the mesh density for untextured
// curved surfaces. Unset density is byte-compatible with the original API.
const profileValue=l=>profileId[l.surface??'shell']+runtime.ProfileStride*gridOf(l).id;
export const maxQuads=runtime.MaxParticles*runtime.TrailSteps+runtime.MaxSpatial*runtime.MaxSpatialQuads+
  runtime.MaxLayers*surfaceQuads+textureLimit*(2*textureQuads-surfaceQuads);
export function quadCount(l) {
  if(!l.enabled) return 0;
  if(l.motion==='blade') return runtime.BladeQuads;
  if(l.motion==='beam') return runtime.BeamQuads;
  if(l.texture) return textureQuads*(l.surface==='plane'?1:2);
  if(l.mesh) return readMesh(l.mesh).faces;
  if(canTessellate(l)) return gridOf(l).quads;
  const crystal=l.motion==='ice'&&l.shape==='shard';
  return l.count*(l.motion==='rock'?runtime.RockQuads:l.trail>0||l.motion==='debris'||crystal?runtime.TrailSteps:1);
}
export const bladeDefaults=Object.freeze({
  shape:'spark',count:1,size:3.8,radius:94,height:64,turns:.61,spread:.82,trail:.43,gravity:0,life:1.08
});
export function centeredBlade({span=300,focus=75,duration=1.08}) {
  const radius=Math.max(1,Math.min(500,Math.round(.36*span)));
  const life=Math.min(duration,bladeDefaults.life);
  return {...bladeDefaults,radius,height:Math.round(radius*.68),offset:focus,life,
    size:Math.max(.3,Math.round(radius*.4)/10),trail:+(.4*life).toFixed(3)};
}
export const beamDefaults=Object.freeze({
  shape:'spark',count:1,size:4,radius:200,height:0,turns:2,spread:.45,trail:.08,gravity:0
});
export const limits = {
  count:['param.count',1,4096,1,''],
  size:['param.size',0.1,100,0.1,'cm'],
  glow:['param.glow',0.01,8,0.01,''],
  life:['param.life',0.1,20,0.005,'s'],
  radius:['param.radius',0,500,1,'cm'],
  height:['param.height',-500,500,1,'cm'],
  turns:['param.turns',-6,6,0.01,''],
  spread:['param.spread',0,1,0.01,''],
  trail:['param.trail',0,1.5,0.01,'s'],
  gravity:['param.gravity',-980,980,1,'cm/s²'],
  offset:['param.offset',-500,500,1,'cm'],
  delay:['param.delay',0,30,0.005,'s']
};
// New layers and motion changes should fit even in a small project.
export function centeredBeam({span=300,focus=75}) {
  const radius=Math.max(1,Math.min(limits.radius[2],Math.round(.7*span)));
  return {...beamDefaults,radius,offset:focus,size:Math.min(10,Math.max(1,Math.round(radius*.25)/10))};
}
export const globalLimits = {
  seed:['param.seed',0,999999,1,''],
  duration:['param.duration',0.5,30,0.1,'s'],
  focus:['param.focus',-500,500,1,'cm'],
  span:['param.span',20,2000,1,'cm']
};
export const lookDefaults=defaultLook;
export const qualityNames={legacy:'param.legacy',low:'param.low',medium:'param.medium',high:'param.high'};
export const lookLimits={
  exposure:['param.exposure',-3,3,.05,'EV'],bloom:['param.bloom',0,2,.01,''],contrast:['param.contrast',.6,1.6,.01,''],
  light:['param.light',0,3,.01,''],shadow:['param.shadow',0,2,.01,''],turbulence:['param.turbulence',0,2,.01,'']
};
// Local controls can be added without expanding provider-required schemas.
export const finishLimits={
  contactFade:['finish.fade',0,100,.5,'cm'],
  highlightColor:['finish.hue',0,1,.01,'']
};
const number = ([,minimum,maximum,step]) => ({type:step===1?'integer':'number',minimum,maximum});
const numbers = fields => Object.fromEntries(Object.entries(fields).map(([k,v])=>[k, number(v)]));
const object = properties => ({type:'object',properties,required:Object.keys(properties),additionalProperties:false});
const name = {type:'string',pattern:'^[^\\x00-\\x1f]{1,48}$'};
const color = {type:'string',pattern:'^#[a-fA-F0-9]{6}$'};
const bool = {type:'boolean'};
const key=object({channel:{type:'string',enum:Object.keys(channels)},at:{type:'number',minimum:0,maximum:1},
  value:{type:'number',minimum:0,maximum:4},ease:{type:'string',enum:['smooth','linear']}});
const physics=object({...Object.fromEntries(Object.entries(forceLimits).map(([key,range])=>[key,number([key,...range])])),ground:bool});
const layer = object({cueAt:{anyOf:[{type:'number',minimum:0,maximum:1},{type:'null'}]},physics:{anyOf:[physics,{type:'null'}]},linger:{type:'number',minimum:0,maximum:3},trigger:{type:'integer',minimum:-1,maximum:23},event:{type:'string',enum:Object.keys(events)},
  keys:{type:'array',items:key,minItems:0,maxItems:runtime.MaxKeys},name,enabled:bool,motion:{type:'string',enum:Object.keys(paths)},shape:{type:'string',enum:Object.keys(shapes)},
  surface:{type:'string',enum:Object.keys(surfaces),description:'Geometry for shader and wave. Prefer shell or petals for all-angle effects. Use plane only by request. Use shell on unrelated layers.'},
  depth:{...number(depthLimit),description:'Axial extent of a 3D shell or petal fold, typically 0.86. Applies only to shader and wave.'},
  color,endColor:color,shader:{type:'string',description:'Scalar GLSL body for motion shader, optional 3D material on volume or rock, empty string on other layers.'},...numbers(limits)});
const look=object({rig:{anyOf:[object(numbers(rigLimits)),{type:'null'}]},quality:{type:'string',enum:Object.keys(qualityNames)},...numbers(lookLimits)});
export const generationSchema = object({look,version:{type:'integer',enum:[formats.project]},name,...numbers(globalLimits),loop:bool,
  layers:{type:'array',items:layer,minItems:1,maxItems:runtime.MaxLayers}});

// Older projects omit the start time. Keep their serialized representation and IDs stable.
export const schema=structuredClone(generationSchema);
schema.properties.skill=skillSchema(object);
schema.properties.markers={type:'array',maxItems:markerLimit,minItems:1,
  items:object({name,time:{type:'number',minimum:0,maximum:30}})};
schema.properties.markers.items.properties.cue=object({
  id:{type:'string',pattern:effectPattern,description:'Unique ID for TriggerEvent. Lowercase ASCII, 1 to 48 characters.'},
  end:{type:'number',minimum:.05,maximum:30,description:'Exclusive end, at least 50 ms after the marker and within the clip.'},
  loop:bool
});
const localKey=schema.properties.layers.items.properties.keys.items.properties;
localKey.ease.enum.push('bezier');
localKey.handles={type:'array',items:{type:'integer',minimum:0,maximum:100},minItems:4,maxItems:4,
  description:'Required only for bezier. Outgoing segment controls x1, y1, x2, y2 in percent.'};
schema.properties.effectId={type:'string',pattern:effectPattern,description:'Stable game ID. Pin before renaming or updating an exported effect.'};
Object.assign(schema.properties.layers.items.properties,{group:name,locked:bool,pose:poseSchema,
  castRole:{type:'string',enum:[...castRoles],description:'Binding authored by the Cast tool. Independent layer copies omit this role.'},
  tessellation:{type:'string',enum:Object.keys(surfaceGrids),description:'Mesh density on untextured curved wave and shader layers. Auto uses the project LOD range.'},
  travel:{...object(Object.fromEntries(travelKeys.map(k=>[k,{type:'number',minimum:-1000,maximum:1000}]))),
    description:'Centimeters relative to the layer offset. On a beam these are fixed endpoints (x,y,z) and (toX,toY,toZ) that override radius and height. Lift bows the path at its midpoint.'},
  flow:{...object({...flowFields,mirror:bool}),
    description:'Image only. Tile count, signed U and V periods per lifetime, ripple strength and mirror mode.'},
  texture:{type:'string',maxLength:textureLength,description:'Embedded emissive drawing on a shader layer.'},
  mesh:{type:'string',maxLength:40968,description:'Compact static geometry on rock layers, set in the editor.'}});
const audio=object({match:bool,style:{type:'string',enum:styles},take:{type:'integer',minimum:0,maximum:7},
  ...Object.fromEntries(['attack','body','detail','space'].map(key=>[key,{type:'number',minimum:0,maximum:2}]))});
const tone=object(Object.fromEntries(Object.entries(toneLimits).map(([k,range])=>[k,number([k,...range])])));
tone.required=[];
const sfx=object({tone,voice:{type:'string',enum:['auto','silent','sample',...Object.keys(gestures)]},
  trim:object({start:number(['start',0,30]),end:number(['end',0,30])}),
  sample:{type:'string',pattern:'^[a-f0-9]{64}$'},repeat:bool,
  ...Object.fromEntries(Object.entries(soundLimits).map(([k,[minimum,maximum]])=>[k,{type:'number',minimum,maximum}]))});
audio.required=[];sfx.required=[];
schema.properties.audio=audio;
schema.properties.layers.items.properties.sfx=sfx;
for(const k of handleKeys) schema.properties.layers.items.properties.travel.properties[k]={
  type:'number',minimum:-1000,maximum:1000,
  description:'Offset in cm of the outgoing or incoming cubic control point from the default arc.'
};
// Runtime distances in meters. These are authored locally and inherited on AI edits.
const meters={type:'number',minimum:0,maximum:1000};
schema.properties.lod={anyOf:[object({start:meters,end:meters}),{type:'null'}]};
const localForces=schema.properties.layers.items.properties.physics.anyOf[0];
localForces.required=[];
localForces.properties.collider={...object({kind:{type:'string',enum:['wall','mesh']},
  mesh:{type:'string',maxLength:40968},
  ...Object.fromEntries(Object.entries(colliderLimits).map(([key,range])=>[key,number([key,...range])]))}),required:['kind']};
schema.required=schema.required.filter(k=>k!=='look');
schema.properties.look.required=schema.properties.look.required.filter(k=>k!=='rig');
schema.properties.look.properties.rig.anyOf[0].required=[];
Object.assign(schema.properties.look.properties,numbers(finishLimits));
schema.properties.layers.items.required=schema.properties.layers.items.required.filter(k=>!['delay','shader','trigger','event','cueAt','keys','linger','surface','depth','physics'].includes(k));

function check(v,s,k) {
  const fail = msg => { throw Error(k+' '+msg); };
  if(s.anyOf) {
    if(v!==null) check(v,s.anyOf[0],k);
    return;
  }
  switch(s.type) {
    case 'object':
      if(!v || typeof v!=='object' || Array.isArray(v)) fail(tr('project.object'));
      for(const key of Object.keys(v)) if(!Object.hasOwn(s.properties,key)) fail(tr('project.unknown',{field:key}));
      for(const key of Object.keys(s.properties))
        if(Object.hasOwn(v,key)||s.required.includes(key)) check(v[key],s.properties[key],k+'.'+key);
      break;
    case 'array':
      if(!Array.isArray(v) || v.length<s.minItems || v.length>s.maxItems) fail(tr('project.items',{min:s.minItems,max:s.maxItems}));
      v.forEach((x,i)=>check(x,s.items,k+'['+i+']'));
      break;
    case 'integer':
    case 'number':
      if(!Number.isFinite(v) || (s.type==='integer'&&!Number.isInteger(v))) fail(s.type==='integer'?tr('project.integer'):tr('project.number'));
      if(v<s.minimum || v>s.maximum) fail(tr('project.range',{min:s.minimum,max:s.maximum}));
      break;
    case 'string':
      if(typeof v!=='string'||(!v.trim()&&!k.endsWith('.shader'))||(s.pattern&&!new RegExp(s.pattern).test(v))) fail(tr(s.pattern===color.pattern?'project.color':s.pattern?'project.text':'project.string'));
      break;
    case 'boolean': if(typeof v!=='boolean') fail(tr('project.boolean'));
  }
  if(s.enum&&!s.enum.includes(v)) fail(tr('project.choice',{list:s.enum.join(', ')}));
}
export function lodFraction(lod,distance) {
  if(!lod||!(distance>lod.start)) return 0;
  return Math.min(1,(distance-lod.start)/(lod.end-lod.start));
}
export const total = p => p.layers.reduce((n,l)=>n+l.count,0);
export function validate(p) {
  validatedSnapshot(p);
  return p;
}
// The editor also needs the exact bytes checked against the project limit.
export function validatedSnapshot(p) {
  check(p,schema,'VFX');
  const ids=new Set();
  for(const {time,cue} of p.markers??[]) if(cue) {
    if(cue.end>p.duration||cue.end-time<.05-1e-8) throw Error(tr('cue.bounds'));
    if(ids.has(cue.id)) throw Error(tr('cue.duplicate'));
    ids.add(cue.id);
  }
  checkSkill(p);
  for(const {sfx} of p.layers) if(sfx) {
    const linked=sfx.voice==='sample';
    if(sfx.trim&&(!linked||sfx.trim.end-sfx.trim.start<minClip-1e-8)) throw Error(tr('sound.badTrim'));
    if(linked!==Object.hasOwn(sfx,'sample')||(!linked&&sfx.repeat!==undefined)) throw Error(tr('sound.badLink'));
  }
  if(p.lod&&p.lod.end-p.lod.start<.1-1e-8) throw Error(tr('lod.range'));
  if(p.layers.some(l=>l.tessellation!==undefined&&!canTessellate(l))) throw Error(tr('grid.invalid'));
  validateColliders(p.layers);
  if(p.layers.some(l=>l.physics&&!carriesForces(l))) throw Error(tr('force.unsupported'));
  if(p.layers.some(l=>l.shape==='dust'&&l.motion!=='volume')) throw Error(tr('project.dust'));
  if(p.layers.some(l=>l.shape==='petal'&&(!continuous(l)||l.trail!==0))) throw Error(tr('project.petal'));
  const effective=timeline(p.layers);
  if(effective.some(l=>l.keys?.length>runtime.MaxKeys)) throw Error(tr('project.keys'));
  shaderPlan([p]);
  const spatial=p.layers.filter(l=>['rock','volume','debris'].includes(l.motion));
  if(spatial.length>runtime.MaxSpatial) throw Error(tr('project.spatial'));
  if(p.layers.some(l=>l.motion==='blade'&&l.count!==1)) throw Error(tr('blade.single'));
  if(p.layers.some(l=>l.motion==='beam'&&l.count!==1)) throw Error(tr('beam.single'));
  if(p.layers.some(l=>l.pose&&!canPose(l))) throw Error(tr('pose.lens'));
  if(p.layers.some(l=>l.travel&&!carriesTravel(l))) throw Error(tr('travel.invalid'));
  if(p.layers.some(l=>l.flow&&!l.texture)) throw Error(tr('uv.invalid'));
  const textures=p.layers.filter(l=>l.texture!==undefined);
  if(textures.length>textureLimit) throw Error(tr('tex.count'));
  for(const l of textures) {
    if(l.motion!=='shader') throw Error(tr('tex.shader'));
    readTexture(l.texture);
  }
  for(const l of p.layers) if(l.mesh!==undefined) {
    if(l.motion!=='rock') throw Error(tr('model.rock'));
    readMesh(l.mesh);
  }
  for(const l of spatial) {
    if(l.trail!==0) throw Error(tr('project.trails'));
    if(l.motion==='debris'&&l.count>192) throw Error(tr('project.debris'));
    if(l.motion==='rock'&&l.count!==1) throw Error(tr('project.stone'));
    if(l.motion==='volume'&&l.count>2048) throw Error(tr('project.volume'));
  }
  if(total(p)>runtime.MaxParticles) throw Error(tr('project.budget'));
  const text=serializeProject(p);
  if(new TextEncoder().encode(text).byteLength>65536) throw Error(tr('project.size'));
  return text;
}
// Shared canonical representation for immutable revision IDs, UI and ZIP exports.
export const serializeProject=p=>JSON.stringify(p,(_,obj)=>
  obj && typeof obj==='object' && !Array.isArray(obj)
    ? Object.fromEntries(Object.keys(obj).sort().map(k=>[k,obj[k]])) : obj,2)+'\n';
export function parseProject(text) {
  if(text.length>65536) throw Error(tr('main.fileSize'));
  try { return validate(JSON.parse(text.trim().replace(/^```(?:json)?\s*|\s*```$/gi,''))); }
  catch(e) { if(e instanceof SyntaxError) throw Error(tr('project.syntax')); throw e; }
}
const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);
export function fields(l,slot=0,look=null) {
  const shape=shapeId[l.shape];
  // Request normals only for programs that read the angle. The flag is a
  // multiple of ShaderSlots so the palette index stays the same.
  const facing=l.motion==='shader'&&!l.texture&&l.shader&&compileShader(l.shader).facing?runtime.FacingFlag:0;
  const style=l.motion==='shader'?facing+slot+runtime.ShaderSlots*shape:l.motion==='rock'&&l.shader?runtime.RockShaderBase+slot:shape;
  return [motionId[l.motion],style,l.enabled?l.count:0,...rgb(l.color),...rgb(l.endColor),
    ...scalarFields.map(k=>l[k]??0),
    l.motion==='volume'?(l.linger??0):0,look&&look.quality!=='legacy'?look.turbulence:0,l.obstacle??0,
    hasSurface(l)?depthOf(l):0,hasSurface(l)?profileValue(l):0];
}
export function requireShader(p,required) {
  if(required&&!timeline(p.layers).some(l=>l.enabled&&((l.motion==='shader'&&l.radius>0)||(['volume','rock'].includes(l.motion)&&l.shader))&&(l.delay??0)<p.duration))
    throw Error(tr('project.missingShader'));
  return p;
}
export const handoff = (prompt,base,custom=false,targets) => instructions+'\nJSON Schema:\n'+JSON.stringify(schema)+'\nInput:\n'+requestText(prompt,base,custom,targets);
