import {makeLayer} from './presets.mjs';
import {lookDefaults,validate} from './project.mjs';
import {tr} from './i18n.mjs';

// Editable scalar programs. Use object coordinates rather than screen UVs
// to keep the grain and veins attached to the model as the camera orbits.
const library={
  metal:{
    colors:['#80b7e8','#d5dafa'],
    body:`float brush=noise(6*u+2*w,112*v-8*w);
float arc=0.62*y+0.24*x+0.18*z+0.16*sin(phase+2.2*x-z)+0.018*brush;
float bands=0.5+0.5*cos(11*arc+0.47*sin(27*arc));
float strip=pow(bands,16)+0.34*exp(-63*abs(arc+0.11));
float grain=0.7+0.36*brush;
float body=shade*grain*(0.12+0.62*bands);
float gleam=shine*grain*(1.37*strip+0.23*pow(1-bands,6));
float side=shine*0.18*exp(-28*abs(x+0.37*z-0.45));
return vec4(body*red+gleam+side,body*green+gleam+0.76*side,body*blue+gleam+0.51*side,0.89);`
  },
  glass:{
    colors:['#49d8d9','#bd89ff'],
    body:`float bend=0.12*sin(5*v+2*w+phase)+0.07*cos(3*u-4*w-phase);
float cut=abs(0.61*x-0.42*y+0.4*z+bend);
float rim=pow(saturate(r),16);
float line=exp(-83*abs(cut-0.44))+0.36*exp(-67*abs(cut-0.49));
float mist=0.03+0.14*noise(2*u+w,3*v-u);
float split=0.3*exp(-66*abs(cut-0.41));
float prism=0.3*pow(saturate(0.56*y-0.52*x+0.8*z),6);
float edge=shine*(line+0.58*rim+prism);
float tint=shade*mist+shine*0.28*rim;
return vec4(red*tint+0.49*edge+1.6*split*shine,green*tint+0.86*edge,blue*tint+1.07*edge+0.38*shine*line,0.075+0.36*rim);`
  },
  lava:{
    colors:['#ff550f','#fc9524'],
    body:`float flow=fbm(2.35*u+1.6*w+0.16*sin(phase),2.6*v-1.4*w+0.15*cos(phase));
float crust=fbm(9*w+4*v+flow,9*u-6*v);
float grit=noise(42*v+33*w,36*u-25*w);
float seam=abs(flow-0.51+0.2*(crust-0.5)+0.03*(grit-0.5));
float ember=0.77+0.23*cos(phase+8*crust+5*y);
float magma=shine*ember*(2.2*exp(-82*seam)+0.7*exp(-20*seam));
float heat=shine*2.3*exp(-225*seam)*ember;
float basalt=shade*(0.035+0.19*crust*grit);
return vec4(basalt+magma*red+heat,0.83*basalt+0.55*magma*green+0.49*heat,0.98*basalt+magma*blue+0.1*heat,0.96);`
  },
  ice:{
    colors:['#99daff','#c7bcff'],
    body:`float tilt=0.14*cos(phase);
float field=noise(3.6*u+2.2*w,4.6*v-3*w);
float edge=abs(noise(5*u-3*w,4.6*v+2.3*w)-0.48);
float shards=abs(fract(2.3*u-1.46*v+0.93*w+0.2*field+0.32*edge)-0.5);
float facets=abs(fract(2.2*w+2.37*v+0.8*u-0.24*field+0.23*edge)-0.5);
float frost=fbm(11*u+6*w,12*v-8*u);
float crack=exp(-96*min(shards,facets))*(0.36+0.72*frost);
float glint=exp(-43*abs(shards-0.25-tilt))*smoothstep(0.42,0.81,field);
float crystal=0.53*step(shards,facets)+0.47*step(facets,0.22);
float body=(0.34+shade)*(0.1+0.37*field*facets+0.16*frost+0.52*crystal);
float ice=shine*(1.7*crack+glint+0.24*crystal*frost+0.46*exp(-70*edge));
return vec4(red*body+0.78*ice,green*body+0.94*ice,blue*body+ice,0.57+0.33*frost);`
  },
  liquid:{
    colors:['#0687a7','#19edaa'],
    body:`float drift=sin(phase+2.3*w-2.7*v);
float warp=fbm(1.7*u+1.6*w+0.23*drift,1.6*v-0.35*cos(phase));
float ripple=sin(6*u+3*v+3*w+7*warp+phase);
float swell=sin(7*v-4*u+5*w+4*warp-phase);
float fold=abs(ripple+0.69*swell+0.16*drift);
float foam=exp(-14*fold)+0.38*exp(-6*fold);
float pearl=exp(-18*abs(fold-0.15))*smoothstep(0.53,0.86,warp);
float tide=saturate(0.5+0.3*y+0.25*ripple+0.22*swell);
float water=(0.62+0.72*shade)*(0.13+0.19*warp+0.63*tide*tide);
float gleam=pow(saturate(0.39+0.37*y-0.32*x-0.28*z+0.21*swell),8);
float glitter=shine*(0.65*foam+0.68*pearl+1.45*gleam);
return vec4(red*water+0.45*glitter,green*water+0.31*tide+0.88*glitter,blue*water+0.21+glitter,0.42+0.32*warp);`
  }
};

export const materialNames=Object.freeze(Object.keys(library));
export const materialRanges={detail:[.5,3,.05],cycles:[0,4,1],power:[.1,3,.05]};
export const compatibleMaterial=l=>['shader','rock'].includes(l.motion)&&!l.texture;
export function materialSettings(id,mode,{detail=1,cycles=1,power=1}={}) {
  const settings={detail,cycles,power};
  if(!Object.hasOwn(library,id)||!['shader','rock'].includes(mode)||!Number.isInteger(cycles)||
    Object.entries(materialRanges).some(([key,[min,max]])=>{
      const x=settings[key];return !Number.isFinite(x)||x<min||x>max;
    })) throw Error(tr('material.invalid'));
  const {colors:[color,endColor],body}=library[id],rock=mode==='rock';
  const scale=Number(detail.toFixed(3)),gain=Number(power.toFixed(3));
  const diffuse=rock?'0.17+0.93*light':'0.63+0.33*y-0.21*x+0.15*z';
  const intensity=rock?'glow*':'';
  const shader=`float detail=${scale};
float u=x*detail;
float v=y*detail;
float w=z*detail;
float phase=tau*t*${cycles};
float shade=${diffuse};
float shine=${intensity}${gain};
${body}`;
  return {shader,color,endColor};
}
export function withMaterial(layer,id,options={}) {
  if(!compatibleMaterial(layer)||layer.locked) throw Error(tr('material.unsupported'));
  const settings=materialSettings(id,layer.motion,options);
  if(options.keepColors) return {...layer,shader:settings.shader};
  return {...layer,...settings};
}

// The editor swatches and standalone MCP projects use identical geometry.
export function materialStudy(id,mode='shader',settings={}) {
  if(!materialNames.includes(id)) throw Error(tr('material.invalid'));
  const name=id[0].toUpperCase()+id.slice(1);
  const base=makeLayer(name,mode,'#ffffff','#ffffff',{
    count:1,size:88,radius:mode==='rock'?0:88,offset:0,height:0,life:5,turns:1,depth:1,spread:.23
  });
  if(mode==='rock') delete base.depth;
  return validate({version:1,name,seed:641,duration:5,focus:0,span:212,loop:true,
    look:{...lookDefaults},layers:[withMaterial(base,id,settings)]});
}

// Reopen the controls only for an exact generated program. Never replace a
// hand-edited expression because it happens to use similar variable names.
export function identifyMaterial(layer) {
  const src=layer.shader;
  if(!compatibleMaterial(layer)||typeof src!=='string'||src.length>3072) return;
  const detail=Number(/^float detail=([\d.]+);/.exec(src)?.[1]);
  const cycles=Number(/\nfloat phase=tau\*t\*(\d);/.exec(src)?.[1]);
  const power=Number(/\nfloat shine=(?:glow\*)?([\d.]+);/.exec(src)?.[1]);
  if(![detail,cycles,power].every(Number.isFinite)) return;
  const values={detail,cycles,power};
  try {
    for(const id of materialNames) {
      const style=materialSettings(id,layer.motion,values);
      if(style.shader===src) return {id,values,keepColors:style.color!==layer.color||style.endColor!==layer.endColor};
    }
  } catch {return;}
}
