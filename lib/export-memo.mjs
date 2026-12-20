// @ts-check
import {createHash} from 'node:crypto';
import {serializeProject} from '../web/project.mjs';

export const memoLimit=64*1024*1024;
export const memoSlots=96;
export const memoLifetime=5*60*1000;

// Use only validated inputs, never fingerprints supplied by an update manifest.
// Keep all simulation dependencies including layer order and linked motion.
/** @param {string} kind @param {unknown} value */
const fingerprint=(kind,value)=>kind+':'+createHash('sha256').update(serializeProject(value)).digest('hex');

/**
 * @typedef {{name?:string,group?:string,locked?:boolean,sfx?:unknown} & Record<string,unknown>} CacheLayer
 * @typedef {{name?:string,effectId?:string,audio?:unknown,markers?:unknown,layers:CacheLayer[]} & Record<string,unknown>} CacheProject
 */
/** @param {CacheLayer} layer */
const simulation=({name,group,locked,sfx,...layer})=>layer;
/** @param {CacheProject} project */
export function volumeKey({name,effectId,audio,markers,layers,...rest}) {
  return fingerprint('field',{...rest,layers:layers.map(simulation)});
}
/** @param {{seed:number,layers:CacheLayer[]}} p @param {number} i */
export const meshKey=(p,i)=>fingerprint('obj',[p.seed,i,simulation(p.layers[i])]);
/** @param {string} source @param {{key:string}[]} programs @param {boolean} gl */
export const opticsKey=(source,programs,gl)=>fingerprint(gl?'glsl':'hlsl',[source,programs.map(p=>p.key)]);

// The byte cap includes the actual encoded fields, UTF-8 OBJ and shader data.
// Use dedicated buffers. No published ZIP or caller can mutate a retained copy.
/** @param {{limit?:number,slots?:number,lifetime?:number}} [options] */
export function createExportMemo({limit=memoLimit,slots=memoSlots,lifetime=memoLifetime}={}) {
  /** @type {Map<string,Buffer>} */
  const entries=new Map();
  /** @type {NodeJS.Timeout | undefined} */
  let timer;
  let bytes=0,hits=0,misses=0;
  function stats() {return {bytes,entries:entries.size,limit,hits,misses};}
  function clear() {
    clearTimeout(timer);entries.clear();
    bytes=hits=misses=0;
  }
  /** @param {string} key @param {()=>Buffer} build */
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
      const oldest=entries.entries().next();
      if(oldest.done) break;
      const [id,entry]=oldest.value;
      bytes-=entry.length;entries.delete(id);
    }
    const copy=Buffer.alloc(value.length);
    value.copy(copy);
    bytes+=copy.length;entries.set(key,copy);
    return value;
  }
  /** @param {string} key */
  function has(key) {return entries.has(key);}
  /** @param {string} key @param {()=>Buffer} build */
  function get(key,build) {
    clearTimeout(timer);
    try {return take(key,build);}
    finally {if(lifetime>0) {timer=setTimeout(clear,lifetime);timer.unref();}}
  }
  return {stats,clear,has,get};
}
