import {unpackBank} from './foley.mjs';
import {mixSound,waveFile} from './mix.mjs';
import {validate} from './project.mjs';

let bank;
async function load() {
  const response=await fetch('/foley.wav');
  if(!response.ok) throw Error('bank');
  return unpackBank(new Uint8Array(await response.arrayBuffer()));
}

self.onmessage=async({data:{key,type,project,options}})=>{
  try {
    bank??=load().catch(error=>{bank=undefined;throw error;});
    const sources=await bank;
    if(type==='ready') return self.postMessage({key});
    const result=mixSound(validate(project),sources,options);
    if(type==='wav') {
      const bytes=waveFile(result);
      self.postMessage({key,data:{bytes,level:result.level}},[bytes.buffer]);
    } else self.postMessage({key,data:result},result.channels.map(v=>v.buffer));
  } catch(e) {
    self.postMessage({key,error:e.message==='missing-sample'?'sound.missing':'sound.error'});
  }
};
