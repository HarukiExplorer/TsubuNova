import {tr} from './i18n.mjs';
import {makeLayer} from './presets.mjs';
import {positionAt,timeline,smoothKeys} from './timing.mjs';
import {layerSpace,defaultPose} from './pose.mjs';
import {editProject} from './edit-commands.mjs';

// Planar marks use the XY chart. Their location is sampled once, so they
// stay in place if the emitter keeps travelling after contact.
const fields={
  seal:`float sector = abs(cos(7*a));
float dash = smoothstep(.08,.16,abs(sin(13*a)));
float inner = exp(-56*abs(r-.31-.19*sector));
float outer = exp(-65*abs(r-.76))+.6*exp(-130*abs(r-.88))*dash;
float k = .9*inner+outer+.45*step(.95,sector)*exp(-18*abs(r-.64));
return vec4(red*k,green*k,blue*k,0);`,
  cracks:`float grit = fbm(5*x-2*y,6*y+x)-.5;
float d = abs(sin(4*a+2.4*grit+sin(12*r)*.13));
float edge = 1-smoothstep(.53,.96,r);
float line = exp(-19*d)+.6*exp(-32*abs(r-.62-.43*grit));
float k = (.085+line+.6*exp(-6*r))*edge*(1-smoothstep(.16,.9,t));
return vec4(red*k,green*k,blue*k,.39*edge);`,
  ripple:`float wave = abs(r-.32-.59*t+.03*cos(a*7-tau*t));
float wake = exp(-51*wave)+.65*exp(-55*abs(wave-.16));
float k = wake*(1-smoothstep(.61,.99,r))+.11*exp(-5*r);
return vec4(red*k,green*k,blue*k,0);`,
  heat:`float n = fbm(3*x+2*z,4*y-2.6*t-z);
float mirage = 1-facing;
float line = exp(-23*abs(z-.15*sin(3*a+4*t)-.36*n));
float k = .09*mirage+.29*line+.24*exp(-23*abs(n-.47-.19*t));
return vec4(red*k,green*k,blue*k,.045*mirage);`
};
export const contactNames=Object.freeze(Object.keys(fields));

export function addContact(p,{index,time,style}) {
  const source=Number.isInteger(index)&&timeline(p.layers)[index];
  if(!source||typeof style!=='string'||!Object.hasOwn(fields,style)||!Number.isFinite(time)||time<0||time>p.duration)
    throw Error(tr('contact.invalid'));
  if(p.duration-time<.1-1e-8) throw Error(tr('contact.end'));
  const life=+Math.min(1.5,p.duration-time).toFixed(6);
  const [x,y,z]=layerSpace(source).world(positionAt(source,time));
  const heat=style==='heat',water=style==='ripple';
  const size=Math.max(22,Math.min(175,Math.round(.26*p.span)));
  const keys=[...smoothKeys('glow',[0,0],[.08,1],[.58,.81],[1,0]),
    ...smoothKeys('scale',[0,.28],[.25,.87],[1,heat?1.32:1])];
  const start=heat?'#ffe198':water?'#d9ffff':source.color;
  const stop=heat?'#ff6724':water?'#53c7ff':source.endColor;
  const mark=makeLayer(tr('contact.'+style),'shader',start,stop,{
    delay:time,life,keys,radius:size,glow:heat?1.27:1.68,offset:0,
    surface:heat?'shell':'plane',shape:'star',depth:heat?.72:.1,turns:heat?.23:0,
    shader:fields[style],pose:{...defaultPose,x,y,z:z+(heat?size*.48:.4)},sfx:{voice:'silent'}
  });
  return editProject(p,{addLayers:[mark]});
}
