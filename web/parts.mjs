import {recipes} from './recipes.mjs';
import {collection} from './collections.mjs';
// Each part is a small, self-contained group of ordinary project layers.
// Heights are relative to the group's focus. References use local indices.
import {tr,catalogs} from './i18n.mjs';
import {makeLayer,presets} from './presets.mjs';
import {rockStarter,starter} from './shader.mjs';
import {lookDefaults,limits,validate} from './project.mjs';
import {continuous,timeline} from './timing.mjs';
import {groupParts} from './editing.mjs';
import {replacement,rotateHue} from './part-reuse.mjs';

function fromPreset(name,...indices) {
  const effect=presets.find(p=>p.name===name);
  return indices.map(i=>({...effect.layers[i],offset:effect.layers[i].offset-effect.focus}));
}
const layer=(name,motion,color,endColor,params)=>makeLayer(name,motion,color,endColor,
  {height:0,radius:0,life:3,...params});
const part=(id,group,span,at,...layers)=>({id,group,span,at,layers});
const blossom=`float p = t*tau;
float b = 6*a+2*p+3*r+pi+0.36*sin(6*r+p);
float curl = 1.55*z+0.24*sin(b-3*r+p);
float h = r-0.49-0.33*cos(b+curl)-0.023*sin(2*b+p);
float n = fbm(5*x+z+sin(p),6*y+cos(p));
float g = smoothstep(0.015,0.17,r)*smoothstep(1,0.84,r);
float border = exp(-97*abs(h))+0.45*exp(-107*abs(h+0.045));
float ripples = 0.5+0.5*sin(125*h+10*n-4*z);
float gauze = exp(-9*abs(h+0.015))*(0.27+0.42*n+0.54*ripples);
float fold = exp(-72*abs(h+0.09*sin(b+p)*r));
float stem = exp(-29*abs(h+0.23));
float dust = pow(0.5+0.5*sin(8*b+2*p),13)*exp(-9*abs(r-0.21));
float twist = r*(0.42+sin(3*a+p+1.5*r)) + 0.8*z;
float band = exp(-48*abs(twist+0.2*sin(8*a+2*p)-0.11));
float halo = exp(-24*abs(r-0.45+0.15*sin(3*a+p-0.3*r+1.5*z)));
float glow = (0.13*band + 0.25*halo + border+gauze+0.34*fold+0.21*stem+0.18*dust)*g;
float core = exp(-14*r)+0.13*exp(-9*r);
return vec4(red*glow+core,green*glow+0.22*border*g+0.42*core,blue*glow+0.15*gauze*g+0.15*core,0);`;

const library=[
  part('silk-bloom','light',218,1.15,layer('Silk petals','shader','#ff7492','#ffce75',
    {shader:blossom,surface:'petals',depth:.72,radius:103,turns:1,glow:1.48,life:6})),
  part('solar-trails','motion',292,.78,...fromPreset('Solar Vortex',0,2)),
  part('cyan-fountain','motion',268,.85,...fromPreset('Spirit Bloom',0,2)),
  part('violet-rings','light',267,1.3,...fromPreset('Void Gate',0,1),
    {...fromPreset('Void Gate',7)[0],name:'Violet seal',color:'#9a4fff',endColor:'#9a4fff',glow:.82,offset:-53}),
  part('fireflies','nature',258,.85,...fromPreset('Spirit Bloom',1)),
  part('ion-shell','light',215,1.12,layer('Ion shell','shader','#42bcff','#ab64fc',
    {shader:starter,radius:82,depth:.96,glow:.67,turns:.6,life:6})),
  part('frost-rays','motion',253,.76,...fromPreset('Frost Nova',0,2)),
  part('crystal-core','matter',147,1.1,layer('Crystal core','rock','#8afcff','#4863ff',
    {count:1,shader:rockStarter,size:54,turns:.46,spread:.67,glow:1.56,life:6})),
  part('petal-rain','nature',249,1.4,...fromPreset('Sakura Drift',0,2)),
  part('shock-shell','light',211,.86,layer('Sonic shell','wave','#8affff','#4864ff',
    {count:1,radius:139,surface:'shell',depth:.85,glow:2.5,life:1.65})),
  part('embers','nature',315,1.18,...fromPreset('Ember Fall',0,1)),
  part('ember-cloud','matter',164,.84,layer('Ember cloud','volume','#ffdd75','#be321c',
    {shape:'spark',size:26,count:740,turns:.5,spread:.53,height:38,offset:-20,life:2.2})),
  part('gilded-dust','nature',286,.74,...fromPreset('Solar Vortex',1,4)),
  part('arc-pulse','motion',238,1.44,
    layer('Arcing light','arc','#b19eff','#78fcff',{count:36,trail:.38,spread:.25,radius:112,height:94,offset:-25,size:2.3,life:1}),
    layer('Arrival','burst','#cefbff','#7754ff',{count:184,trigger:0,event:'end',size:2,radius:75,height:68,offset:-25,trail:.18,life:1.2})),
  part('ice-spires','matter',243,.79,layer('Ice spires','ice','#aaf6ff','#2d6ef7',
    {shape:'shard',count:21,radius:81,size:15,height:143,offset:-62,spread:.59,life:2.4})),
  part('stardust','nature',265,.62,...fromPreset('Void Gate',3)),
  part('spark-burst','motion',272,.73,...fromPreset('Frost Nova',1)),
  part('afterglow','light',211,.57,layer('Afterglow','nova','#fff39b','#fc5c27',
    {count:148,size:6,glow:1.6,life:1.8,radius:110,height:110,trail:.15,spread:.48})),
  part('shatter','matter',222,1.1,layer('Fragments','debris','#ffb066','#5f2318',
    {count:54,size:13,glow:3.2,radius:147,height:113,offset:-50,turns:1.75,spread:.82,gravity:-520,life:2.65})),
  part('mist-trail','matter',169,1.32,
    layer('Drifting stone','rock','#a3deff','#8c51ee',{count:1,shader:rockStarter,size:37,glow:2.3,radius:0,height:-65,offset:30,spread:.62,turns:.45,life:2.4}),
    layer('Trailing mist','volume','#aac7ff','#8344d3',{count:495,size:28,shape:'mist',linger:.52,trigger:0,event:'follow',glow:1.23,life:2.4}),
    layer('Veil','orbit','#7db4ff','#c7afff',{count:89,radius:48,turns:1,spread:.53,height:36,life:2.4,size:2.1,trail:.22})),
  ...collection
];

export const partControls={
  scale:{min:.5,max:1.5,step:.05,initial:1,unit:'×'},
  start:{min:0,max:12,step:.05,initial:0,unit:'s'},
  lift:{min:-150,max:150,step:1,initial:0,unit:'cm'},
  intensity:{min:.25,max:2,step:.05,initial:1,unit:'×'},
  hue:{min:-180,max:180,step:1,initial:0,unit:'°'},
  speed:{min:.5,max:2,step:.05,initial:1,unit:'×'}
};
function endTime(layers) {
  return +Math.max(...timeline(layers).map(l=>(l.delay??0)+l.life+(l.linger??0)+Math.max(0,l.sfx?.delay??0))).toFixed(5);
}
// Some fountains already approach the maximum vertical travel. Limit the
// whole part's scale before changing its trajectory or clipping the apex.
function maxScale(layers) {
  let max=partControls.scale.max;
  for(const layer of layers) {
    for(const key of ['x','y','z']) if(layer.pose?.[key]) max=Math.min(max,2000/Math.abs(layer.pose[key]));
    for(const value of Object.values(layer.travel??{})) if(value) max=Math.min(max,1000/Math.abs(value));
    for(const key of ['size','height','radius','gravity']) {
      const value=layer[key];
      if(value) max=Math.min(max,limits[key][value<0?1:2]/value);
    }
  }
  return Math.floor(max*20)/20;
}
// Resolve the source stack once, with local offsets and trigger indices.
// The normal transform path can now move and delay a whole arrangement.
for(const {id,items,at} of recipes) {
  const {layers,span,focus}=composeParts(items);
  for(const layer of layers) layer.offset-=focus;
  library.push({...part(id,'recipes',span,at,...layers),items});
}
export const parts=library.map(({id,group,layers,at,span,items})=>({
  ...(items?{recipe:items}:{}),
  id,group,at,span,color:layers[0].color,duration:endTime(layers),maxScale:maxScale(layers),
  layers:layers.length,particles:layers.reduce((n,l)=>n+l.count,0),
  motions:[...new Set(layers.map(l=>l.motion))]
}));
// Use one set of tile coordinates for the browser and the offline catalog.
const columns=8,rows=Math.ceil(parts.length/columns);
export const partAtlas={
  columns,rows,width:224,height:144,
  size:`${columns*100}% ${rows*100}%`,
  position:i=>`${(i%columns)*100/(columns-1)}% ${Math.floor(i/columns)*100/Math.max(1,rows-1)}%`
};

const byId=new Map(parts.map(p=>[p.id,p]));
export const partById=id=>byId.get(id);
const normalize=text=>text.normalize('NFKC').toLowerCase().replaceAll('-',' ');

// Lazily share matching rules between the browser and MCP. A combination
// also matches the IDs, categories and translated names of its ingredients.
const searchIndex=new Map();
function searchText(p) {
  if(!searchIndex.has(p.id)) {
    const sources=[p,...(p.recipe??[]).map(({id})=>partById(id))];
    const terms=[...p.motions,...sources.flatMap(s=>[s.id,s.group]),
      ...Object.values(catalogs).flatMap(c=>[
        ...sources.flatMap(s=>[c['part.'+s.id],c['parts.'+s.group]]),
        ...p.motions.map(k=>c['motion.'+k])])];
    searchIndex.set(p.id,normalize(terms.join(' ')));
  }
  return searchIndex.get(p.id);
}
export function partSearch(query) {
  const words=normalize(query).split(/\s+/).filter(Boolean);
  return (item,extra='')=>{
    if(!words.length) return true;
    const text=(typeof item==='string'?normalize(item):searchText(item))+' '+normalize(extra);
    return words.every(word=>text.includes(word));
  };
}
// Prefer the entry itself over hits in translations and ingredients.
export function exactOrder(query) {
  const q=normalize(query).trim();
  if(!q) return ()=>2;
  const labels=Object.values(catalogs);
  return id=>normalize(id)===q?0:labels.some(c=>normalize(c['part.'+id]??'')===q)?1:2;
}
export function matchingParts({group,query=''}={}) {
  const match=partSearch(query),rank=exactOrder(query);
  return parts.filter(p=>(!group||group===p.group)&&match(p)).sort((a,b)=>rank(a.id)-rank(b.id));
}
export const listParts=options=>matchingParts(options).map(({id,group,layers,particles,motions,duration,maxScale,recipe})=>
  ({id,name:tr('part.'+id),group,layers,particles,motions:[...motions],duration,maxScale,
    ...(recipe?{recipe:structuredClone(recipe)}:{})}));

// Saved projects keep their normal schema on disk. Resolve focus-relative
// offsets only for composition, exactly as for the built-in library.
export function localPart(id,project) {
  const p=structuredClone(validate(project));
  const layers=p.layers;
  for(const layer of layers) {
    layer.offset-=p.focus;
    delete layer.group;
    delete layer.castRole;
  }
  const at=Math.min(p.duration,Math.min(...timeline(layers).map(l=>(l.delay??0)+l.life*.38)));
  return {id,name:p.name,span:p.span,at,layers,maxScale:maxScale(layers),color:layers[0].color};
}

// Work on a copy so a budget/validation error leaves the original project
// untouched. Only roots get a delay. The event graph supplies child delays.
export function composeParts(items,{base,name,replaceIndex,custom,grouped=false}={}) {
  if(!Array.isArray(items)||!items.length||items.length>24) throw Error(tr('parts.count'));
  const p=base?structuredClone(validate(base)):{
    version:1,name:'New composition',seed:6401,duration:.5,loop:true,focus:80,span:60,look:{...lookDefaults},layers:[]
  };
  const swap=replaceIndex!==undefined?replacement(p,replaceIndex):null;
  if(swap) p.layers=swap.layers;
  const kept=p.layers.length,groups=[];
  if(name!==undefined) p.name=name;
  for(const item of items) {
    const saved=custom?.get(item?.id);
    const source=saved??library.find(part=>part.id===item?.id);
    if(!source||Object.keys(item).some(k=>k!=='id'&&!Object.hasOwn(partControls,k))) throw Error(tr('parts.invalid'));
    const options={};
    for(const [key,{initial,min,max}] of Object.entries(partControls)) {
      const value=Object.hasOwn(item,key)?item[key]:initial;
      if(!Number.isFinite(value)||value<min||value>max||key==='lift'&&!Number.isInteger(value))
        throw Error(tr('parts.range',{key:tr('parts.'+key),min,max}));
      options[key]=value;
    }
    const {scale,start,lift,intensity,hue,speed}=options;
    if(grouped) groups.push({name:saved?.name??tr('part.'+source.id),count:source.layers.length});
    const max=maxScale(source.layers);
    if(scale>max) throw Error(tr('parts.range',{key:tr('parts.scale'),min:partControls.scale.min,max}));
    const first=p.layers.length;
    if(first+source.layers.length>24) throw Error(tr('parts.layersLimit'));
    for(const l of structuredClone(source.layers)) {
      if(speed!==1) {
        l.life=+(l.life/speed).toFixed(6);
        if(l.delay) l.delay=+(l.delay/speed).toFixed(6);
        if(l.linger) l.linger=+(l.linger/speed).toFixed(6);
        if(l.motion==='beam'||l.motion==='blade') l.trail=Math.min(limits.trail[2],+(l.trail/speed).toFixed(6));
      }
      if(hue) for(const key of ['color','endColor']) l[key]=rotateHue(l[key],hue);
      if(l.trigger>=0) l.trigger+=first;
      else if(!saved||start) l.delay=+((l.delay??0)+start).toFixed(5);
      for(const key of ['radius','height','gravity']) l[key]=Math.round(l[key]*scale);
      if(l.pose&&scale!==1) for(const k of ['x','y','z']) l.pose[k]=+(l.pose[k]*scale).toFixed(6);
      if(l.travel&&scale!==1) {
        for(const key of Object.keys(l.travel)) l.travel[key]=+(l.travel[key]*scale).toFixed(6);
      }
      l.offset=Math.round(p.focus+lift+l.offset*scale);
      if(!saved||scale!==1) l.size=Math.max(limits.size[1],+(l.size*scale).toFixed(4));
      if(!saved||intensity!==1) l.glow=Math.max(limits.glow[1],Math.min(limits.glow[2],+(l.glow*intensity).toFixed(4)));
      p.layers.push(l);
    }
    const added=p.layers.slice(first);
    if(!base) p.span=Math.max(p.span,Math.ceil(source.span*scale+2*Math.abs(lift)));
    if(!base||added.some(l=>!continuous(l))||start>=p.duration||saved||speed!==1) {
      const local=added.map(l=>l.trigger>=0?{...l,trigger:l.trigger-first}:l);
      p.duration=Math.max(p.duration,endTime(local));
    }
    if(!p.look&&added.some(l=>l.motion==='volume')) p.look={...lookDefaults};
  }
  const next=grouped?groupParts(p,kept,groups):validate(p);
  return swap?swap.restore(next):next;
}
