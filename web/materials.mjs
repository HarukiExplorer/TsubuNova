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
  },
  corona:{
    colors:['#49c6ff','#8964ff'],
    body:`float edge=pow(1-incidence,3);
float cloud=fbm(2.9*u+1.5*w+0.31*cos(phase),3.1*v-0.65*w+0.32*sin(phase));
float ribbon=abs(sin(8*v+3*w+7*cloud+phase));
float fringe=exp(-14*ribbon);
float lace=exp(-13*abs(ribbon-0.24))*smoothstep(0.33,0.82,cloud);
float haze=(0.12+0.59*cloud)*(0.28+shade);
float power=shine*(edge*(1.3+1.68*cloud)+0.45*fringe+0.38*lace);
float silver=shine*pow(1-incidence,10);
return vec4(red*haze+0.19*power+silver,green*haze+0.78*power+silver,blue*haze+1.82*power+silver,0.12+0.82*edge+0.32*fringe+0.23*cloud);`
  },
  dissolve:{
    colors:['#ff5327','#ffbd4c'],
    body:`float field=fbm(3.9*u-1.85*w,3.6*v+2.17*w);
float dust=noise(22*u+11*w,23*v-13*w);
float wave=field+0.18*y+0.11*(dust-0.5)-0.54+0.38*cos(phase+0.42);
float mask=smoothstep(-0.035,0.03,wave);
float rim=shine*exp(-24*abs(wave));
float fire=0.52*shine*exp(-6*abs(wave))*smoothstep(0.38,0.78,dust);
float ash=(0.14+0.65*field+0.22*dust)*shade*(0.15+0.85*mask);
return vec4(red*ash+3.6*rim+1.8*fire,green*ash+1.62*rim+0.26*fire,blue*ash+0.42*rim,0.84*mask+rim+fire);`
  },
  current:{
    colors:['#12a891','#86fbce'],
    body:`float eddy=fbm(2*u+1.5*w+0.16*sin(phase),2*v-0.73*w+0.18*cos(phase));
float channel=7.3*v+3.8*w+6*eddy+0.6*sin(3*u+5*w+phase);
float layer=27*u+8*w+sin(channel)*2;
float streak=pow(0.5+0.5*sin(6*channel),9);
float bead=pow(0.5+0.5*cos(layer-2*phase),5);
float crest=pow(0.5+0.5*cos(channel+phase),3);
float flux=shine*(0.74*crest+0.26)*(0.16+0.72*streak+2.58*streak*bead);
float water=0.12+0.4*shade+0.25*crest;
return vec4(red*water+0.62*flux,green*water+1.32*flux,blue*water+1.12*flux,0.42+0.83*flux);`
  },
  lattice:{
    colors:['#b86bf7','#4c92f5'],
    body:`float bend=0.65*sin(phase+2.1*w+3.4*v);
float s=8.4*u+4*w+bend;
float q=10*v-3*w+0.23*sin(phase+2*u);
float p=abs(fract(s+0.5*floor(q))-0.5);
float h=abs(fract(q)-0.5);
float wire=max(exp(-23*(0.5-h)),exp(-23*(0.5-p)));
float gate=0.5+0.5*sin(11*floor(s+0.5*floor(q))+7*floor(q)-phase);
float hold=smoothstep(0.89,1,gate);
float pulse=shine*(0.2+0.65*gate+0.8*hold)*wire;
float dye=0.087+0.24*shade+0.41*hold;
return vec4(red*dye+0.57*pulse,green*dye+0.92*pulse,blue*dye+1.48*pulse,0.12+0.51*hold+0.92*wire);`
  },
  nebula:{
    colors:['#6422b5','#dc3b91'],
    body:`float spiral=phase+2.5*w;
float knot=fbm(2*u+1.68*w+0.45*cos(spiral),3*v-1.2*w+0.32*sin(spiral));
float cloud=fbm(5*u+4*knot,5*v+3*w+3*knot);
float vein=exp(-13*abs(0.5-cloud));
float pin=pow(noise(72*u+41*w,81*v-27*w),17);
float dust=shade*(0.12+2.1*knot*knot);
float stars=shine*(5*pin+0.63*vein)*smoothstep(0.16,0.65,knot);
float lightwave=1-incidence;
return vec4(red*dust+0.81*stars,green*dust+0.64*stars+0.34*lightwave,blue*dust+1.28*stars+0.56*lightwave,0.38+0.46*knot+0.3*stars);`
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
  // Opaque meshes expose light, while shell programs can read the view
  // angle directly. Keep the other materials byte-identical on reopen.
  const angle=body.includes('incidence')?'float incidence='+(rock?'saturate(0.42+0.68*light+0.14*z)':'facing')+';\n':'';
  const shader=`float detail=${scale};
float u=x*detail;
float v=y*detail;
float w=z*detail;
float phase=tau*t*${cycles};
float shade=${diffuse};
float shine=${intensity}${gain};
${angle}${body}`;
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
