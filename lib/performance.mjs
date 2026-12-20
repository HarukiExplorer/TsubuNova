// @ts-check
import {quadCount} from '../web/project.mjs';
import {timeline} from '../web/timing.mjs';
import {profiles,gasCost} from '../web/detail.mjs';
export {profiles,gasCost,optimizeDraw} from '../web/detail.mjs';

// Count covered samples in the actual reference rasterizer, before depth rejection.
// A source index follows its quad through mesh sorting and gas proxy removal.
/**
 * @typedef {{enabled:boolean,motion:string,count:number,trail:number}} DrawLayer
 * @typedef {ReturnType<typeof counters>} DrawCounters
 */
/**
 * @param {{layers:DrawLayer[]}} cam
 * @param {number} width
 * @param {number} height
 */
export function counters(cam,width,height) {
  const layers=cam.layers;
  const indices=new Uint8Array(layers.reduce((n,l)=>n+quadCount(l),0));
  let offset=0;
  layers.forEach((l,index)=>{
    const end=offset+quadCount(l);
    indices.fill(index,offset,end);offset=end;
  });
  return {width,height,indices,counts:new Uint32Array(layers.length),pixels:new Uint32Array(width*height)};
}

/** @param {number} n */
const round=n=>Math.round(n*1000)/1000;

/** @param {DrawCounters} draw */
function heatmap({width,height,pixels}) {
  const cols=32,rows=18,totals=new Float64Array(cols*rows),counts=new Uint32Array(cols*rows);
  let peak=0;
  for(let y=0;y<height;y++) for(let x=0;x<width;x++) {
    const n=pixels[y*width+x];
    const i=Math.floor(y*rows/height)*cols+Math.floor(x*cols/width);
    totals[i]+=n;counts[i]++;
    peak=Math.max(peak,n);
  }
  return {cols,rows,peak,values:Array.from(totals,(n,i)=>round(n/counts[i]))};
}

/**
 * @param {{layers:DrawLayer[],duration:number}} p
 * @param {{draw:DrawCounters}[]} shots
 */
export function drawReport(p,shots) {
  /** @type {DrawLayer[]} */
  const ordered=timeline(p.layers);
  const layers=ordered.map((l,index)=>({index,quads:quadCount(l),screens:0,frame:0}));
  const frames=shots.map(({draw},frame)=>{
    let samples=0;
    draw.counts.forEach((n,i)=>{
      const screens=n/(draw.width*draw.height);
      if(layers[i].screens<screens) Object.assign(layers[i],{screens,frame});
      samples+=n;
    });
    return samples/(draw.width*draw.height);
  });
  const frame=frames.indexOf(Math.max(...frames));
  const draw=shots[frame].draw;
  return {profiles,width:draw.width,height:draw.height,frame,screens:round(frames[frame]),samples:frames.map(round),
    heat:heatmap(draw),layers:layers.map(l=>({...l,screens:round(l.screens)})),gas:gasCost(p)};
}
