import {tr} from './i18n.mjs';
import {forceDefaults} from './forces.mjs';
import {makeLayer} from './presets.mjs';
import {smoothKeys} from './timing.mjs';
import {defaultPose,minus} from './pose.mjs';
import {alignZ,checkResponse,legs} from './response-geometry.mjs';
import {flare} from './skill-surfaces.mjs';

// Keep the dark gaps between crests and embers even in a grazing view.
const ripple=`float chop = .018*sin(6*a+4*t)+.013*cos(15*a-5*t);
float phase = 32*r-20*t+19*chop;
float crest = pow(.5+.5*cos(phase),10);
float foam = .23+.77*noise(x*18+3*t,y*18-4*t);
float rim = exp(-60*abs(r-.88-chop));
float k = .009+(.92*crest+.39*rim)*foam+.11*pow(1-facing,4);
return vec4(red*k,green*k,blue*k,0);`;
const coal=`float h = 2.9*abs(z);
float hot = fbm(5*x-2*h+2*t,5*y-3*h+3*t);
float flame = smoothstep(.31,.73,hot+.29*cos(16*a+3*h+7*t)-.28*h);
float cinder = exp(-48*abs(r-.72+.11*hot+.03*sin(11*a+6*t)));
float k = .014+.39*cinder+(.35+hot)*flame+.064*pow(1-facing,3);
return vec4(red*k,green*k*k,blue*k,0);`;
const fade=smoothKeys('glow',[0,.1],[.065,1],[.37,.82],[.76,.27],[1,0]);
const swell=smoothKeys('scale',[0,.12],[.23,.8],[.69,1],[1,1.18]);
const round=n=>Math.round(n*1e5)/1e5;
const title=k=>tr('impact.'+k);
const contact=bounce=>({...forceDefaults,ground:true,bounce,drag:.25,friction:.42});
const white='#fff6ec';

export function responseLayers(p,options,span) {
  const spec=checkResponse(options);
  const {material,path,residue,normal}=spec;
  const orientation=alignZ(normal);
  const layers=[];
  // Each stage has its own life, pose and sound. Bake short variations
  // into the selected cue without extending into the following contact.
  const time=Math.min(1.52,span-.005);
  function add(name,motion,from,to,at,duration,voice,params) {
    const delay=round(time*at);
    const life=round(Math.max(.1,Math.min(duration*time,time-delay)));
    const sfx=voice?{voice,gain:['smoke','fire','melt','dust'].includes(name)?-6:-1}:{voice:'silent'};
    const layer=makeLayer(title(name),motion,from,to,{
      life,delay,group:title(material),height:0,pose:{...orientation},sfx,...params,keys:structuredClone(params.keys??fade)
    });
    layers.push(layer);
  }
  if(material==='metal') {
    add('sparks','burst',white,'#ff692b',0,.79,'steel',{shape:'spark',count:194,
      radius:88,height:144,gravity:-292,size:1.93,glow:2.45,trail:.21,spread:.73,physics:contact(.38)});
    add('shock','wave','#f8ffff','#77aaff',.01,.39,null,{radius:101,depth:.31,
      glow:1.49,keys:[...fade,...swell]});
  } else if(material==='soil') {
    add('grit','debris','#ffe9c3','#df8950',0,.87,'stone',{count:97,shape:'shard',size:10.6,
      radius:106,height:86,gravity:-423,spread:.84,turns:.33,glow:2.28});
    add('dust','volume','#db9e68','#d5a47f',.028,.96,'wind',{shape:'dust',count:879,
      radius:0,height:0,spread:.35,turns:.52,size:14,glow:1.52,keys:[...fade,...swell]});
  } else {
    add('splash','fountain','#e7ffff','#238aed',0,.81,'water',{shape:'star',count:248,
      height:188,radius:104,gravity:-413,trail:.13,spread:.81,size:2.15,glow:1.36,physics:contact(.055)});
    add('ripples','shader','#baffff','#149ccf',.025,.96,null,{shape:'star',radius:130,
      shader:ripple,surface:'shell',depth:.18,glow:1.57,keys:[...fade,...swell]});
  }
  for(const [i,[a,b]] of legs(p,spec).entries()) {
    const delta=minus(b,a);
    const start={x:a[0],y:a[1],z:a[2]};
    const travel={...start,toX:b[0],toY:b[1],toZ:b[2],lift:0};
    if(path==='chain') {
      const length=Math.hypot(...delta),height=Math.round(length);
      add('chain','bolt','#deffff','#9068ff',.05+i*.135,.52,'electric',{
        pose:{...alignZ(delta,a),scale:length/height},radius:57,count:16,height,
        sfx:{voice:'electric',pitch:-1+3*i,gain:-6,pan:(i-1)*.37},
        size:1.71,spread:.075,trail:.64,glow:1.83});
    } else if(path==='reflect') {
      add('reflect','beam','#ffffff','#08ccff',.023,.51,'flight',{
        pose:{...defaultPose},travel,shape:'star',size:3.78,glow:1.82,spread:.38,turns:2.64,trail:.09});
    } else {
      add('split','shader',white,'#ff7324',.04+i*.027,.64,i===0?'flight':null,{
        pose:{...defaultPose},travel:{...travel,lift:21},surface:'shell',radius:15,depth:.93,
        shape:'star',shader:flare,glow:2.62,turns:.82});
    }
  }
  if(residue==='smoke') add('smoke','volume','#bec4dc','#9a9fad',.17,.82,'wind',{
    shape:'mist',count:572,height:0,radius:0,offset:14,turns:.51,spread:.75,size:24,glow:1.29,keys:[...fade,...swell]});
  if(residue==='fire') add('fire','shader','#ffcc53','#fa3914',.12,.87,'embers',{
    count:1,radius:91,glow:1.65,shape:'star',shader:coal,depth:.37,surface:'shell',turns:.28,keys:[...fade,...swell]});
  if(residue==='melt') add('melt','ice','#e0fdff','#54b6ff',.12,.87,'ice',{
    shape:'shard',count:27,radius:84,height:88,spread:.78,size:8.27,glow:1.48,
    keys:[...fade,...smoothKeys('scale',[0,.24],[.25,1],[.53,.84],[1,0])]});
  return layers;
}
