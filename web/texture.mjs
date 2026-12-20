import {runtime} from './runtime-schema.mjs';
import {tr} from './i18n.mjs';

// A fixed, row-major premultiplied RGB8 grid. Models, project cards, MCP
// and engine packs never need to decode or retain the original image file.
export const textureSide=runtime.TextureSteps+1,textureLength=4*textureSide*textureSide;
export const textureQuads=(textureSide-1)**2,textureLimit=runtime.MaxTextures;
// One duration moves by a whole number of tiles or mirrored round trips.
export const flowLimits=Object.freeze({tiles:[1,4,1],u:[-4,4,1],v:[-4,4,1],ripple:[0,1,.01]});
export const flowDefaults=Object.freeze({tiles:1,u:1,v:0,ripple:.25,mirror:true});
export const flowFields=Object.fromEntries(Object.entries(flowLimits).map(([key,[minimum,maximum,step]])=>
  [key,{type:step===1?'integer':'number',minimum,maximum}]));
export function readTexture(value) {
  if(typeof value==='string'&&value.length===textureLength&&/^[A-Za-z0-9+/]+$/.test(value))
    return Uint8Array.from(atob(value),c=>c.charCodeAt(0));
  throw Error(tr('tex.invalid'));
}
export function storePixels(rgba,mask=false) {
  if(!(rgba instanceof Uint8ClampedArray)||rgba.length!==textureLength) throw Error(tr('tex.invalid'));
  const rgb=new Uint8Array(textureSide*textureSide*3);
  for(let i=0,j=0;i<rgba.length;i+=4) {
    const a=rgba[i+3]/255;
    for(let c=0;c<3;c++) rgb[j++]=Math.round(a*(mask?255:rgba[i+c]));
  }
  if(!rgb.some(Boolean)) throw Error(tr('tex.blank'));
  return btoa(String.fromCharCode(...rgb));
}
