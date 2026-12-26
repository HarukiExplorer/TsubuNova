import {gamePcm} from './game-sound.mjs';
import {clipOverview} from './clip.mjs';
import {unpackBank} from './foley.mjs';
import {mixSound,waveFile,auditionGains} from './mix.mjs';
import {validate} from './project.mjs';
import {clipRack,decodeRecording} from './recording.mjs';

const rack=clipRack();
let bank;
async function load() {
  const response=await fetch('/foley.wav');
  if(!response.ok) throw Error('bank');
  return unpackBank(new Uint8Array(await response.arrayBuffer()));
}

self.onmessage=async({data:{key,type,project,options}})=>{
  try {
    if(type==='clips') return self.postMessage({key,data:rack.list()});
    if(!import.meta.webDemo&&type==='preview') {
      const channels=decodeRecording(options.bytes);
      return self.postMessage({key,data:{channels,rate:48000,preview:auditionGains(channels)}},channels.map(x=>x.buffer));
    }
    if(type==='overview') {
      const clip=rack.samples.get(options.id);
      if(!clip) throw Error('sound.missing');
      const data=clipOverview(clip);
      return self.postMessage({key,data},[data.peaks.buffer]);
    }
    if(type==='link') {
      const item=await rack.link(options.bytes,options.expected);
      return self.postMessage({key,data:item});
    }
    if(type==='import-clips') {
      const data=await rack.linkAll(options.audio,{trackAdded:options.trackAdded===true});
      return self.postMessage({key,data});
    }
    if(type==='original') {
      const data=rack.original(options.id);
      return self.postMessage({key,data},[data.buffer]);
    }
    if(type==='forget') {
      rack.forget(options.id);
      return self.postMessage({key});
    }
    bank??=load().catch(error=>{bank=undefined;throw error;});
    const sources=await bank;
    if(type==='ready') return self.postMessage({key});
    if(!import.meta.webDemo&&type==='audition') {
      const temp=clipRack();
      const linked=await temp.linkAll(options.audio);
      const replacements=new Set();
      for(const [i,item] of linked.entries()) {
        const target=options.indices[i];
        if(!Number.isInteger(target)||!project.layers[target]) throw Error('sound.error');
        project.layers[target].sfx.sample=item.id;
        replacements.add(item.id);
      }
      const samples={get:id=>replacements.has(id)?temp.samples.get(id):rack.samples.get(id)};
      const mix=mixSound(validate(project),sources,{samples,yaw:options.yaw});
      return self.postMessage({key,data:mix},mix.channels.map(v=>v.buffer));
    }
    const result=mixSound(validate(project),sources,{...options,samples:rack.samples});
    if(!import.meta.webDemo&&type==='game-pcm') {
      const bytes=gamePcm(result,options.count);
      // Chunks must contain a multiple of 3 bytes except at the very end.
      const chunks=[];
      for(let i=0;i<bytes.length;i+=24576)
        chunks.push(btoa(String.fromCharCode(...bytes.subarray(i,i+24576))));
      return self.postMessage({key,data:chunks.join('')});
    }
    if(type==='mix-peaks') {
      const data=clipOverview(result.channels,2400);
      return self.postMessage({key,data},[data.peaks.buffer]);
    }
    if(type==='wav') {
      const bytes=waveFile(result);
      self.postMessage({key,data:{bytes,level:result.level}},[bytes.buffer]);
    } else self.postMessage({key,data:result},result.channels.map(v=>v.buffer));
  } catch(e) {
    const error=['sound.badTrim','sound.format','sound.size','sound.full','sound.other','sound.missing'].includes(e.message)?
      e.message:e.message==='missing-sample'?'sound.missing':'sound.error';
    self.postMessage({key,error});
  }
};
