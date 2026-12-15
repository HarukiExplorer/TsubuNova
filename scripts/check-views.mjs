// Dense offline camera sweep for a single project. The editor's quick check
// remains independent of sweep size. Keep only measurements in memory.
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {checkAngles,metrics} from '../lib/quality.mjs';
import {getSimulation} from '../mcp/preview.mjs';
import {parseProject} from '../web/project.mjs';
import {camera,referenceFrame} from '../web/renderer.mjs';

const usage='node scripts/check-views.mjs input.tsubunova.json output.csv [--step 15|30|45|90] [--times 1.2,2.7,4.8] [--both] [--min-retention 0.12] [--overwrite]';
const size=160,rad=Math.PI/180;
export function grid(step) {
  if(![15,30,45,90].includes(step)) throw Error('Choose 15, 30, 45 or 90 degrees for --step.');
  const angles=[];
  for(let pitch=90;pitch>=-90;pitch-=step) {
    // All longitudes at each pole share the same viewing direction.
    for(let yaw=0;yaw<(Math.abs(pitch)===90?1:360);yaw+=step) angles.push({yaw,pitch});
  }
  return angles;
}

export async function checkViews(args,log=console.log) {
  const {positionals,values:v}=parseArgs({args,allowPositionals:true,options:{
    step:{type:'string',default:'30'},times:{type:'string'},both:{type:'boolean'},
    'min-retention':{type:'string',default:'0'},overwrite:{type:'boolean'}
  }});
  if(positionals.length!==2||!/\.csv$/i.test(positionals[1])) throw Error(usage);
  const [source,file]=positionals;
  if(existsSync(file)&&!v.overwrite) throw Error('Output exists. Choose a new path or use --overwrite.');
  const angles=grid(Number(v.step)),threshold=Number(v['min-retention']);
  if(!v['min-retention'].trim()||!Number.isFinite(threshold)||threshold<0||threshold>1) throw Error('--min-retention must be between 0 and 1.');
  const p=parseProject(readFileSync(source,'utf8'));
  const times=v.times===undefined?[(await checkAngles(p)).time]:v.times.split(',').map(s=>s.trim()?Number(s):NaN);
  if(times.length>12||new Set(times).size!==times.length||times.some(t=>!Number.isFinite(t)||t<0||t>p.duration))
    throw Error('Choose 1–12 distinct times from 0 to '+p.duration+' seconds.');
  const core=await getSimulation(p);
  core.set(p);
  const rows=['projection,time_s,yaw_deg,pitch_deg,coverage,contrast_energy,white_share,border_energy,luminance,peak'];
  const summary=[];
  for(const ortho of v.both?[false,true]:[false]) for(const time of times) {
    const projection=ortho?'orthographic':'perspective';
    let min=Infinity,max=0,weakest;
    for(const {yaw,pitch} of angles) {
      const cam=camera({yaw:yaw*rad,pitch:pitch*rad,zoom:1,ortho},p,size,size);
      const rgba=referenceFrame(core.frame(p.seed,time,cam),cam,size,size,core,true);
      const {coverage,energy,white,edgeEnergy,luminance,peak}=metrics(rgba,size,size);
      rows.push([projection,time,yaw,pitch,coverage,energy,white,edgeEnergy,luminance,peak].join(','));
      if(energy<min) {min=energy;weakest={yaw,pitch};}
      max=Math.max(max,energy);
    }
    const retention=max?min/max:0;
    summary.push({projection,time,count:angles.length,weakest,retention});
    log(projection+' '+time+' s, '+angles.length+' views, '+(100*retention).toFixed(2)+'% retention, '+
      (max?'weakest yaw '+weakest.yaw+'°, pitch '+weakest.pitch+'°':'no contrast'));
  }
  mkdirSync(dirname(file),{recursive:true});
  writeFileSync(file,rows.join('\n')+'\n',{flag:v.overwrite?'w':'wx'});
  return {summary,passed:summary.every(s=>s.retention>=threshold)};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  try {
    const result=await checkViews(process.argv.slice(2));
    if(!result.passed) {console.error('Below the requested minimum. The CSV contains all measurements.');process.exitCode=1;}
  } catch(error) {console.error(error.message);process.exitCode=2;}
}
