import {tr} from './i18n.mjs';
import {textureSide} from './texture.mjs';

export const imageBytes=4*1024*1024;
const bad=()=>{throw Error(tr('tex.format'));};
const tooBig=()=>{throw Error(tr('tex.limit'));};
const bounds=(w,h)=>{
  if(!Number.isFinite(w+h)||Math.min(w,h)<.01||Math.max(w,h)>4096) tooBig();
  return [w,h];
};

// Inspect the actual header before invoking a browser decoder. Read every
// chunk to reject animation, conflicting dimensions and disguised cards.
export function imageHeader(bytes,format) {
  if(!(bytes instanceof Uint8Array)||bytes.length>imageBytes) tooBig();
  if(bytes.length<30) bad();
  const data=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const tag=i=>String.fromCharCode(...bytes.subarray(i,i+4));
  if(format==='png') {
    if(data.getUint32(0)!==0x89504e47||data.getUint32(4)!==0x0d0a1a0a||
        data.getUint32(8)!==13||tag(12)!=='IHDR') bad();
    const size=bounds(data.getUint32(16),data.getUint32(20));
    let pixels=false,card=false;
    for(let i=33;i+12<=bytes.length;) {
      const length=data.getUint32(i),kind=tag(i+4);
      if(['IHDR','acTL','fcTL','fdAT'].includes(kind)) bad();
      if(kind==='IDAT') pixels=true;
      if(kind==='tnPJ') card=true;
      i+=length+12;
      if(kind==='IEND'&&i===bytes.length&&length===0&&pixels) return {size,card};
    }
    bad();
  }
  if(format!=='webp'||tag(0)!=='RIFF'||data.getUint32(4,true)!==bytes.length-8||tag(8)!=='WEBP') bad();
  const u24=i=>bytes[i]+256*bytes[i+1]+65536*bytes[i+2];
  let frame,canvas;
  for(let i=12;i+8<=bytes.length;) {
    const kind=tag(i),n=data.getUint32(i+4,true),p=i+8;
    if(p+n>bytes.length||kind==='ANIM'||kind==='ANMF') bad();
    if(kind==='VP8X') {
      if(i!==12||n!==10||bytes[p]&2) bad();
      canvas=bounds(1+u24(p+4),1+u24(p+7));
    } else if(kind==='VP8L') {
      if(frame||n<5||bytes[p]!==0x2f) bad();
      const size=data.getUint32(p+1,true);
      frame=bounds(1+(size&16383),1+(size>>>14&16383));
    } else if(kind==='VP8 ') {
      if(frame||n<10||u24(p+3)!==0x2a019d) bad();
      frame=bounds(data.getUint16(p+6,true)&16383,data.getUint16(p+8,true)&16383);
    }
    i=p+n+(n&1);
    if(i===bytes.length&&frame&&(!canvas||frame.every((d,j)=>d===canvas[j]))) return {size:frame};
  }
  bad();
}

function fit(ctx,w,h) {
  const s=(textureSide-2)/Math.max(w,h);
  ctx.translate((textureSide-w*s)/2,(textureSide-h*s)/2);
  ctx.scale(s,s);
}

const tags=['path','line','circle','ellipse','rect','polygon','polyline'];
const attributes=new Set(('xmlns version width height viewBox id fill stroke stroke-width stroke-linecap stroke-linejoin fill-rule '+
  'opacity d points cx cy r rx ry x y x1 y1 x2 y2').split(' '));
const scalar=value=>{
  if(value.length>32||!/^-?(?:\d+(?:\.\d*)?|\.\d+)(?:e[-+]?\d{1,2})?$/i.test(value)||Math.abs(+value)>65536) bad();
  return +value;
};
const coords=value=>(value??'').trim().split(/[\s,]+/).map(scalar);
function primitive(name,attrs) {
  const f=k=>scalar(attrs[k]??'0');
  if(name==='path') {
    const d=attrs.d;
    if(!d||!/^([Mm])[-\dMmZzLlHhVvCcSsQqTtAaEe+.,\s]+$/.test(d)) bad();
    if(d.length>32768) bad();
    for(const token of d.matchAll(/[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?/g)) scalar(token[0].replace(/^\+/,''));
    return new Path2D(d);
  }
  const shape=new Path2D();
  if(name==='rect') {
    const args=[f('x'),f('y'),f('width'),f('height')];
    if(args[2]<0||args[3]<0) bad();
    if(attrs.rx||attrs.ry) shape.roundRect(...args,{x:f(attrs.rx?'rx':'ry'),y:f(attrs.ry?'ry':'rx')});
    else shape.rect(...args);
  } else if(name==='circle'||name==='ellipse') {
    const circle=name==='circle';
    shape.ellipse(f('cx'),f('cy'),f(circle?'r':'rx'),f(circle?'r':'ry'),0,0,2*Math.PI);
  } else {
    const xy=name==='line'?['x1','y1','x2','y2'].map(f):coords(attrs.points);
    if(xy.length<4||xy.length%2) bad();
    shape.moveTo(xy[0],xy[1]);
    for(let i=2;i<xy.length;i+=2) shape.lineTo(xy[i],xy[i+1]);
    if(name==='polygon') shape.closePath();
  }
  return shape;
}
const paint=value=>{
  if(value!=='none'&&(!/^(?:#[a-f\d]{3,8}|[a-z]{1,24}|rgba?\([\d\s.,%]+\))$/i.test(value)||
      !CSS.supports('color',value)||/^(inherit|currentcolor|unset|revert|initial)$/i.test(value))) bad();
  return value;
};

// Parse a small drawing language. No SVG DOM, markup insertion, stylesheets,
// CSS URLs, <use>, animations or references ever reach the browser renderer.
function drawShapes(ctx,bytes) {
  if(bytes.length>131072) tooBig();
  const src=new TextDecoder('utf-8',{fatal:true}).decode(bytes)
    .replace(/^\s*<\?xml\s[^?<>]*\?>/,'').trim();
  const stack=[];
  let pos=0,size,count=0;
  const element=/<(\/?)([a-z]+)([^<>]*)>/y;
  const attribute=/\s+([\w-]+)\s*=\s*(?:"([^"<>&]*)"|'([^'<>&]*)')/y;
  while(pos<src.length) {
    if(src.startsWith('<!--',pos)) {
      pos=src.indexOf('-->',pos+4);
      if(pos<0) bad();
      pos+=3;continue;
    }
    if(/\s/.test(src[pos])) {pos++;continue;}
    element.lastIndex=pos;
    const token=element.exec(src);
    if(!token||++count>1024) bad();
    pos=element.lastIndex;
    const [,close,name,tail]=token;
    if(close) {
      if(tail.trim()||stack.pop()?.name!==name) bad();
      ctx.restore();continue;
    }
    const parent=stack.at(-1);
    if(!parent?(name!=='svg'||size):(!['g','svg'].includes(parent.name)||!(name==='g'||tags.includes(name)))) bad();
    if(stack.length>12) bad();
    const attrs=Object.create(null);
    const body=tail.trimEnd().replace(/\/$/,'').trimEnd();
    let j=0;
    while(j<body.length) {
      attribute.lastIndex=j;
      const a=attribute.exec(body);
      if(!a||!attributes.has(a[1])||Object.hasOwn(attrs,a[1])) bad();
      attrs[a[1]]=a[2]??a[3];
      j=attribute.lastIndex;
    }
    ctx.save();
    if(!parent) {
      const viewport=attrs.viewBox?coords(attrs.viewBox):[0,0,...['width','height'].map(k=>scalar((attrs[k]??'').replace(/px$/,'')))];
      if(viewport.length!==4) bad();
      const [x,y,w,h]=viewport;
      size=bounds(w,h);
      fit(ctx,w,h);ctx.translate(-x,-y);
    }
    const fill=paint(attrs.fill??parent?.fill??'black');
    const stroke=paint(attrs.stroke??parent?.stroke??'none');
    const rule=attrs['fill-rule']??parent?.rule??'nonzero';
    if(rule!=='evenodd'&&rule!=='nonzero') bad();
    if(attrs.opacity) ctx.globalAlpha*=Math.min(1,Math.max(0,scalar(attrs.opacity)));
    if(attrs['stroke-width']) ctx.lineWidth=scalar(attrs['stroke-width']);
    if(attrs['stroke-linecap']) ctx.lineCap=attrs['stroke-linecap'];
    if(attrs['stroke-linejoin']) ctx.lineJoin=attrs['stroke-linejoin'];
    if(tags.includes(name)) {
      const shape=primitive(name,attrs);
      if(fill!=='none') {ctx.fillStyle=fill;ctx.fill(shape,rule);}
      if(stroke!=='none') {ctx.strokeStyle=stroke;ctx.stroke(shape);}
    }
    if(tail.endsWith('/')) ctx.restore();
    else stack.push({name,fill,stroke,rule});
  }
  if(stack.length||!size) bad();
  return size;
}

export async function importImage(bytes,format) {
  if(!(bytes instanceof Uint8Array)||bytes.length>imageBytes) tooBig();
  const canvas=document.createElement('canvas');
  // Supersample fine lines before baking the compact grid. A tent filter
  // with a one-cell radius avoids jagged diagonals on the curved surface.
  const factor=4,edge=textureSide*factor;
  canvas.width=canvas.height=edge;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  ctx.scale(factor,factor);
  let size;
  if(format==='svg') {
    try {size=drawShapes(ctx,bytes);}
    catch {bad();}
  } else {
    const frame=imageHeader(bytes,format);
    if(frame.card) throw Error(tr('card.invalid'));
    size=frame.size;
    const bitmap=await createImageBitmap(new Blob([bytes],{type:'image/'+format})).catch(bad);
    try {
      if(bitmap.width*bitmap.height!==size[0]*size[1]) bad();
      size=bounds(bitmap.width,bitmap.height);
      fit(ctx,...size);
      ctx.imageSmoothingQuality='high';
      ctx.drawImage(bitmap,0,0);
    } finally {bitmap.close();}
  }
  const src=ctx.getImageData(0,0,edge,edge).data;
  const pixels=new Uint8ClampedArray(textureSide*textureSide*4);
  const weights=[1,3,5,7,7,5,3,1];
  for(let y=1;y<textureSide-1;y++) for(let x=1;x<textureSide-1;x++) {
    let r=0,g=0,b=0,a=0;
    for(let j=0;j<8;j++) for(let i=0;i<8;i++) {
      const k=((factor*y+j-2)*edge+factor*x+i-2)*4;
      const alpha=src[k+3]*weights[i]*weights[j];
      r+=alpha*src[k];g+=alpha*src[k+1];b+=alpha*src[k+2];a+=alpha;
    }
    if(a>0) pixels.set([r/a,g/a,b/a,a/1024],4*(y*textureSide+x));
  }
  return {size,pixels};
}
