import {statSync} from 'node:fs';
import {createSoundService,checkLocalWave} from './sfx.mjs';
import {interpreter} from './stable-runner.mjs';
import {defaultStableModel,stableModels,takeWaves,validBatch} from '../web/takes.mjs';
import {recordingInfo} from '../web/recording.mjs';
import {recordingIds} from '../web/portable-zip.mjs';
import {contacts} from '../web/skill.mjs';
import {planSounds,eventText,soundExamples} from '../web/sound-events.mjs';
import {soundBundle} from './mcp-sound-files.mjs';

const disabled='Local SFX generation is off. Configure TSUBUNOVA_MCP_STABLE_AUDIO=1 and TSUBUNOVA_SFX_PYTHON in the MCP launcher, then restart.';
const invalid='Invalid Stable Audio request.';
const nextSeed=(seed,i)=>(seed+i)%2147483648;
export function enabledAudio(env=process.env) {
  if(env.TSUBUNOVA_MCP_STABLE_AUDIO!=='1') return false;
  const exe=interpreter(env);
  try {return !!exe&&statSync(exe).isFile();} catch {return false;}
}

// Always use a one-shot, offline Stable Audio process. Only pass generated
// prompts, durations and seeds to the model, never project or layer names.
export function localAudio(store,env=process.env,service=createSoundService({env})) {
  let busy=false;
  function requireLocal(model,seed,signal) {
    signal.throwIfAborted();
    if(!enabledAudio(env)) throw Error(disabled);
    if(busy) throw Error('Another local sound job is running.');
    if(!Object.hasOwn(stableModels,model)||!Number.isInteger(seed)||seed<0||seed>2147483647) throw Error(invalid);
  }
  async function run(model,events,project,branch,signal) {
    busy=true;
    try {
      const request={provider:'stable',model,events:events.map(({prompt,seconds,seed})=>({prompt,seconds,seed}))};
      const {body}=await service('events',request,signal);
      signal.throwIfAborted();
      const waves=takeWaves(body,events.length);
      if(!waves) throw Error('Invalid local WAV batch.');
      const details=waves.map((wave,i)=>{
        const {seconds,seed,signal:stage,index,delay}=events[i];
        const {rate,channels,bits}=recordingInfo(checkLocalWave(wave,seconds));
        return {seconds,seed,sampleRate:rate,channels,bits,...(stage?{signal:stage,index,delay}:{})};
      });
      const kit=project?await soundBundle(project,branch,events,waves):null;
      signal.throwIfAborted();
      const takes=[];
      for(const [i,wave] of waves.entries()) takes.push({...await store.saveTake(wave),...details[i]});
      if(!kit) return {model,takes};
      const bundle=await store.saveBundle(kit.bytes);
      const revision=await store.save(kit.project);
      return {...revision,model,branch,takes,bundle};
    } finally {busy=false;}
  }
  function generate({prompt,model=defaultStableModel,seed=1,seconds=2,count=1},signal) {
    requireLocal(model,seed,signal);
    if(!validBatch(count,seconds)) throw Error('Choose one to four takes totalling at most 30 seconds.');
    const items=Array.from({length:count},(_,i)=>({prompt,seconds,seed:nextSeed(seed,i)}));
    return run(model,items,null,null,signal);
  }
  async function kit({id,branch='hit',model=defaultStableModel,seed=1,prompts={}},signal) {
    requireLocal(model,seed,signal);
    const project=store.read(id);
    if(recordingIds(project).length) throw Error('Choose a skill without linked WAVs. The original stays unchanged.');
    const events=planSounds(project,branch).map((event,i)=>{
      const {signal,kind}=event;
      const role=signal===branch?'contact':signal;
      const prompt=Object.hasOwn(prompts,role)?prompts[role]:eventText(signal,kind,soundExamples);
      return {...event,prompt,seed:nextSeed(seed,i)};
    });
    if(!events.length) throw Error('Select a playable skill with editable event layers.');
    return {...await run(model,events,project,branch,signal),baseId:id};
  }
  return {generate,kit};
}

export function registerAudio({store,tool,number,object,id}) {
  const audio=localAudio(store);
  const prompt={type:'string',minLength:1,maxLength:450};
  const model={type:'string',enum:Object.keys(stableModels),description:'Cached Stable Audio 3 model. Default Small SFX.'};
  const seed={type:'integer',minimum:0,maximum:2147483647,description:'First seed, default 1. Advances once per take.'};
  tool('generate_sfx','Generate local sound effects',
    'Check capabilities.local.stableAudio first. Generate 1–4 local WAV takes from a sound effect description '+
    'using offline Stable Audio 3, up to 30 seconds total. Defaults to one two-second take. '+
    'The model must already be installed. No uploads, paths or API keys.',
    object({prompt,model,seconds:number(.5,30),count:{type:'integer',minimum:1,maximum:4},seed},['prompt']),
    false,(args,ctx)=>audio.generate(args,ctx.mcpReq.signal),{idempotent:false});
  tool('sound_kit','Generate and link local skill sounds',
    'Check capabilities.local.stableAudio first. For a playable skill with no linked WAVs, generate up to four '+
    'local WAVs for available charge, release, contact and tail layers. Override individual automatic prompts as needed. '+
    'Returns a new revision, files and a portable .tsubunova bundle to open in the editor.',
    object({id,model,seed,branch:{type:'string',enum:contacts},
      prompts:object({charge:prompt,release:prompt,contact:prompt,tail:prompt})},['id']),
    false,(args,ctx)=>audio.kit(args,ctx.mcpReq.signal),{idempotent:false});
}
