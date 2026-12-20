import {makeLayer} from './presets.mjs';
import {defaultPose} from './pose.mjs';
import {tr} from './i18n.mjs';
import {validate,lookDefaults} from './project.mjs';
import {timeline,smoothKeys as keys} from './timing.mjs';

export const shotLimits={
  charge:[.15,2,.05],distance:[140,420,1],speed:[160,640,10],
  arc:[0,120,1],radius:[10,60,1],lateral:[-100,100,1],drift:[-60,60,1]
};
export const shotDefaults={charge:.55,distance:270,speed:320,arc:44,radius:38,lateral:0,drift:0,lead:false};
export const elements={
  flame:['#fff5cf','#ff8222','#fa3524'],
  frost:['#e7ffff','#3edaff','#584eff'],
  storm:['#f6f7ff','#b791ff','#5681ff']
};
const round=n=>+n.toFixed(6);

// The projectile reaches target X at u=1. The target travels along Y
// from launch until impact or the end of flight. Speed measures forward
// X speed, so steering never changes the time to reach the target plane.
export function solveShot(options={}) {
  const v={...shotDefaults,...options};
  for(const [k,[min,max,step]] of Object.entries(shotLimits))
    if(!Number.isFinite(v[k])||v[k]<min||v[k]>max||step>=1&&!Number.isInteger(v[k]))
      throw Error(tr('action.bounds'));
  if(typeof v.lead!=='boolean') throw Error(tr('action.bounds'));
  const {distance,speed,charge,arc,lateral,radius,drift,lead}=v;
  const travel=drift*distance/speed;
  const aim=lead?lateral+travel:0;
  const dy=travel-aim;
  const height=t=>4*arc*t*(1-t);
  const gap=t=>(distance*(1-t))**2+height(t)**2+(lateral+dy*t)**2-radius**2;
  // Nothing can hit before 0.5 because radius < distance/2. On the
  // remaining interval gap'' is increasing. The final minimum brackets
  // the first contact even when the target leaves again before t=1.
  const slope=t=>distance**2*(t-1)+height(t)*4*arc*(1-2*t)+(lateral+dy*t)*dy;
  let lo=.5,hi=1;
  if(slope(1)>0) {
    const curvature=arc?(.5-(distance**2+dy**2)/(16*arc*arc))/6:0;
    let start=.5+Math.sqrt(Math.max(0,curvature));
    for(let i=0;i<50;i++) {
      const mid=(start+hi)*.5;
      if(slope(mid)>0) hi=mid;
      else start=mid;
    }
  }
  const hit=gap(hi)<=1e-8;
  if(hit) {
    for(let i=0;i<50;i++) {
      const mid=(lo+hi)*.5;
      if(gap(mid)<=0) hi=mid;
      else lo=mid;
    }
  } else hi=1;
  const length=round(distance*hi),rise=round(height(hi)),side=round(aim*hi);
  const flight=round(length/speed);
  return {hit,launch:charge,flight,end:round(charge+flight),length,rise,lift:round(arc*hi*hi),
    ...(side?{side}:{}),...(drift?{drift}:{}),
    target:[round(distance-length),round(lateral+travel*hi-side),0-rise],radius};
}

export function targetAt(shot,time) {
  const [x,y,z]=shot.target;
  return [x,y-(shot.drift??0)*Math.min(shot.flight,Math.max(0,shot.end-time)),z];
}

const sigil=`float s = sin(6*a+1.4*z-4*t);
float band = exp(-54*abs(z-.19*s));
float dust = exp(-105*abs(z+.33*sin(a*3+4*t)));
float line = exp(-22*abs(cos(5*a+1.7*t)+3*z));
float k = .06+.48*line+band*(.64+1.1*t)+.54*dust;
return vec4(red*k,green*k,blue*k,0);`;
const orb=`float pattern = fbm(4*x+z*2-1.6*t,4*y-3*z+2*t);
float ring = abs(sin(3*a+1.3*t)+z*2.5);
float k = .27+1.9*exp(-22*abs(pattern-.49))+.7*exp(-6*ring);
return vec4(red*k,green*k,blue*k,0);`;
const corona=`float ripple = fbm(4*x+z*2+2*t,4*y-z*3);
float line = exp(-38*abs(z+.38*sin(3*a+2*t)+.3*ripple));
float flare = exp(-28*abs(ripple-.46-t*.36));
float k = line*(1-t)*1.4+.04+.65*flare;
return vec4(red*k,green*k,blue*k,0);`;

export function buildShot(options={},impact) {
  const element=options.element??'flame';
  if(!Object.hasOwn(elements,element)) throw Error(tr('action.bounds'));
  const shot=solveShot(options),{length,rise,lift,launch,flight,hit,end}=shot;
  if(impact) {
    validate(impact);
    if(impact.layers.some(l=>l.locked)) throw Error(tr('action.lock'));
    if(!hit) throw Error(tr('action.noImpact'));
  }
  const focus=impact?.focus??84;
  const [white,hot,cold]=elements[element];
  const side=shot.side??0;
  const route={x:-length,y:side?-side:0,z:0-rise,toX:0,toY:0,toZ:0,lift};
  const origin={...route,toX:-length,toY:side?-side:0,toZ:0-rise,lift:0};
  const add=(name,motion,color,endColor,settings)=>makeLayer(tr('action.'+name),motion,color,endColor,
    {offset:focus,height:0,...settings});
  const charge={life:launch,group:tr('action.charge'),travel:origin};
  const flightPath={trigger:0,event:'end',life:flight,group:tr('action.flight')};
  const glow=keys('glow',[0,0],[.23,.78],[.83,1.24],[1,0]);
  const layers=[
    add('seal','shader',hot,white,{...charge,castRole:'launch',shader:sigil,radius:42,depth:.78,turns:.24,glow:1.35,
      keys:[...glow,...keys('scale',[0,.12],[.7,1],[1,.39])]}),
    add('pull','infall',cold,white,{...charge,castRole:'charge',count:86,size:1.8,radius:71,height:58,
      trail:.21,turns:.42,glow:1.14,keys:glow}),
    add('core','shader',white,hot,{...flightPath,castRole:'flight',travel:route,radius:19,shader:orb,glow:1.64,turns:.71,
      keys:keys('scale',[0,.74],[.12,1.14],[.34,.9],[1,1])}),
    add('tail','arc',white,cold,{...flightPath,castRole:'trail',count:34,radius:Math.round(length),height:Math.round(lift),
      size:2.8,trail:.52,spread:.17,glow:.9,travel:{...route,x:0,lift:0}}),
    add('dust','arc',hot,white,{...flightPath,castRole:'trail',count:68,radius:Math.round(length),height:Math.round(lift),
      size:2,trail:0,spread:.43,glow:1.32,travel:{...route,x:0,lift:0}})
  ];
  if(side) for(const layer of layers) if(layer.castRole==='trail') {
    layer.radius=Math.round(Math.hypot(length,side));
    layer.travel.y=0;
    layer.pose={...defaultPose,rz:Math.atan2(side,length)*180/Math.PI};
  }
  const first=layers.length;
  const contact={group:tr('action.hit'),trigger:2,event:'end'};
  if(impact) {
    for(const l of structuredClone(impact.layers)) {
      delete l.castRole;
      if(l.trigger>=0) l.trigger+=first;
      else {l.trigger=contact.trigger;l.event=contact.event;}
      layers.push(l);
    }
  } else if(hit) {
    const storm=element==='storm',ice=element==='frost';
    layers.push(
      add('flash','shader',white,hot,{...contact,radius:59,shader:corona,glow:1.4,life:.46,depth:.91,turns:.14,
        keys:[...keys('scale',[0,.24],[.4,1.3],[1,1.73]),...keys('glow',[0,1.85],[.22,.97],[1,0])]}),
      add('wave','wave',white,cold,{...contact,delay:.018,life:.61,radius:142,depth:.37,glow:1.4}),
      add('spray','nova',hot,cold,{...contact,delay:.025,life:.86,radius:128,height:93,count:138,
        trail:.27,size:1.84,glow:1.1,gravity:-68}),
      add('flecks','burst',white,hot,{...contact,delay:.06,life:1.28,radius:113,height:86,
        count:148,size:1.71,glow:1.32,gravity:-118}),
      storm?add('bolts','bolt',white,cold,{...contact,count:42,size:2.28,trail:.38,radius:89,height:142,
        glow:1.55,life:.43,spread:.86}):
      ice?add('crystals','ice',white,hot,{...contact,shape:'shard',count:19,size:14,radius:73,height:136,
        spread:.69,turns:.23,glow:1.18,life:1.37}):
      add('fire','fireball',white,cold,{...contact,count:13,shape:'mist',size:52,radius:52,height:53,
        spread:.79,turns:.66,glow:.69,life:1.46}));
  }
  const span=Math.max(impact?.span??0,400,Math.ceil(length*1.92+116));
  const project={version:1,name:tr('action.'+element),seed:impact?.seed??17341,duration:round(end+(impact?.duration??(hit?1.55:.35))),
    span,focus,loop:false,look:structuredClone(impact?.look??lookDefaults),layers};
  if(impact?.audio) project.audio={...impact.audio};
  if(impact?.lod) project.lod={...impact.lod};
  if(impact&&!impact.look) delete project.look;
  if(project.duration>30||layers.length>24) throw Error(tr('action.limit'));
  // Keep authored timing intact. The linked root may not start after the clip.
  if(impact&&!timeline(layers).slice(first).some(l=>l.enabled&&(l.delay??0)<project.duration))
    throw Error(tr('action.noImpact'));
  return {shot,project:validate(project)};
}
