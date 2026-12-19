import {sampleRate} from './foley.mjs';
import {tr} from './i18n.mjs';

export const maxGameAudio=64*1024*1024;
export const gameFrames=duration=>Math.round(duration*sampleRate);
export const gameBytes=(duration,channels)=>44+gameFrames(duration)*channels*2;

export function gameSettings(input) {
  if(!input||typeof input!=='object'||Array.isArray(input)||
     Object.keys(input).some(k=>!['mode','nearMeters','farMeters'].includes(k))) throw Error(tr('gameAudio.invalid'));
  if(input.mode==='stereo'&&Object.keys(input).length===1) return {mode:'stereo',channels:2,spatial:null};
  const {nearMeters=1,farMeters=30}=input;
  if(input.mode!=='spatial'||!Number.isFinite(nearMeters)||!Number.isFinite(farMeters)||
     nearMeters<.1||Math.fround(nearMeters)>=Math.fround(farMeters)||farMeters>1000) throw Error(tr('gameAudio.invalid'));
  return {mode:'spatial',channels:1,spatial:{rolloff:'linear',nearMeters,farMeters}};
}

// Interleaved signed little-endian PCM from the same stereo mix as the editor.
// Repeatable triangular dither keeps quiet decays smooth and patch hashes
// stable. Leave true silence untouched. Spatial panning belongs to the game.
export function gamePcm({channels,rate},count) {
  if(rate!==sampleRate||![1,2].includes(count)||channels.length!==2) throw Error(tr('gameAudio.invalid'));
  const [left,right]=channels,n=left.length;
  if(!n||n>sampleRate*30||right.length!==n) throw Error(tr('gameAudio.invalid'));
  const bytes=new Uint8Array(n*count*2),view=new DataView(bytes.buffer);
  let seed=0x23af4e1d,offset=0;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const put=value=>{
    const scaled=value===0?0:Math.round(value*32768+random()-random());
    view.setInt16(offset,Math.max(-32768,Math.min(32767,scaled)),true);
    offset+=2;
  };
  for(let i=0;i<n;i++) {
    if(count===1) put((left[i]+right[i])*.5);
    else {put(left[i]);put(right[i]);}
  }
  return bytes;
}
