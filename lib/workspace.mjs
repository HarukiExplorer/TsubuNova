import {generatedMix} from './mcp-sound-files.mjs';
import {maxReplayBytes,readShot} from '../web/shot-record.mjs';
import {execFile} from 'node:child_process';
import {createHash,randomUUID} from 'node:crypto';
import {linkSync,lstatSync,mkdirSync,readFileSync,readdirSync,unlinkSync,writeFileSync} from 'node:fs';
import {join,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseProject,quadCount,total,validate,serializeProject} from '../web/project.mjs';
import {makePartPack,packRecordings} from '../web/part-pack.mjs';
import {shelfLimit} from '../web/part-reuse.mjs';
import {mixSound,waveFile} from '../web/mix.mjs';
import {soundBank} from './game-audio.mjs';
import {presets} from '../web/presets.mjs';
import {createExportMemo} from './export-memo.mjs';
import {exportPackage,planExport,zip} from './export.mjs';
import {manifestName,maxManifest} from './export-manifest.mjs';
import {renderCard} from './card.mjs';
import {flipbook} from './flipbook.mjs';

const builtins=new Map(presets.map(p=>[p.name.toLowerCase().replaceAll(' ','-'),p]));
export const presetIds=[...builtins.keys()];
const hash=data=>createHash('sha256').update(data).digest('hex');
const revPattern=/^fx-[0-9a-f]{20}$/;
const filenamePattern=/^(fx-[0-9a-f]{20})\.(?:tsubunova|flux)\.json$/;

const revision=p=>'fx-'+hash(serializeProject(p)).slice(0,20);
export function summary(id,p) {
  const visible=p.layers.filter(l=>l.enabled);
  return {id,name:p.name,duration:p.duration,loop:p.loop,layers:p.layers.length,
    particles:total(p),visibleParticles:total({layers:visible}),
    quads:visible.reduce((sum,l)=>sum+quadCount(l),0)};
}
function directory(path,create) {
  if(create) mkdirSync(path,{recursive:true});
  const stat=lstatSync(path,{throwIfNoEntry:false});
  if(!stat) return false;
  if(!stat.isDirectory()||stat.isSymbolicLink()) throw Error('TsubuNova storage must be a real directory.');
  return true;
}
// Node's rename can replace a competing writer. File.Move(source,dest)
// refuses an existing target. Paths are data, never PowerShell source.
async function moveOnWindows(temp,path,original) {
  const {SystemRoot,TEMP,TMP}=process.env;
  if(!SystemRoot || !isAbsolute(SystemRoot)) throw original;
  const exe=join(SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
  const script=`try { [IO.File]::Move($env:TSUBU_FROM,$env:TSUBU_TO); exit 0 }
    catch {
      if (($_.Exception.GetBaseException().HResult -band 65535) -in 80,183) { exit 17 }
      exit 1
    }`;
  // Wait for the child to exit before cleaning up its source. Keep the
  // MCP event loop free while Windows starts PowerShell or times out.
  await new Promise((resolve,reject)=>{
    execFile(exe,['-NoLogo','-NoProfile','-NonInteractive','-Command',script],{
      env:{SystemRoot,TEMP,TMP,TSUBU_FROM:temp,TSUBU_TO:path},
      windowsHide:true,timeout:10000
    },error=>{
      if(!error) return resolve();
      if(error.code===17 && !error.killed)
        return reject(Object.assign(Error('Destination exists'),{code:'EEXIST'}));
      reject(original);
    });
  });
}
// Serialize only the fallback moves so bursts cannot spawn unbounded
// PowerShell processes. A failed move must not poison the next request.
let pendingMove=Promise.resolve();
// Publish a complete file without clobbering a concurrent writer or following
// a pre-existing symlink. All project and ZIP names are derived here.
async function publish(path,bytes) {
  const temp=path+'.'+randomUUID()+'.tmp';
  writeFileSync(temp,bytes,{flag:'wx',mode:0o600});
  let moved=false;
  try {
    try {linkSync(temp,path);}
    catch(err) {
      if(process.platform!=='win32'||!['EPERM','EACCES','ENOTSUP','ENOSYS'].includes(err.code)) throw err;
      const move=pendingMove.then(()=>moveOnWindows(temp,path,err));
      pendingMove=move.catch(()=>{});
      await move;
      moved=true;
    }
  } catch(e) {
    if(e.code!=='EEXIST') throw e;
    const stat=lstatSync(path);
    if(!stat.isFile() || stat.size!==bytes.length || !readFileSync(path).equals(bytes))
      throw Error('A different file already occupies this id. No files changed.');
  } finally {
    // A timeout can race with a successful move. Do not mask the error
    // or remove a published destination if the source is already gone.
    if(!moved) {
      try {unlinkSync(temp);}
      catch(error) {if(error.code!=='ENOENT') throw error;}
    }
  }
}

export function workspace(custom=process.env.TSUBUNOVA_MCP_DIR||process.env.FLUX_MCP_DIR) {
  const output=fileURLToPath(new URL('../output/',import.meta.url));
  const root=custom||join(output,'mcp');
  if(!isAbsolute(root)) throw Error('TSUBUNOVA_MCP_DIR must be an absolute directory.');
  const projects=join(root,'projects');
  const exports=join(root,'exports');
  const memo=createExportMemo();
  function prepare(dir,create=true) {
    return (custom||directory(output,create)) && directory(root,create) && directory(dir,create);
  }
  function read(id) {
    if(builtins.has(id)) return structuredClone(builtins.get(id));
    if(typeof id!=='string'||!revPattern.test(id)) throw Error('Unknown TsubuNova id. Use tsubunova_list to find a preset or revision.');
    if(!prepare(projects,false)) throw Error('TsubuNova revision is missing: '+id);
    const current=join(projects,id+'.tsubunova.json');
    const path=lstatSync(current,{throwIfNoEntry:false})?current:join(projects,id+'.flux.json');
    const stat=lstatSync(path,{throwIfNoEntry:false});
    if(!stat?.isFile()||stat.size>65536) throw Error('TsubuNova revision is missing or invalid: '+id);
    const project=parseProject(readFileSync(path,'utf8'));
    if(revision(project)!==id) throw Error('TsubuNova revision content changed: '+id+'. Import as a new revision.');
    return project;
  }
  async function save(p) {
    validate(p);
    const id=revision(p);
    prepare(projects);
    const path=join(projects,id+'.tsubunova.json');
    await publish(path,Buffer.from(serializeProject(p)));
    return {...summary(id,p),path};
  }
  function list(offset=0,limit=30) {
    const entries=prepare(projects,false)?readdirSync(projects,{withFileTypes:true}):[];
    const byId=new Map();
    for(const entry of entries) {
      const match=entry.name.match(filenamePattern);
      if(!match||!entry.isFile()) continue;
      const stat=lstatSync(join(projects,entry.name),{throwIfNoEntry:false});
      if(stat?.isFile()) byId.set(match[1],{id:match[1],mtime:Math.max(stat.mtimeMs,byId.get(match[1])?.mtime??0)});
    }
    const files=[...byId.values()];
    files.sort((a,b)=>b.mtime-a.mtime||a.id.localeCompare(b.id));
    const saved=files.slice(offset,offset+limit).map(({id,mtime})=>{
      try {return {...summary(id,read(id)),savedAt:new Date(mtime).toISOString()};}
      catch {return {id,invalid:true};}
    });
    return {presets:presetIds.map(id=>summary(id,builtins.get(id))),saved,totalSaved:files.length,
      nextOffset:offset+limit<files.length?offset+limit:null};
  }
  const manifestToken=data=>'export-'+hash(data).slice(0,20);
  const manifestPath=key=>join(exports,key+'.manifest.json');
  function readManifest(key) {
    if(typeof key!=='string'||!/^export-[0-9a-f]{20}$/.test(key)||!prepare(exports,false))
      throw Error('Use the manifestId of a previous local export.');
    const path=manifestPath(key),stat=lstatSync(path,{throwIfNoEntry:false});
    if(!stat?.isFile()||stat.size>maxManifest) throw Error('Missing export manifest.');
    const data=readFileSync(path);
    if(manifestToken(data)!==key) throw Error('Export manifest has changed.');
    return JSON.parse(data);
  }
  // Call sites supply constant format names. User labels and credits never
  // enter a path, even when the user selects a name containing separators.
  async function publishExport(bytes,suffix,prefix='') {
    const sha256=hash(bytes);
    prepare(exports);
    const path=join(exports,'TsubuNova-'+prefix+sha256.slice(0,20)+suffix);
    await publish(path,bytes);
    return {path,sha256,bytes:bytes.length};
  }
  const replayToken=data=>'shot-'+hash(data).slice(0,20);
  async function saveReplay(project,record) {
    const data=Buffer.from(JSON.stringify(record)+'\n');
    readShot(project,data.toString('utf8'));
    return {...await publishExport(data,'.tsubunova.replay.json','Replay-'),replayId:replayToken(data)};
  }
  function readReplay(project,key) {
    if(typeof key!=='string'||!/^shot-[0-9a-f]{20}$/.test(key)||!prepare(exports,false))
      throw Error('Use the replayId of a local shot.');
    const path=join(exports,'TsubuNova-Replay-'+key.slice(5)+'.tsubunova.replay.json');
    const stat=lstatSync(path,{throwIfNoEntry:false});
    if(!stat?.isFile()||stat.size>maxReplayBytes) throw Error('Missing or invalid replay.');
    const data=readFileSync(path);
    if(replayToken(data)!==key) throw Error('Replay has changed.');
    return readShot(project,data.toString('utf8'));
  }
  const saveTake=data=>publishExport(data,'.wav','LocalSFX-');
  const saveBundle=data=>publishExport(data,'.tsubunova','SoundKit-');
  function readTake(id) {
    if(typeof id!=='string'||!/^[a-f0-9]{64}$/.test(id)||!prepare(exports,false))
      throw Error('Expected a local sound generated by this server.');
    const path=join(exports,'TsubuNova-LocalSFX-'+id.slice(0,20)+'.wav');
    const stat=lstatSync(path,{throwIfNoEntry:false});
    if(!stat?.isFile()||stat.size>44+30*96000*6) throw Error('Missing local sound.');
    const bytes=readFileSync(path);
    if(hash(bytes)!==id) throw Error('Local sound has changed.');
    return bytes;
  }
  const saveMovie=data=>publishExport(data,'.mp4','Movie-');
  function inspectExport(ids,engine,{pipeline,previousManifestId,changesOnly,allLevels,gameAudio}={}) {
    if(pipeline!==undefined&&engine!=='unity') throw Error('A pipeline applies only to Unity.');
    if(engine==='pixi3d'&&(previousManifestId!==undefined||changesOnly||allLevels||gameAudio!==undefined))
      throw Error('Pixi3D export does not use patch updates, multi-level libraries or game audio.');
    const previous=previousManifestId===undefined?undefined:readManifest(previousManifestId);
    return planExport(ids.map(read),engine,engine==='unity'?{pipeline:pipeline??'builtin'}:undefined,
      {previous,changesOnly,allLevels},{memo,gameAudio});
  }
  function clearExportCache() {
    const {entries,bytes}=memo.stats();memo.clear();
    return {cleared:entries,bytesFreed:bytes};
  }
  async function exportFor(ids,engine,options,{previousManifestId,changesOnly,allLevels,gameAudio}={}) {
    const clips=ids.map(read);
    const previous=previousManifestId===undefined?undefined:readManifest(previousManifestId);
    const {hits}=memo.stats();
    const {files,manifest,order,summary,levels}=exportPackage(clips,engine,options,{previous,changesOnly,allLevels},{memo,gameAudio});
    const data=files.get(manifestName),manifestId=manifestToken(data);
    const reused=memo.stats().hits-hits;
    const output=await publishExport(zip(files,{compress:engine==='pixi3d'}),'.zip',
      engine==='unity'?'Unity-':engine==='godot'?'Godot-':engine==='pixi3d'?'Pixi3D-':'');
    await publish(manifestPath(manifestId),data);
    return {...output,manifestId,...summary,reused,
      effects:order.map((j,i)=>levels?
        {...manifest.effects[i],sourceId:ids[0],name:clips[0].name,level:levels[i]}:
        {...manifest.effects[i],id:ids[j],name:clips[j].name})};
  }
  async function exportSound(id,{layout='stereo',style,take,yaw=0,generated=false}={}) {
    const project=read(id);
    if(!Number.isFinite(yaw)||Math.abs(yaw)>360) throw Error('Invalid yaw.');
    if(!generated&&project.layers.some(l=>l.enabled&&l.sfx?.voice==='sample'))
      throw Error('Use generated=true for MCP sound kits. Relink other WAVs in the editor and mix there.');
    if(style!==undefined||take!==undefined) {
      project.audio={...project.audio};
      if(style!==undefined) project.audio.style=style;
      if(take!==undefined) project.audio.take=take;
      validate(project);
    }
    const samples=generated?generatedMix({readTake},project):undefined;
    const mix=mixSound(project,soundBank(),{layout,yaw:yaw*Math.PI/180,samples});
    const bytes=Buffer.from(waveFile(mix));
    return {id,...await publishExport(bytes,'.wav'),layout,sampleRate:mix.rate,channels:mix.channels.length,
      duration:project.duration,bits:24,events:mix.events,lufs:Number.isFinite(mix.level)?+mix.level.toFixed(2):null};
  }
  async function exportCard(id,{time,yaw=26.36,pitch=15.47,zoom=1,ortho=false}={}) {
    const project=read(id);
    const at=time??Math.min(.65,project.duration/2);
    const bytes=await renderCard(project,{time:at,yaw:yaw*Math.PI/180,pitch:pitch*Math.PI/180,zoom,ortho});
    return {id,...await publishExport(bytes,'.tsubunova.png'),time:at,width:1280,height:720};
  }
  async function exportFlipbook(id,options) {
    const {bytes,manifest}=await flipbook(read(id),options);
    const {cells,...atlas}=manifest;
    return {id,...await publishExport(bytes,'.zip','Flipbook-'),atlas};
  }
  async function exportPack(ids,info) {
    if(!Array.isArray(ids)||!ids.length||ids.length>shelfLimit||new Set(ids).size!==ids.length)
      throw Error('Choose 1 to 24 distinct project IDs.');
    const entries=ids.map(id=>({project:read(id)}));
    // Browser recordings have no filesystem fallback in MCP.
    const pack=await makePartPack(entries,info);
    const bytes=Buffer.from(await pack.arrayBuffer());
    return {...await publishExport(bytes,'.tsubunova-pack.zip'),ids,unlinkedRecordings:packRecordings(entries).length};
  }
  return {list,read,save,saveReplay,readReplay,saveTake,saveBundle,readTake,saveMovie,
    inspectExport,clearExportCache,exportPack,exportCard,exportSound,exportFlipbook,
    exportUE:(ids,update)=>exportFor(ids,'unreal',undefined,update),
    exportUnity:async (ids,pipeline='builtin',update)=>({...await exportFor(ids,'unity',{pipeline},update),pipeline}),
    exportGodot:(ids,update)=>exportFor(ids,'godot',undefined,update),
    exportPixi3d:(ids,update)=>exportFor(ids,'pixi3d',undefined,update)};
}
