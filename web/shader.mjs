import {runtime} from './runtime-schema.mjs';
import {tr} from './i18n.mjs';
// Parse scalar fragment programs once. Only known operations, numeric literals and
// internal register numbers may reach the GPU compiler or the CPU interpreter.
export const starter = `float phase = tau*t;
float fold = 0.21*sin(4*a + phase + 2*z);
float belt = z - fold;
float filaments = abs(0.48*x + 0.55*y - 0.24*sin(3*z-phase));
float halo = 0.17+0.2*fbm(x*3+z+cos(phase),y*4+sin(phase));
float light = halo + 1.3*exp(-37*abs(belt)) + 0.86*exp(-52*filaments);
float veins = 0.45*exp(-40*abs(belt+0.12)) + 0.27*exp(-34*abs(filaments-0.08));
return vec4(red*light+veins, green*light+0.58*veins, blue*light+0.36*veins, 0);`;
export const rockStarter = `float n = fbm(2.7*x+1.2*z, 2.7*y-z);
float c = fbm(8*x-4*y+n, 8*z+3*y-n);
float grain = fbm(24*y+19*x+c,24*z-17*x);
float ridge = abs(n-0.5+(c-0.5)*0.27+(grain-0.5)*0.07);
float vein = glow * (1.4*exp(-208*ridge)+0.39*exp(-34*ridge));
float crust = light * (0.035 + 0.31*c*grain);
return vec4(crust+red*vein, crust+green*vein, 1.12*crust+blue*vein, 1);`;

export const volumeStarter = `float swirl = fbm(x*1.8 + t, y*2.3 + z*1.4);
float hot = heat * heat;
float k = 0.72 + swirl*0.58;
return vec4(red*k, green*k*(0.78+hot*0.41), blue*k, 0.58+0.42*swirl);`;

export const shaderGuide = `You can author new fragment shaders per effect. For unique motifs, procedural fields, or explicit requests for a shader, create a layer with motion "shader", count 1, trail 0, radius = half width in cm, offset near focus, life = duration minus delay. Put your ORIGINAL program in layer.shader as a JSON string. For motion "volume" the shader field optionally contains a 3D gas material. For "rock" it optionally contains an opaque surface shader. All other motion types use "". A "shader" uses a 3D mesh by default. Choose surface "shell" for a closed ellipsoid or "petals" for a curled rosette. depth sets axis scale on a shell or fold on petals. Surface programs can use facing (absolute normal dot view, 0 at a grazing angle and 1 head-on). Try pow(1-facing,3) for a Fresnel rim. It applies only to procedural shader layers. The signed axial coordinate z is measured in radii. Use it with x,y for details that run around the form, such as noise(3*x+z,3*y-z) or abs(z-0.25*sin(a*3+tau*t)). Keep the equator and poles interesting. turns rotates the mesh over its life. Orientation: spark = XZ (depth along Y), star = XY, shard = YZ. Only for deliberately flat effects choose surface "plane" (square, z=0), with mist for a camera-facing card. On 3D geometry mist behaves like spark. Automatic tint inputs red,green,blue interpolate between layer colors. Glow is multiplied automatically. x,y are signed disc coordinates (-1..1, y up), r=distance to chart center, a=polar angle in radians, t=normalized lifetime 0..1, pi and tau constants. Write scalar GLSL only: named float assignments then return vec4(R,G,B,A); each statement ends in ;. Use separate scalar RGB expressions for color. RGB is additive light, A is background occlusion 0..1 (0 for glowing effects). Fade before open edges on petals and planes. No function definitions, loops, vectors except return, textures, conditionals or reassignment. Use + - * /, sin cos tanh abs sqrt exp log floor ceil fract sign saturate, min max pow mod step atan2 length noise(x,y) fbm(x,y), smoothstep(lo,hi,value) mix(a,b,t) clamp(x,lo,hi). Angles in radians. Keep every shader under 3072 characters and 256 operations, at most 8 different shaders per effect. Escape newlines in JSON. Example: float d = abs(r-0.58-0.06*cos(6*a+tau*t)); float k = exp(-40*d); return vec4(red*k,green*k,blue*k,0); Vary this design and use motion, fine shapes, multiple colors and soft halos as appropriate. A volume shader executes per gas particle, before voxelization. For this mode set look.quality to low, medium or high. Its x,y,z are relative to the moving emitter in units of layer size, r and a refer to the XY plane. heat 0..1, density is the unscaled optical weight, red,green,blue the particle tint. Return vec4(tintR,tintG,tintB,densityMultiplier); RGB in 0..2, density multiplier 0..1, use 1 for full visibility. Example: float f=fbm(x+3*t,y+z); return vec4(red,green*mix(0.5,1.2,heat),blue,0.6+0.4*f); A rock shader receives x,y,z in object space measured in rock radii, r,a on the XY plane, light (face shading), glow (intensity multiplier), t and red,green,blue (animated tint). Use light for the crust and multiply emission by glow yourself. Return vec4(R,G,B,1); the surface is always opaque. Example: float n=fbm(4*x+z,3*y-z); float k=glow*exp(-95*abs(n-.55)); float s=.24*light*n; return vec4(s+red*k,s+green*k,s+blue*k,1);`;

const flatInputs=['x','y','t','red','green','blue','pi','tau','r','a'];
const unary='sin cos tanh abs sqrt exp log floor ceil fract sign saturate'.split(' ');
const binary='min max pow mod step atan2 length noise fbm'.split(' ');
const ternary=['smoothstep','mix','clamp'];
const arity=new Map([...unary,...binary,...ternary].map(k=>[k,unary.includes(k)?1:binary.includes(k)?2:3]));
const operations=['num','neg','+','-','*','/',...unary,...binary,...ternary];
const cache=new Map();
export function shaderInputs(mode) {
  return mode==='volume'||mode===true?[...flatInputs,'z','heat','density']:
    mode==='rock'?[...flatInputs,'z','light','glow']:[...flatInputs,'z','facing'];
}
export const shaderTokens=()=>/\s+|\/\/[^\r\n]*|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?|[a-zA-Z_]\w*|./gy;
export function compileShader(src,mode=false) {
  const volume=mode===true||mode==='volume',rock=mode==='rock';
  const inputs=shaderInputs(mode);
  if(typeof src!=='string'||!src.trim()) throw Error(tr('shader.required'));
  if(src.length>3072) throw Error(tr('shader.length'));
  const cacheKey=(volume?'V':rock?'R':'S')+src;
  if(cache.has(cacheKey)) return cache.get(cacheKey);
  const names=new Map(inputs.map((name,index)=>[name,index]));
  const ops=[];
  const tokens=shaderTokens();
  let word='',pos=0;
  function fail(message) {
    const before=src.slice(0,pos);
    throw Error(tr('shader.location',{line:before.split('\n').length,column:pos-before.lastIndexOf('\n'),message}));
  }
  function advance() {
    do {
      pos=tokens.lastIndex;
      word=tokens.exec(src)?.[0]??'';
    } while(/^\s|^\/\//.test(word));
  }
  function take(s) {if(word!==s) return false;advance();return true;}
  function expect(s) {if(!take(s)) fail(tr('shader.expected',{token:s}));}
  function emit(op,...args) {
    if(ops.length>=256) fail(tr('shader.operations'));
    ops.push({op,args});
    return inputs.length+ops.length-1;
  }
  function expression(priority=0,depth=0) {
    if(depth>24) fail(tr('shader.depth'));
    const token=word;
    let v;
    if(take('-')) v=emit('neg',expression(3,depth+1));
    else if(take('+')) v=expression(3,depth+1);
    else if(take('(')) {v=expression(0,depth+1);expect(')');}
    else if(/^[.\d]/.test(token)) {
      const n=Number(token);
      if(!Number.isFinite(n)||n>100000||(n>0&&n<1e-8)) fail(tr('shader.range'));
      v=emit('num',n); advance();
    } else if(names.has(token)) {v=names.get(token);advance();}
    else if(arity.has(token)) {
      advance();expect('(');
      const args=[];
      for(let i=0;i<arity.get(token);i++) {if(i) expect(',');args.push(expression(0,depth+1));}
      expect(')');v=emit(token,...args);
    } else fail(tr('shader.token',{token:token.slice(0,32)}));
    while(true) {
      const op=word, next=op==='+'||op==='-'?1:op==='*'||op==='/'?2:0;
      if(next<=priority) return v;
      advance();v=emit(op,v,expression(next,depth+1));
    }
  }
  advance();
  while(word!=='return') {
    if(!word) fail(tr('shader.return'));
    if(!take('float')) take('let');
    const name=word;
    // Preserve old programs that declared these names before they became inputs.
    if(!rock&&!volume&&((name==='z'&&names.get(name)===10)||(name==='facing'&&names.get(name)===11)))
      names.delete(name);
    if(!/^[A-Za-z_]\w{0,39}$/.test(name)||arity.has(name)||names.has(name)||
      ['return','float','vec4','let','float4'].includes(name)) fail(tr('shader.name',{name:name.slice(0,40)}));
    advance();expect('=');names.set(name,expression());expect(';');
  }
  advance();
  if(!take('vec4')) expect('float4');
  expect('(');
  const out=[expression()];
  for(let i=1;i<4;++i) {expect(',');out.push(expression());}
  expect(')');expect(';');
  if(word) fail(tr('shader.unreachable'));
  const cost=ops.reduce((sum,o)=>sum+(o.op==='fbm'?45:o.op==='noise'?9:1),0);
  if(cost>560) fail(tr('shader.cost'));
  const facing=!volume&&!rock&&(out.includes(11)||ops.some(o=>o.op!=='num'&&o.args.includes(11)));
  const program={src,ops,out,cost,volume,rock,facing};
  if(cache.size>=64) cache.delete(cache.keys().next().value);
  cache.set(cacheKey,program);
  return program;
}

// Mesh vertices carry depth and tint phase. Key the compiled palette and
// material type too, so sharing code never aliases a rock and an emissive shell.
export const shaderKey=l=>l.texture?'image:'+l.shader:l.shader?JSON.stringify([l.motion,l.shader,l.color,l.endColor]):l.shader;
const toRGB=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);
export function shaderPlan(projects) {
  const programs=[],slots=new Map(),materials=new Map();
  for(const project of projects) {
    let length=0;
    const unique=new Set();
    project.layers.forEach((l,i)=>{
      const volume=l.motion==='volume'&&!!l.shader;
      const rock=l.motion==='rock'&&!!l.shader;
      if(l.motion!=='shader'&&!volume&&!rock) {
        if(l.shader) throw Error(tr('shader.type',{n:i+1}));
        return;
      }
      if(volume&&(!project.look||project.look.quality==='legacy')) throw Error(tr('shader.quality'));
      if(!volume&&(l.count!==1||l.trail!==0)) throw Error(tr('shader.single',{n:i+1}));
      let program;
      try {program=compileShader(l.shader,l.motion);}
      catch(e) {throw Error(tr('shader.layer',{n:i+1,error:e.message}));}
      length+=program.src.length;
      unique.add(program);
      if(volume) {materials.set(l.shader,program);return;}
      const key=shaderKey(l);
      if(!slots.has(key)) {
        program=l.texture?{...program,key,texture:true}:{...program,key,start:toRGB(l.color),end:toRGB(l.endColor)};
        slots.set(key,programs.length);programs.push(program);
      }
    });
    if(unique.size>8||length>12288) throw Error(tr('shader.limit'));
  }
  if(programs.length>runtime.ShaderSlots) throw Error(tr('shader.batch'));
  return {programs,slots,materials};
}

// Generate straight-line arithmetic, with identical guards on all backends.
const reg=i=>'fxv'+i;
function emitOp({op,args},gl) {
  if(op==='num') return Number.isInteger(args[0])?args[0]+'.0':String(args[0]);
  const [x,y,z]=args.map(reg);
  const safe='(abs('+y+')<0.00001?0.00001:'+y+')';
  switch(op) {
    case 'neg':return '-'+x;
    case '+': case '-': case '*':return x+op+y;
    case '/':return x+'/'+safe;
    case 'mod':return x+'-'+safe+'*floor('+x+'/'+safe+')';
    case 'sqrt':return 'sqrt(max(0.0,'+x+'))';
    case 'log':return 'log(max(0.00001,'+x+'))';
    case 'exp':return 'exp(clamp('+x+',-20.0,11.5))';
    case 'tanh':return 'tanh(clamp('+x+',-10.0,10.0))';
    case 'pow':return 'exp(clamp(log(max('+x+',0.00001))*'+y+',-20.0,11.5))';
    case 'atan2':return (gl?'atan':'atan2')+'('+x+',abs('+y+')<0.000001?0.000001:'+y+')';
    case 'length':return 'sqrt('+x+'*'+x+'+'+y+'*'+y+')';
    case 'smoothstep':return '(abs('+y+'-'+x+')<0.00001?step('+x+','+z+'):fxS('+[x,y,z]+'))';
    case 'clamp':return 'min(max('+x+','+y+'),'+z+')';
    default:{
      const fn=({mix:gl?'mix':'lerp',fract:gl?'fract':'frac',noise:'fxNoise',fbm:'fxCloud',saturate:'fxSat'})[op]||op;
      return fn+'('+args.map(reg).join(',')+')';
    }
  }
}
export function shaderSource(programs,gl=false,parameter) {
  if(!programs.length) return '';
  const vec=gl?'vec4':'float4';
  const tint=value=>parameter?parameter(value.toFixed(8)):value.toFixed(8);
  const code=['if(kind>=15.5 && kind<48.0) {',
    'float fxv0=u,fxv1=v,fxv2=clamp((kind-floor(kind+0.01))/0.875,0.0,1.0);',
    'float fxv3=red,fxv4=green,fxv5=blue,fxv6=3.14159265359,fxv7=6.28318530718;',
    'float fxv8=sqrt(u*u+v*v),fxv9='+(gl?'atan':'atan2')+'(v,abs(u)<0.000001?0.000001:u);'];
  programs.forEach(({ops,out,rock,start,end},i)=>{
    code.push('if(kind<'+(17+i)+'.0-0.01) {');
    if(rock) code.push('float fxv10=red*4.0-2.0,fxv11=green,fxv12=energy;');
    else code.push(start?'float fxv10=red*4.0-2.0,fxv11=fxSat(abs(2.0*green-1.0));':'float fxv10=0.0,fxv11=1.0;');
    if(start) {
      for(let c=0;c<3;c++) code.push(reg(3+c)+'='+(gl?'mix':'lerp')+'('+tint(start[c])+','+tint(end[c])+',blue);');
    }
    const base=flatInputs.length+(rock?3:2);
    ops.forEach((o,j)=>{
      const value=parameter&&o.op==='num'?parameter(o.args[0]):emitOp(o,gl);
      code.push('float '+reg(j+base)+'=clamp('+value+',-100000.0,100000.0);');
    });
    const [r,g,b,a]=out.map(reg);
    const rgb=[r,g,b].map(x=>'clamp('+x+',0.0,16.0)'+(rock?'':'*energy')).join(',');
    code.push('return '+vec+'('+rgb+','+(rock?'1.0':'fxSat('+a+')')+');','}');
  });
  code.push('return '+vec+'(0.0,0.0,0.0,0.0);','}');
  return code.join('\n')+'\n';
}
export function injectShaders(src,programs,gl=false,parameter) {
  if(!programs.length) return src;
  const start=src.indexOf(' fxSurface(');
  const i=src.indexOf('{',start)+1;
  if(start<0||!i) throw Error(tr('shader.surface'));
  return src.slice(0,i)+'\n'+shaderSource(programs,gl,parameter)+src.slice(i);
}

// Editing one number should not force the browser to compile every layer.
// Pack up to four scalars per uniform vector. Keep literals on export and
// fall back to them if a large effect would exceed the available vectors.
export function browserShader(src,programs,capacity) {
  const numbers=[];
  function param(value) {
    const i=numbers.push(Number(value))-1;
    return 'novaValues['+Math.floor(i/4)+'].'+'xyzw'[i%4];
  }
  const body=injectShaders(src,programs,true,param);
  const vectors=Math.ceil(numbers.length/4);
  if(!vectors) return {source:body};
  if(vectors>capacity) return {source:injectShaders(src,programs,true)};
  const values=new Float32Array(vectors*4);
  values.set(numbers);
  const header='uniform highp vec4 novaValues['+vectors+'];\n';
  const start=body.indexOf('\n')+1; // After the #version directive.
  return {source:body.slice(0,start)+header+body.slice(start),values};
}

// The CPU path interprets the same register program. No eval or runtime JS source.
export function interpreter({ops,out,volume,rock,start,end},core) {
  const base=flatInputs.length+(volume||rock?3:2);
  const v=new Float32Array(base+ops.length);
  const bc=new Float64Array(ops.length*4);
  ops.forEach(({op,args},i)=>bc.set([operations.indexOf(op),...args],4*i));
  const rgba=new Float32Array(4);
  v[6]=Math.PI;v[7]=Math.PI*2;
  const unit=x=>Math.max(0,Math.min(1,x));
  return (u,w,t,energy,red,green,blue,z=0,heat=0,density=0)=>{
    if(volume) {v[10]=z;v[11]=heat;v[12]=density;}
    v[0]=u;v[1]=w;v[2]=unit(t);v[3]=red;v[4]=green;v[5]=blue;
    if(start) {
      v[10]=red*4-2;
      for(let c=0;c<3;c++) v[3+c]=start[c]+(end[c]-start[c])*blue;
      if(rock) {v[11]=green;v[12]=energy;energy=1;}
      else v[11]=unit(Math.abs(green*2-1));
    } else if(!volume) {v[10]=z;v[11]=1;}
    v[8]=Math.sqrt(u*u+w*w);v[9]=Math.atan2(w,Math.abs(u)<.000001?.000001:u);
    for(let i=0,j=base;i<bc.length;i+=4,j++) {
      const k=bc[i],x=v[bc[i+1]|0],y=v[bc[i+2]|0],z=v[bc[i+3]|0];
      let a;
      switch(k) {
        case 0:a=bc[i+1];break;
        case 1:a=-x;break;
        case 2:a=x+y;break;
        case 3:a=x-y;break;
        case 4:a=x*y;break;
        case 5:a=x/(Math.abs(y)<.00001?.00001:y);break;
        case 6:a=Math.sin(x);break;
        case 7:a=Math.cos(x);break;
        case 8:a=Math.tanh(x);break;
        case 9:a=Math.abs(x);break;
        case 10:a=Math.sqrt(Math.max(0,x));break;
        case 11:a=Math.exp(Math.max(-20,Math.min(11.5,x)));break;
        case 12:a=Math.log(Math.max(.00001,x));break;
        case 13:a=Math.floor(x);break;
        case 14:a=Math.ceil(x);break;
        case 15:a=x-Math.floor(x);break;
        case 16:a=Math.sign(x);break;
        case 17:a=unit(x);break;
        case 18:a=Math.min(x,y);break;
        case 19:a=Math.max(x,y);break;
        case 20:a=Math.exp(Math.max(-20,Math.min(11.5,Math.log(Math.max(.00001,x))*y)));break;
        case 21:{const d=Math.abs(y)<.00001?.00001:y;a=x-d*Math.floor(x/d);break;}
        case 22:a=y<x?0:1;break;
        case 23:a=Math.atan2(x,Math.abs(y)<.000001?.000001:y);break;
        case 24:a=Math.sqrt(x*x+y*y);break;
        case 25:a=core.noise(x,y);break;
        case 26:a=core.cloud(x,y);break;
        case 27:{const f=Math.abs(y-x)<.00001?Number(z>=x):unit((z-x)/(y-x));a=f*f*(3-2*f);break;}
        case 28:a=x+(y-x)*z;break;
        case 29:a=Math.min(Math.max(x,y),z);break;
      }
      v[j]=Math.min(100000,Math.max(-100000,a));
    }
    for(let j=0;j<3;j++) rgba[j]=Math.max(0,Math.min(16,v[out[j]]))*energy;
    rgba[3]=rock?1:unit(v[out[3]]);
    return rgba;
  };
}
