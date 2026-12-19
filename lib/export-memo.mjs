import {createHash} from 'node:crypto';
import {serializeProject} from '../web/project.mjs';

export const memoLimit=64*1024*1024;
export const memoSlots=96;
export const memoLifetime=5*60*1000;

// Use only validated inputs, never fingerprints supplied by an update manifest.
// Keep all simulation dependencies including layer order and linked motion.
const fingerprint=(kind,value)=>kind+':'+createHash('sha256').update(serializeProject(value)).digest('hex');
const simulation=({name,group,locked,sfx,...layer})=>layer;
export function volumeKey({name,effectId,audio,markers,layers,...rest}) {
  return fingerprint('field',{...rest,layers:layers.map(simulation)});
}
export const meshKey=(p,i)=>fingerprint('obj',[p.seed,i,simulation(p.layers[i])]);
export const opticsKey=(source,programs,gl)=>fingerprint(gl?'glsl':'hlsl',[source,programs.map(p=>p.key)]);

// The byte cap includes the actual encoded fields, UTF-8 OBJ and shader data.
// Use dedicated buffers. No published ZIP or caller can mutate a retained copy.
export function createExportMemo({limit=memoLimit,slots=memoSlots,lifetime=memoLifetime}={}) {
  const entries=new Map();
  let bytes=0,hits=0,misses=0,timer;
  function stats() {return {bytes,entries:entries.size,limit,hits,misses};}
  function clear() {
    clearTimeout(timer);entries.clear();
    bytes=hits=misses=0;
  }
  function take(key,build) {
    const saved=entries.get(key);
    if(saved) {
      hits++;
      entries.delete(key);entries.set(key,saved);
      return Buffer.from(saved);
    }
    misses++;
    const value=build();
    if(!Buffer.isBuffer(value)) throw TypeError('Expected an export buffer');
    if(value.length>limit||slots<1) return value;
    while(bytes+value.length>limit||entries.size>=slots) {
      const id=entries.keys().next().value;
      bytes-=entries.get(id).length;entries.delete(id);
    }
    const copy=Buffer.alloc(value.length);
    value.copy(copy);
    bytes+=copy.length;entries.set(key,copy);
    return value;
  }
  return {stats,clear,has:key=>entries.has(key),get(key,build) {
    clearTimeout(timer);
    try {return take(key,build);}
    finally {if(lifetime>0) {timer=setTimeout(clear,lifetime);timer.unref();}}
  }};
}
