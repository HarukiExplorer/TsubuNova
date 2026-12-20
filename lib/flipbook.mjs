import {tr} from '../web/i18n.mjs';
import {readFileSync} from 'node:fs';
import {setImmediate} from 'node:timers/promises';
import {zip} from './export.mjs';
import {png} from '../mcp/preview.mjs';
import {validate,serializeProject} from '../web/project.mjs';
import {camera,kernel,expose} from '../web/renderer.mjs';
import {volumetric,portableField} from '../web/volume.mjs';

const allowed=['frames','tile','yaw','pitch','zoom','ortho','start','end','scale','samples','shutter'];
export async function flipbook(project,options={},signal) {
  const {data,manifest}=await flipbookFiles(project,options,signal);
  return {bytes:zip(data),manifest};
}
// Release packs put the RGBA sheets in separate folders, without nested ZIPs.
export async function flipbookFiles(project,options={},signal) {
  const p=validate(project);
  if(!options||typeof options!=='object'||Array.isArray(options)||Object.keys(options).some(k=>!allowed.includes(k))) throw Error(tr('render.options'));
  const {frames=36,tile=256,yaw=26.36,pitch=15.47,zoom=1,ortho=false,start=0,end=p.duration,scale=1,samples=1,shutter=.5}=options;
  if(![1,2].includes(scale)||![1,2,4].includes(samples)||!Number.isFinite(shutter)||shutter<0||shutter>1)
    throw Error(tr('rig.sampleError'));
  if(![16,36,64].includes(frames)||![128,256,512].includes(tile)) throw Error(tr('render.tile'));
  if(![yaw,pitch,zoom,start,end].every(Number.isFinite)||Math.abs(yaw)>360||Math.abs(pitch)>90||
    zoom<.1||zoom>12||typeof ortho!=='boolean') throw Error(tr('render.camera'));
  if(start<0||end>p.duration||start>=end) throw Error(tr('render.time'));
  signal?.throwIfAborted();
  const side=Math.sqrt(frames),size=side*tile,stride=4*size+1;
  const padding=2,inner=tile-2*padding;
  const pixels=Buffer.alloc(size*stride);
  const high=p.look?.quality==='high'&&p.layers.some(l=>l.enabled&&l.motion==='volume');
  const core=await kernel(readFileSync(new URL(high?'../web/tsubunova-hd.wasm':'../web/tsubunova.wasm',import.meta.url)));
  const cam=camera({yaw:yaw*Math.PI/180,pitch:pitch*Math.PI/180,zoom,ortho},p,inner,inner);
  core.set(p);
  const secondsPerFrame=(end-start)/frames;
  const manifest={version:1,name:p.name,image:'Atlas.png',width:size,height:size,columns:side,rows:side,tile,
    frames,start,end,secondsPerFrame,fps:1/secondsPerFrame,loop:p.loop && start===0 && end===p.duration,alpha:'straight',origin:'top-left',
    order:'row-major',padding,camera:{yaw,pitch,zoom,ortho},cells:[]};
  if(samples>1||scale>1) manifest.sampling={scale,samples,shutter:samples>1?shutter:0};
  for(let i=0;i<frames;i++) {
    await setImmediate();
    signal?.throwIfAborted();
    const time=start+(i+.5)*secondsPerFrame;
    const rgba=await expose(core,inner,inner,samples,k=>{
      signal?.throwIfAborted();
      const frame=core.frame(p.seed,time+k*secondsPerFrame*shutter,cam);
      if(volumetric(cam)) cam.field=portableField(cam,core,core.native.volumeSize());
      return {frame,cam};
    },null,'cutout',scale);
    const x=(i%side)*tile+padding,y=Math.floor(i/side)*tile+padding;
    manifest.cells.push({index:i,time,x,y,width:inner,height:inner,uv:[x/size,y/size,(x+inner)/size,(y+inner)/size]});
    for(let row=0;row<inner;row++) {
      const a=row*inner*4;
      pixels.set(rgba.subarray(a,a+inner*4),1+4*x+stride*(y+row));
    }
  }
  signal?.throwIfAborted();
  const guide=`TsubuNova | Flipbook
Atlas.png       RGBA8 / straight alpha / ${size} × ${size}
Atlas.json      ${side} × ${side} / ${frames} frames / ${manifest.fps.toFixed(4)} fps
Project.tsubunova.json

Read Atlas.png from left to right, starting at the top left. Continue on the next row.
Use a ${side} × ${side} grid and play it over ${(end-start).toFixed(4)} seconds.
Use straight alpha blending. The image already includes bloom.
Each cell in Atlas.json has a sample time and bounds excluding a 2 px gutter.
UV bounds are [u0,v0,u1,v1] from the top left. Disable mipmaps if tiles bleed.
The camera and lighting are baked. Open Project.tsubunova.json in TsubuNova to change the view.
`;
  const data=new Map([['Atlas.png',png(size,size,pixels,true)],['Atlas.json',Buffer.from(JSON.stringify(manifest,null,2)+'\n')],
    ['Project.tsubunova.json',Buffer.from(serializeProject(p))],['README.txt',Buffer.from(guide)]]);
  return {data,manifest,pixels};
}
