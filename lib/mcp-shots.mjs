import {getSimulation,png} from '../mcp/preview.mjs';
import {referenceFrame} from '../web/renderer.mjs';
import {prepareShot,shotInput,shotMoment,shotPicture,replayRates,startView} from '../web/shot-record.mjs';
import {contacts} from '../web/skill.mjs';
import {studyIds,factoryProject,studyReplay} from '../web/impact-studies.mjs';
import {skillIds} from '../web/skill-samples.mjs';
import {surfaces,propagation,residues} from '../web/response-geometry.mjs';
import {buildResponse,samplePreview} from '../web/response-builder.mjs';
import {formats} from '../web/formats.mjs';

export const replayId={type:'string',pattern:'^shot-[0-9a-f]{20}$',description:'Replay identifier returned by tsubunova_replay or tsubunova_showcase.'};
export const rate={type:'number',enum:replayRates,description:'Playback speed. The saved input always uses real time.'};
const validateRate=shot=>{
  if(shot.duration>30) throw Error('Keep the replay within 30 seconds. Use a shorter hold or faster rate.');
};

export async function takePicture(store,{id,replayId:key,record,rate=1,time,size=512,...options}) {
  if(Number(key!==undefined)+Number(record!==undefined)+Number(Object.keys(options).length>0)>1)
    throw Error('Choose one of replayId, an editor record or new shot settings.');
  const project=store.read(id);
  if(!project.skill) throw Error('Select a playable skill revision. Use tsubunova_skill first.');
  if(key) record=store.readReplay(project,key);
  if(!record) {
    const {hold=project.skill.seconds,branch='hit',cut=null,aim=null,camera,yaw,pitch,zoom}=options;
    const view=startView();
    if(yaw!==undefined) view.yaw=yaw*Math.PI/180;
    if(pitch!==undefined) view.pitch=pitch*Math.PI/180;
    if(zoom!==undefined) view.zoom=zoom;
    const {ortho:_ortho,...eye}=view;
    record=shotInput({hold,branch,cut,aim,keys:[{...eye,aim,at:0}]});
    if(camera) record.camera=camera;
  }
  const shot=prepareShot(project,record,undefined,rate);
  validateRate(shot);
  const {parts,hold,cut,branch}=shot.plan;
  const last=parts.at(-1);
  const at=time??(last.at+Math.min(.12,(last.until-last.at)*.35))/rate;
  if(!Number.isFinite(at)||at<0||at>shot.duration) throw Error('Choose a time within the replay in seconds.');
  if(![256,384,512,768].includes(size)) throw Error('Invalid preview size.');
  const {cam,time:sourceTime}=shotPicture(project,shot,at,size,size);
  const {sample,aim}=shotMoment(shot,at);
  const core=await getSimulation(project);
  core.set(project);
  const frame=core.frame(project.seed,sourceTime,cam);
  const image=png(size,size,referenceFrame(frame,cam,size,size,core));
  const file=await store.saveReplay(project,record);
  const timeline=parts.map(({at,until,signal,cue})=>({signal,cue:cue.id,start:at/rate,end:until/rate}));
  return {image,meta:{...file,id,hold,branch,cut,rate,timeline,duration:shot.duration,
    preview:{time:at,signal:sample.signal,sourceTime,aim,size}}};
}

export function registerShots({tool,object,number,id,store,saveWithCheck}) {
  const branch={type:'string',enum:contacts};
  const point={type:'array',minItems:3,maxItems:3,items:number(-2000,2000)};
  const nullable=type=>({anyOf:[type,{type:'null'}]});
  const camera=object({shake:number(0,1),flash:number(0,1),freeze:number(0,.12)},['shake','flash','freeze']);
  const hold=number(0,30,'Seconds to charge. Defaults to the authored full charge.');
  const cut=number(0,30,'Omit for normal contact, use zero to cancel charge or seconds into flight to interrupt.');
  const key=object({at:number(0,30),yaw:number(-10000,10000),pitch:number(-1.54,1.54),zoom:number(.55,2.6),
    aim:nullable(point)},['at','yaw','pitch','zoom','aim']);
  const record=object({format:{type:'string',enum:[formats.replay.format]},version:{type:'integer',enum:[formats.replay.version]},
    branch,hold,cut:nullable(cut),aim:nullable(point),camera,keys:{type:'array',minItems:1,maxItems:960,items:key}},
  ['format','version','branch','hold','cut','aim','keys']);
  tool('replay','Replay a skill and save its input',
    'Return a PNG and a timed cue list. Save a portable input-only replay (30 s maximum) for the editor. '+
    'Pass a skill revision id with optional hold, branch, cut, aim and camera, OR an editor record, OR the replayId of a previous take. '+
    'Reuse the replayId with an edited revision for comparison. Defaults to a moment in the final response.',
    object({id,replayId,record,rate,hold,branch,cut,camera,aim:{...point,description:'Cast target [x,y,z] in cm.'},
      yaw:number(-360,360,'Degrees'),pitch:number(-88,88,'Degrees'),zoom:number(.55,2.6),
      time:number(0,30,'Seconds on the replay clock, after applying rate.'),size:{type:'integer',enum:[256,384,512,768]}},['id']),
    false,args=>takePicture(store,args));
  tool('showcase','Create an impact example and replay',
    'Pick a sample from tsubunova_list under showcases. Save an editable skill and its camera and input replay. '+
    'Pass the returned id and replayId together to tsubunova_replay for a PNG or tsubunova_export_movie for a clip.',
    object({sample:{type:'string',enum:studyIds}},['sample']),false,
    async({sample})=>{
      const project=factoryProject(sample);
      const record=studyReplay(sample,project);
      const revision=await saveWithCheck(store,project);
      const {replayId,...replay}=await store.saveReplay(project,record);
      return {...revision,sample,branch:record.branch,replayId,replay};
    });
  tool('impact','Add a directional surface response',
    'Supply either a factory sample to replace its contact or a saved skill id to append layers to a copy. '+
    'Use a surface normal [x,y,z], distance in cm and heading in degrees. Keep the result under 24 layers. '+
    'Only a factory sample can omit silent hit decorations and only with allowTrim=true.',
    object({id,sample:{type:'string',enum:skillIds},branch,allowTrim:{type:'boolean'},
      material:{type:'string',enum:surfaces},path:{type:'string',enum:propagation},residue:{type:'string',enum:residues},
      normal:point,distance:number(40,180),heading:number(-180,180)},['material']),false,
    async({sample,id,branch='hit',allowTrim=false,...options})=>{
      if(Boolean(id)===Boolean(sample)) throw Error('Supply one skill id or factory sample.');
      if(id&&allowTrim) throw Error('A saved skill never allows trimming.');
      const {project,trimmed}=sample?samplePreview(sample,branch,options):
        {project:buildResponse(store.read(id),branch,options),trimmed:0};
      if(trimmed&&!allowTrim) throw Error('This factory variant needs to omit '+trimmed+' silent hit layer(s). Set allowTrim=true or choose a simpler response.');
      return {...await saveWithCheck(store,project),branch,trimmed,...(sample?{sample}:{baseId:id})};
    });
}
