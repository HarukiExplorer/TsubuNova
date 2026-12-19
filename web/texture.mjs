import {runtime} from './runtime-schema.mjs';
import {tr} from './i18n.mjs';

// A fixed, row-major premultiplied RGB8 grid. Models, project cards, MCP
// and engine packs never need to decode or retain the original image file.
export const textureSide=runtime.TextureSteps+1,textureLength=4*textureSide*textureSide;
export const textureQuads=(textureSide-1)**2,textureLimit=runtime.MaxTextures;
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
