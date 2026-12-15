// Reproduce the README loops from the same Wasm kernel and HDR compositor as
// the offline renderer. No screen capture, remote service or game engine needed.
import {spawnSync} from 'node:child_process';
import {mkdirSync,readFileSync,statSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {presets} from '../web/presets.mjs';
import {multiview,sheet} from '../lib/quality.mjs';
import {parseProject,serializeProject} from '../web/project.mjs';
import {camera,expose,kernel} from '../web/renderer.mjs';

const example=name=>parseProject(readFileSync(new URL('../examples/'+name+'.tsubunova.json',import.meta.url),'utf8'));
const clips=[
  {id:'solar-vortex',project:presets.find(p=>p.name==='Solar Vortex'),seconds:3,pitch:.27,zoom:1},
  {id:'spirit-bloom',project:presets.find(p=>p.name==='Spirit Bloom'),seconds:2,pitch:.23,zoom:.99},
  {id:'crystal-vein',project:example('Stone'),seconds:3.6,freeze:1.5,pitch:.25,zoom:1.03},
  {id:'astral-bloom',project:example('AstralBloom'),seconds:6,pitch:0,zoom:1,orbit:true}
];
const requested=process.argv.slice(2);
for(const id of requested) if(!clips.some(c=>c.id===id)) throw Error('Unknown gallery clip '+id);
const ffmpeg=process.env.FFMPEG_PATH||'ffmpeg';
const directory=new URL('../docs/media/',import.meta.url);
mkdirSync(directory,{recursive:true});
const core=await kernel(readFileSync(new URL('../web/tsubunova.wasm',import.meta.url)));
const width=400,height=280;
for(const {id,project,seconds,pitch,zoom,freeze,orbit} of clips) {
  if(requested.length&&!requested.includes(id)) continue;
  core.set(project);
  // GIF timing is in centiseconds. Use the complete layer cycle, with no
  // duplicated endpoint. Freeze the mesh and orbit it once for the turntable.
  const count=Math.round(seconds*20);
  const frames=[];
  for(let i=0;i<count;i++) {
    const frame=await expose(core,width,height,3,offset=>{
      const phase=(i+.5+offset*.65)/count;
      const angle=2*Math.PI*phase;
      // Pass exactly through both side views while the flower animates.
      const yaw=orbit?angle:.46+(freeze===undefined?.48*Math.sin(angle):angle);
      const cam=camera({yaw,pitch:orbit?.42*Math.sin(2*angle):pitch,zoom},project,width,height);
      return {cam,frame:core.frame(project.seed,freeze??(seconds*phase),cam)};
    });
    frames.push(Buffer.from(frame.buffer,frame.byteOffset,frame.byteLength));
  }
  const file=fileURLToPath(new URL(id+'.gif',directory));
  const result=spawnSync(ffmpeg,[
    '-v','error','-f','rawvideo','-pix_fmt','rgba','-s',width+'x'+height,'-r','20','-i','pipe:0',
    '-filter_complex','[0:v]split[v][p];[p]palettegen=stats_mode=diff:max_colors=164[pal];[v][pal]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle',
    '-loop','0','-f','gif','pipe:1'
  ],{input:Buffer.concat(frames),maxBuffer:32*1024*1024,windowsHide:true});
  if(result.error?.code==='ENOENT') throw Error('Install FFmpeg or set FFMPEG_PATH to the FFmpeg executable.');
  if(result.error) throw result.error;
  if(result.status!==0) throw Error(result.stderr.toString());
  writeFileSync(file,result.stdout);
  if(id==='astral-bloom') {
    const {image}=await sheet(project,multiview(project,{time:1.2}),{width:384});
    writeFileSync(new URL('astral-views.png',directory),image);
  }
  if(presets.includes(project)) writeFileSync(new URL(id+'.tsubunova.json',directory),serializeProject(project));
  console.log(id,count+' frames',Math.round(statSync(file).size/1024)+' KiB');
}
