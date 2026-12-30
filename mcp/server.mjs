import {registerAudio,enabledAudio} from '../lib/mcp-audio.mjs';
import {registerMovie} from '../lib/mcp-movie.mjs';
import {movieEncoder} from '../lib/movie-encoder.mjs';
import {registerShots} from '../lib/mcp-shots.mjs';
import {version as appVersion} from '../lib/version.mjs';
import {studyIds,studyInfo} from '../web/impact-catalog.mjs';
import {skillIds,skillSample} from '../web/skill-samples.mjs';
import {signalSkill,signals} from '../web/skill.mjs';
import {tr} from '../web/i18n.mjs';
import {castStatus} from '../web/cast.mjs';
import {capabilities} from '../web/capabilities.mjs';
import {McpServer,fromJsonSchema,serveStdio} from './sdk.mjs';
import {schema,validate,instructions,lookDefaults,centeredBeam} from '../web/project.mjs';
import {contactNames,addContact} from '../web/contact.mjs';
import {editProject} from '../web/edit-commands.mjs';
import {shiftLayers} from '../web/editing.mjs';
import {buildShot,elements,shotLimits,shotDefaults} from '../web/action.mjs';
import {editLink,flowLayout} from '../web/effect-graph.mjs';
import {continuous,timeline} from '../web/timing.mjs';
import {parts,listParts,composeParts,localPart} from '../web/parts.mjs';
import {extractPart,branchIndices,extractSelection} from '../web/part-reuse.mjs';
import {materialNames,materialStudy,withMaterial} from '../web/materials.mjs';
import {makeLayer} from '../web/presets.mjs';
import {workspace,presetIds,summary} from '../lib/workspace.mjs';
import {detailLevels,levels} from '../web/detail.mjs';
import {compareLevels} from '../lib/detail-comparison.mjs';
import {variations,dimensions} from '../web/variations.mjs';
import {variationSheet,sheet,sequence,multiviewSheet,checkAngles,inspect,inspectSweep,compare,tune,adjustments} from '../lib/quality.mjs';
import {preview} from './preview.mjs';
import {layouts,styles} from '../web/score.mjs';

const object=(properties,required=[])=>({type:'object',properties,required,additionalProperties:false});
const list=(items,maxItems=24)=>({type:'array',items,minItems:1,maxItems});
const number=(minimum,maximum,description)=>({type:'number',minimum,maximum,description});
const id={type:'string',description:'Preset id or immutable fx-… revision from tsubunova_list. Never a path.',
  pattern:'^(?:fx-[0-9a-f]{20}|'+presetIds.join('|')+')$'};
const gameAudio={...object({
  mode:{type:'string',enum:['spatial','stereo']},
  nearMeters:number(.1,1000,'Spatial only. Full volume through this distance, default 1 m.'),
  farMeters:number(.1,1000,'Spatial only. Fade to silence here, default 30 m. Must exceed nearMeters.')
},['mode']),description:'Optional 48 kHz 16-bit WAV and event sheet with playback instructions and optional skill pool controls. Spatial uses mono. Omit for visual assets only. Bundled sounds only.'};
const exportInput={gameAudio,ids:{...list(id,64),uniqueItems:true},
  allLevels:{type:'boolean',description:'Expand one revision into five independent game IDs, from -cinematic to -low. Repeat on updates. Returns sourceId and level per clip.'},
  previousManifestId:{type:'string',pattern:'^export-[0-9a-f]{20}$',description:'Previous local manifestId. Preserve indices, require all previous effect IDs and append new effects.'},
  changesOnly:{type:'boolean',description:'Output a patch ZIP for that previous manifest only. Merge into the matching export, then inspect retired files.'}};
const index={type:'integer',minimum:0,maximum:23,description:'Zero-based layer index in the original project.'};
const {version,layers,...globals}=schema.properties;
const layerFields=layers.items.properties;
const newLayer=object(layerFields,['name','motion']);
const design=instructions.slice(instructions.indexOf('Design for a camera'),instructions.indexOf('Follow the user'))+
  instructions.slice(instructions.indexOf('Centimeters'),instructions.indexOf('Include every key.'));
const guide=
  'Design VFX directly with TsubuNova tools. No API key or external generation call is needed.\n'+
  'Use tsubunova_material for editable '+materialNames.join(', ')+' on a new shell or rock, or on an '+
  'existing shader or rock layer.\n'+
  'For local parts, browse tsubunova_list_parts and use tsubunova_compose with a list of part ids and '+
  'transforms. For a layered preset, start with solar-vortex or spirit-bloom. '+
  'Layer delay sets the start time in seconds. Use tsubunova_list to discover presets and shared browser '+
  'revisions. Use tsubunova_extract_part with root for a whole branch or indices for a custom selection. '+
  'Reuse its id as a sourceId for compose or an impactId for cast.\n'+
  'Use tsubunova_get to inspect layer indices. With the creator\'s name and terms, use tsubunova_export_pack '+
  'to share up to 24 revisions. Never guess a license.\n'+
  'Use tsubunova_skill to start with a playable sample. Inspect the saved events with tsubunova_get. '+
  'With tsubunova_impact use a sample and material to replace a contact or a skill id to append layers. '+
  'Use tsubunova_replay with a skill revision id to see the chosen branch, save its input and obtain a replayId for comparisons. '+
  'For linked charging, projectile flight and contact events call tsubunova_cast. '+
  'Pass impactId to reuse an unlocked effect on a hit. Preview times are in seconds, distances in '+
  'centimeters. The target is a preview guide only.\n'+
  'For WAVs inside a game ZIP request gameAudio with mode spatial (mono) or stereo on plan_export and the '+
  'target export. Only bundled sounds are available for MCP game exports. TsubuNova.audio.json maps effect IDs to '+
  'cues and Cast sample offsets. Playback must be connected in the game.\n'+
  'When capabilities.local.movie is true, call tsubunova_export_movie with id and optionally replayId for MP4. '+
  'If capabilities.local.stableAudio is true, use tsubunova_generate_sfx for WAVs or tsubunova_sound_kit for a playable copy. '+
  'Use the resulting id with sound and generated enabled to render its linked effects. '+
  'Use tsubunova_export_sound with one id for a separate 48 kHz WAV. '+
  'Use settings.audio and layer sfx in tsubunova_edit for a persistent mix. '+
  'Never send audio files or local paths.\n'+
  'Compare draw costs and visible changes with tsubunova_detail_levels and save one named level with '+
  'tsubunova_apply_detail. High to Low reduces particle density. Cinematic preserves the authored effect.\n'+
  'For nine local alternatives call tsubunova_variations. Save one with tsubunova_apply_variation using the '+
  'same options and its zero-based slot.\n'+
  'Use tsubunova_get to inspect the effect graph and tsubunova_edit with link alone to change its edges. '+
  'A fractional cue follows changes to the parent lifetime.\n'+
  'Use tsubunova_create with custom layers or tsubunova_edit on any existing id. '+
  'Both return an immutable local revision with a preliminary local viewCheck. Review warnings before export.\n'+
  'Inspect new effects using tsubunova_analyze_quality. Its 3-column, 4-row image shows six times, then '+
  'front, right, back, left, top and bottom at a detected problem time or the strongest sampled moment. '+
  'The viewCheck.planes array lists active planar shader and wave indices at a warning. '+
  'Unless flatness is intentional, try tsubunova_edit with surface shell or petals on those layers and '+
  'compare at the same time. Keep the main form visible from every angle unless a flat asset is requested. '+
  'For six principal angles at each of six times, call tsubunova_analyze_quality with detailed true. '+
  'Rows follow time, columns follow front, right, back, left, top and bottom. '+
  'Directional true omits only angle warnings. For more context use tsubunova_preview_multiview or '+
  'tsubunova_render_sequence. Evaluate silhouette, timing and depth yourself; warnings are heuristics. '+
  'Improve via tsubunova_edit, compare with tsubunova_compare and keep the best revision. '+
  'Use tsubunova_preview to check the effect and tsubunova_export_ue for Unreal C++, tsubunova_export_unity '+
  'for Unity C#, tsubunova_export_godot for a Godot 4.8 .NET scene or tsubunova_export_pixi3d for PixiJS 3D. '+
  'For a fixed-angle transparent PNG atlas use tsubunova_export_flipbook.\n'+design;
function complete(l,{duration=6,focus=75,span}) {
  if(l.motion==='shader'||l.motion==='beam') {
    const life=Math.max(.1,Math.min(20,duration-(l.delay??0)));
    if(l.motion==='beam') return makeLayer(l.name,l.motion,l.color??'#2985ff',l.endColor??l.color??'#77faff',
      {...centeredBeam({span,focus}),life,...l});
    return makeLayer(l.name,l.motion,l.color??'#ffb74f',l.endColor??l.color??'#ffb74f',{life,offset:focus,...l});
  }
  return makeLayer(l.name,l.motion,l.color??'#ffb74f',l.endColor??'#ff5522',l.motion==='rock'?{count:1,size:35,radius:0,height:0,offset:75,...l}:
    l.motion==='debris'?{count:27,size:8,turns:2,radius:214,height:148,gravity:-620,offset:25,...l}:
    l.motion==='volume'?{count:1000,size:26,radius:0,height:0,offset:75,...l}:l);
}
async function saveWithCheck(store,project) {
  const status=castStatus(project);
  const revision={...await store.save(project),...(status?{castStatus:status}:{})};
  // A render budget failure must not hide the ID of a successfully saved clip.
  try {return {...revision,viewCheck:await checkAngles(project)};}
  catch(error) {return {...revision,viewCheck:{error:error.message}};}
}
function create(store,input) {
  const {preset,layers,...settings}=input;
  if(Boolean(preset)===Boolean(layers)) throw Error('Supply either preset or layers.');
  const base=preset?store.read(preset):{version:1,seed:6401,duration:6,span:300,focus:75,loop:true,layers:layers.map(l=>complete(l,settings))};
  const p={...base,...settings};
  if(!p.look&&p.layers.some(l=>l.motion==='volume'||l.motion==='beam')) p.look={...lookDefaults};
  return saveWithCheck(store,p);
}
async function edit(store,{id,settings={},changes=[],remove=[],addLayers=[],shift,link,contact}) {
  const p=store.read(id);
  const patch=Object.keys(settings).length||changes.length||remove.length||addLayers.length;
  if(contact) {
    if(patch||shift||link) throw Error('Supply contact on its own.');
    return {...await saveWithCheck(store,addContact(p,contact)),baseId:id};
  }
  if(link) {
    if(patch||shift) throw Error('Supply link on its own.');
    const {child,parent,event,cueAt,delay}=link;
    if(parent===-1&&(event!==undefined||cueAt!==undefined||delay!==undefined))
      throw Error('Unlink with just child and parent -1.');
    if(cueAt!==undefined&&event!=='cue') throw Error('Use cueAt with event cue.');
    const next=editLink(p,child,{parent,event,delay,cueAt});
    return {...await saveWithCheck(store,next),baseId:id,graph:flowLayout(next)};
  }
  if(shift) {
    if(patch) throw Error('Supply shift on its own.');
    return {...await saveWithCheck(store,shiftLayers(p,shift.indices,shift.seconds)),baseId:id};
  }
  if(!patch)
    throw Error('Supply settings, changes, remove or addLayers.');
  const next=editProject(p,{settings,changes,remove,addLayers},complete);
  return {...await saveWithCheck(store,next),baseId:id};
}
function compose(store,{name,baseId,replaceIndex,grouped,parts:items}) {
  if(replaceIndex!==undefined&&!baseId) throw Error('replaceIndex requires baseId.');
  const base=baseId?store.read(baseId):undefined;
  const custom=new Map();
  const inputs=items.map(({sourceId,sourceIndex,...input},i)=>{
    if(sourceId===undefined) {
      if(sourceIndex!==undefined||!input.id) throw Error('Choose a part id or sourceId.');
      return input;
    }
    if(input.id) throw Error('Use either id or sourceId.');
    const source=store.read(sourceId);
    const project=sourceIndex===undefined?source:extractPart(source,sourceIndex);
    const key='revision-'+i;
    custom.set(key,localPart(key,project));
    return {...input,id:key};
  });
  return saveWithCheck(store,composeParts(inputs,{name,base,replaceIndex,custom,grouped:grouped??(replaceIndex!==undefined||custom.size>0)}));
}
function result(data,image) {
  const content=[{type:'text',text:JSON.stringify(data)}];
  if(image) content.push({type:'image',mimeType:'image/png',data:image.toString('base64')});
  return {content,structuredContent:data};
}
function buildServer() {
  const store=workspace();
  const server=new McpServer({name:'tsubunova',title:'TsubuNova',version:appVersion},{instructions:guide});
  function tool(name,title,description,inputSchema,readOnly,handler,{idempotent=true}={}) {
    server.registerTool('tsubunova_'+name,{
      title,description,inputSchema:fromJsonSchema(inputSchema),
      annotations:{readOnlyHint:readOnly,destructiveHint:false,idempotentHint:idempotent,openWorldHint:false}
    },async (args,context)=>{
      try {
        const data=await handler(args,context);
        return data.image?result(data.meta,data.image):result(data);
      } catch(error) {
        return {isError:true,content:[{type:'text',text:error.message}]};
      }
    });
  }
  tool('capabilities','Check editor compatibility',
    'Return the active server version, project format, feature code and catalog counts. '+
    'Compare code with the editor MCP panel. No project or API key is needed.',
    object({}),true,()=>({version:appVersion,...capabilities(),local:{movie:!!movieEncoder(),stableAudio:enabledAudio()}}));
  tool('list','List projects and presets',
    'List built-in effects and newest saved revisions shared with TsubuNova. Use sample keys under skills with '+
    'tsubunova_skill and showcases with tsubunova_showcase. Use project ids with other tools.',
    object({offset:{type:'integer',minimum:0,maximum:1000000},limit:{type:'integer',minimum:1,maximum:100}}),
    true,({offset,limit})=>({...store.list(offset,limit),
      skills:skillIds.map(sample=>({sample,name:tr('skill.name.'+sample),description:tr('skill.detail.'+sample)})),
      showcases:studyIds.map(sample=>{
        const {branch,options:{material,path,residue}}=studyInfo(sample);
        return {sample,name:tr('skill.name.'+sample),description:tr('skill.detail.'+sample),branch,material,path,residue};
      })}));
  tool('skill','Create a playable skill',
    'Save one complete offline skill with six editable events and return its project id. '+
    'Use tsubunova_list to browse the samples. All events resolve to named marker ranges. '+
    'To customize them, read the project and pass the complete skill object under settings.skill to tsubunova_edit.',
    object({sample:{type:'string',enum:skillIds}},['sample']),
    false,async({sample})=>{
      const project=skillSample(sample);
      return {...await saveWithCheck(store,project),skill:project.skill};
    });
  registerAudio({tool,object,number,id,store});
  registerMovie({tool,object,number,id,store});
  registerShots({tool,object,number,id,store,saveWithCheck});
  tool('list_parts','List local VFX parts',
    'Browse the offline parts library. Exact part IDs and localized titles come first. Filter by group or query to narrow the results. '+
    'Each entry includes the identifier, motions, layer and particle cost and scale limit for compose. '+
    'The recipes group includes reusable arrangements. Pass the arrangement id or its recipe array to compose.',
    object({
      group:{type:'string',enum:[...new Set(parts.map(p=>p.group))]},
      query:{type:'string',maxLength:120,description:'Match all words across names, ids, groups, motions and recipe ingredients in any editor language.'}
    }),true,({group,query})=>({parts:listParts({group,query})}));
  const component=object({
    id:{type:'string',enum:parts.map(p=>p.id),description:'Part id from tsubunova_list_parts.'},
    sourceId:{...id,description:'Instead of id, copy this revision or preset as a part.'},
    sourceIndex:{...index,description:'With sourceId, copy only this layer or its complete group.'},
    hue:number(-180,180,'Rotate the two layer colors by degrees.'),
    speed:number(.5,2,'Scale playback speed, including relative trigger delays.'),
    scale:number(.5,1.5,'Uniform multiplier, up to maxScale for this part. Default 1.'),
    start:number(0,12,'Start time in seconds. Default 0.'),
    lift:{type:'integer',minimum:-150,maximum:150,description:'Vertical shift in cm relative to project focus.'},
    intensity:number(.25,2,'Brightness multiplier. Default 1.')
  });
  tool('material','Build or apply a procedural material',
    'Create a rotating shader shell or opaque rock with an editable material. '+
    'To restyle an existing unlocked shader or rock, supply id and index together. '+
    'Textured layers are unsupported. Returns a new local revision and an angle check.',
    object({
      material:{type:'string',enum:materialNames},
      mode:{type:'string',enum:['shader','rock'],description:'Only for standalone projects. Defaults to shader.'},
      id,index,keepColors:{type:'boolean',description:'Preserve the two colors on an existing layer.'},
      detail:number(.5,3,'Spatial detail multiplier, default 1.'),
      cycles:{type:'integer',minimum:0,maximum:4,description:'Animation cycles over the layer lifetime.'},
      power:number(.1,3,'Highlight multiplier, default 1.')
    },['material']),false,({material,mode,id,index,...options})=>{
      if(id===undefined) {
        if(index!==undefined||options.keepColors) throw Error('Choose a source id and layer index.');
        return saveWithCheck(store,materialStudy(material,mode,options));
      }
      const project=store.read(id);
      if(mode!==undefined||!project.layers[index]) throw Error('Choose an existing layer index without mode.');
      project.layers[index]=withMaterial(project.layers[index],material,options);
      return saveWithCheck(store,validate(project));
    });
  tool('extract_part','Save a reusable branch or selection',
    'Supply root for a layer and all descendants, or indices for a custom selection. '+
    'Keeps internal links, relative starts and layer sounds. The first visual or sound starts at zero. '+
    'External parents become local timing and motion. WAV references only. '+
    'Returns a new local project id, original indices and original start in seconds.',
    object({id,root:index,indices:{...list(index),uniqueItems:true},name:globals.name},['id']),
    false,async({id,root,indices,name})=>{
      if((root===undefined)===(indices===undefined)) throw Error('Supply exactly one of root or indices.');
      const p=store.read(id);
      const selection=indices??branchIndices(p,root);
      const part=extractSelection(p,selection,name??p.layers[root]?.name);
      return {...await saveWithCheck(store,part.project),baseId:id,indices:part.indices,start:part.start,graph:flowLayout(part.project)};
    });
  tool('compose','Combine local VFX parts',
    'Combine part ids or copy layers from sourceId. Set grouped to name each instance, then use baseId and '+
    'replaceIndex to swap an unlocked group with no external links. The original stays unchanged. '+
    'Up to 24 layers, 8192 particles, 6 spatial layers and 8 shaders. Returns an immutable revision and a '+
    'six-angle check.',
    object({name:globals.name,baseId:id,replaceIndex:index,grouped:{type:'boolean'},parts:list(component)},['parts']),
    false,args=>compose(store,args));
  const castFields=Object.fromEntries(Object.entries(shotLimits).map(([key,[minimum,maximum,step]])=>
    [key,{type:step>=1?'integer':'number',minimum,maximum,default:shotDefaults[key]}]));
  tool('cast','Build a projectile effect',
    'Create a linked charge, flight and impact. Distance, lateral offset, arc and target radius are cm. Speed is horizontal cm/s and charge is seconds. '+
    'Set drift to the target speed across Y in cm/s after launch. With lead=true, steer toward its predicted location at the target plane. '+
    'A miss omits the impact. Optionally supply impactId for an unlocked effect on contact. '+
    'Returns the revision, shot.launch and shot.end in seconds, hit flag and target relative to contact. '+
    'No game scene objects are added.',
    object({element:{type:'string',enum:Object.keys(elements)},impactId:id,lead:{type:'boolean',default:false},...castFields}),
    false,async({impactId,...options})=>{
      const {project,shot}=buildShot(options,impactId?store.read(impactId):undefined);
      return {...await saveWithCheck(store,project),shot};
    });
  tool('get','Get project',
    'Get project JSON and its effect graph. Each node gives a resolved start in seconds and the first lifetime '+
    'end. Edges give zero-based layer indices, an event, any cueAt fraction and delay in seconds. '+
    'Optionally supply a skill sequence starting with charge, e.g. ["charge","release","guard"], '+
    'and held seconds. The event trace includes marker times and intensity, radius and volume multipliers.',
    object({id,sequence:list({type:'string',enum:signals},12),held:number(0,60,'Seconds held before release or cancel.')},['id']),
    true,({id,sequence,held})=>{
      const project=store.read(id);
      const data={id,project,graph:flowLayout(project)};
      if(held!==undefined&&!sequence) throw Error('Supply a sequence to use held.');
      if(sequence) {
        if(!project.skill) throw Error('This project has no skill bindings.');
        let state;
        data.trace=sequence.map(signal=>{
          const next=signalSkill(project,state,signal,held??project.skill.seconds);
          if(!next) throw Error('Invalid skill transition to '+signal+'.');
          state=next;
          return next;
        });
      }
      return data;
    });
  tool('create','Create effect',
    'Save a new version by supplying a name and either preset or layers. Accepts a full TsubuNova JSON project too. '+
    'For procedural effects set motion to shader, rock or volume and provide a scalar shader body per layer. '+
    'See the shader guide in server instructions. Shader and wave default to a 3D shell, count 1. '+
    'Use beam for a laser (spark), helix (star), plasma (mist) or pulse train (shard). Count 1. '+
    'Use radius for full length along X, height for rise or travel for fixed XYZ endpoints. Trail sets reach time. '+
    'Shader and beam default to the project focus height and remaining duration (max 20 s). '+
    'Use petals to fold from the center, plane only for intentionally flat marks. '+
    'Other new layers only require name and motion. Defaults: spark, warm orange, count 100, size 3 cm, glow '+
    '1, life 3 s, radius 80 cm, height 150 cm, spread 0.5, turns/trail/gravity/offset/delay 0. '+
    'Max 8192 particles total. '+
    'Returns id and a six-axis viewCheck for preview, editing and UE, Unity or Godot export. Z up. For trail effects use 0.05–0.35 seconds.',
    object({...globals,version,preset:{type:'string',enum:presetIds},layers:list(newLayer)},['name']),
    false,args=>create(store,args));
  tool('edit','Edit effect',
    'Create a new revision from a preset or saved id. Patch global settings and/or change, remove or append layers. '+
    'Particle physics accepts windX/Y/Z, drag, pull (+ attracts, - repels), spin, gust, center x/y/z, range, '+
    'ground, floorZ, sphere radius, bounce and friction. Replace the whole physics object or set it to null to '+
    'clear. '+
    'Send a complete settings.skill object to assign events or set it to null to remove bindings and keep existing cues. '+
    'Set settings.lod to {start,end} in meters to fade dense particles with camera distance or null to disable '+
    'it. Set group to a shared name or locked to true. Unlock with locked false alone on that layer before '+
    'editing. Use contact alone to stamp an editable XY surface mark or a heat shell at the selected emitter position. '+
    'Use shift alone to move selected indices together in seconds, clamped to local delays of 0 to '+
    '30. Descendants inherit each move once. '+
    'Use link on its own to connect child to parent at start, end, cue (cueAt is a fraction from 0 to 1) or '+
    'follow (spatial paths only). Pass parent -1 to unlink while keeping the resolved start. '+
    'All indices are zero-based in the source. Do not repeat an index. The original is preserved. The result includes a local viewCheck across six camera angles.',
    object({id,settings:{...object({...globals,skill:{anyOf:[globals.skill,{type:'null'}]}}),minProperties:1},changes:list({...object({index,...layerFields},['index']),minProperties:2}),
      remove:{...list(index),uniqueItems:true},addLayers:list(newLayer),
      contact:object({index,time:number(0,30,'Playhead in seconds. Leave at least 0.1 seconds before the end.'),
        style:{type:'string',enum:contactNames}},['index','time','style']),
      link:object({child:index,parent:{type:'integer',minimum:-1,maximum:23},event:layerFields.event,
        cueAt:number(0,1,'Fraction of the parent lifetime.'),delay:number(0,30,'Seconds after the parent event.')},['child','parent']),
      shift:object({indices:{...list(index),uniqueItems:true},seconds:number(-30,30,'Relative time shift in seconds.')},['indices','seconds'])},['id']),
    false,args=>edit(store,args));
  tool('validate','Validate project','Check a complete unsaved TsubuNova project without writing files. Returns cost and timing warnings.',
    object({project:schema},['project']),true,({project})=>{
      validate(project);
      const {id,...counts}=summary(null,project);
      const warnings=[];
      if(!counts.visibleParticles) warnings.push('All layers hidden. Export requires one enabled layer.');
      timeline(project.layers).forEach((l,i)=>{
        if(l.enabled&&(l.delay??0)>=project.duration) warnings.push('Layer '+i+': starts outside the clip.');
        const cycles=project.duration/l.life;
        if(l.enabled&&project.loop&&continuous(l)&&
           Math.abs(cycles-Math.round(cycles))>1e-5)
          warnings.push('Layer '+i+': life does not divide duration. Loop may jump.');
      });
      return {valid:true,...counts,warnings};
    });
  tool('preview','Render PNG preview',
    'Render one PNG frame of a preset or saved revision locally using the TsubuNova C++ WebAssembly '+
    'simulation. Returns an inline image. Use size 720 or 1080 for a 16:9 frame, other sizes are square. '+
    'No browser or Unreal needed. Default time is min(0.65s, half duration).',
    object({id,distance:number(0,1000,'Test the authored LOD in meters at the current framing. Default 0.'),
      time:number(0,30,'Seconds, up to duration.'),size:{type:'integer',enum:[256,384,512,768,720,1080]},
      yaw:number(-360,360,'Degrees'),pitch:number(-90,90,'Degrees'),zoom:number(.1,5,'Camera zoom, default 1')},['id']),
    true,async args=>{
      const p=store.read(args.id);
      const {time,size,width,image,retained}=await preview(p,args);
      const lod=args.distance===undefined?{}:{distance:args.distance,retained};
      return {meta:{...summary(args.id,p),time,size,width,...lod},image};
    });
  const width={type:'integer',enum:[192,256,320,384,512]};
  const yaw=number(-360,360,'Degrees'),pitch=number(-90,90,'Degrees'),zoom=number(.1,5,'Zoom multiplier');
  const time=number(0,30,'Seconds within the clip');
  const variationOptions={id,seed:{type:'integer',minimum:0,maximum:999999,description:'Variation seed. Defaults to the project seed.'},
    amount:number(.05,1,'Strength. Default 0.85.'),indices:list(index),
    change:list({type:'string',enum:dimensions},dimensions.length)};
  tool('detail_levels','Compare five quality levels',
    'Render Cinematic (original), Ultra, High, Medium and Low from six matched angles. '+
    'Rows correspond to tiers. The table includes visible particles, reserved quads, peak screen overlap, '+
    'uncompressed volume cache bytes and fraction of visibly changed effect pixels across six moments and six '+
    'views. Empty ratios can be null. No hardware frame rate is inferred. Optional time pins the six axes.',
    object({id,time},['id']),true,({id,time})=>compareLevels(store.read(id),{time}));
  tool('apply_detail','Save a quality level',
    'Save an immutable local revision from tsubunova_detail_levels. Preserves timing, locked layers and sound. '+
    'Identical results reuse the revision. Reports soft targets exceeded by fixed costs.',
    object({id,level:{type:'string',enum:Object.keys(levels)}},['id','level']),false,async({id,level})=>{
      const {project,changed,stats,over}=detailLevels(store.read(id)).find(row=>row.id===level);
      return {...await saveWithCheck(store,project),baseId:id,level,changed,stats,over};
    });
  tool('variations','Preview nine variations',
    'Render a read-only 3 by 3 PNG. Compare different colors, movement, glow and burst timing. '+
    'By default all unlocked layers and all four options vary. Optionally supply zero-based indices and a '+
    'change list. Keep the same options to save a slot via tsubunova_apply_variation.',
    object({...variationOptions,time,yaw,pitch,zoom},['id']),true,args=>{
      const project=store.read(args.id);
      return variationSheet(project,variations(project,args),args);
    });
  tool('apply_variation','Save one variation',
    'Create an immutable local revision from a 0–8 slot in tsubunova_variations using the same id, seed, '+
    'amount, indices and change options. The source stays unchanged. Camera and preview time are display-only.',
    object({...variationOptions,slot:{type:'integer',minimum:0,maximum:8}},['id','slot']),false,async args=>{
      const entry=variations(store.read(args.id),args)[args.slot];
      if(!entry.changed) throw Error(entry.error??'This slot is unchanged.');
      return {...await saveWithCheck(store,entry.project),slot:entry.slot,theme:entry.id};
    });
  tool('render_sequence','Render frame sequence',
    'Render a local contact sheet in row-major order. Specify up to twelve times in seconds. '+
    'Defaults to six frames around the main event.',
    object({id,times:list(time,12),width,yaw,pitch,zoom},['id']),true,args=>{
      const p=store.read(args.id);
      return sheet(p,sequence(p,args),args);
    });
  tool('preview_multiview','Preview camera angles',
    'One instant and up to six camera angles, in degrees. Defaults to front, right, back, left, top and bottom '+
    'in row order at the brightest sampled time.',
    object({id,time,angles:list(object({yaw,pitch},['yaw','pitch']),6),zoom,width},['id']),true,args=>{
      const p=store.read(args.id);
      return multiviewSheet(p,args);
    });
  tool('analyze_quality','Analyze quality',
    'Analyze an effect locally. Returns 6 chronological + 6 principal views, visible area, angular retention '+
    '(weakest/strongest contrast energy), near-white fraction, border coverage, cuts, jumps and loop seam '+
    'estimate. performance includes a peak overlap map, per-layer quad and screen estimates, and raw gas cache '+
    'bytes. Optionally pin the six angles at time in seconds. coverage lists sampled layers by timing and any '+
    'missed indices with suggested times. It does not guarantee pixel visibility. '+
    'Treat flags as review suggestions. With detailed true instead, get a 6 by 6 image, row-wise relative '+
    'contrast, the lowest visible angle and per-frame flags. Omit time. '+
    'Set directional true only for an intentionally flat or directional effect.',
    object({id,time,detailed:{type:'boolean'},directional:{type:'boolean'}},['id']),true,({id,time,detailed,directional})=>{
      if(detailed&&time!=null||directional&&!detailed) throw Error('Use directional with detailed, and time only with the quick check.');
      const p=store.read(id);
      return detailed?inspectSweep(p,{directional}):inspect(p,{time});
    });
  tool('compare','Compare projects','Compare before (top row) and after (bottom). Times in seconds of before, matched at the same normalized times in after.',
    object({before:id,after:id,times:list(time,4),yaw,pitch,zoom,width},['before','after']),
    true,args=>compare(store.read(args.before),store.read(args.after),args));
  tool('optimize','Optimize an effect',
    'Save a separate, locally tuned revision. Address framing, near-white areas and cut tails. '+
    'Optionally select corrections (frame, highlights, tail, loop). Loop only retimes independent, continuous '+
    'emitters by up to 20%. Omit corrections with a profile. Set maxParticles to request a smaller particle '+
    'budget. Supply a profile instead of visual corrections to reduce overdraw, geometry and gas cost while '+
    'keeping locked and hidden layers. Inspect both revisions before export.',
    object({id,corrections:{type:'array',items:{type:'string',enum:adjustments},maxItems:4,uniqueItems:true},
      profile:{type:'string',enum:['mobile','balanced','desktop']},maxParticles:{type:'integer',minimum:1,maximum:8192}},['id']),
    false,async({id,maxParticles,profile,corrections})=>{
      const p=store.read(id),a=await inspect(p);
      const candidate=tune(p,a.meta,maxParticles,profile,corrections);
      const b=await inspect(candidate,{time:profile?a.meta.views.time:undefined});
      return {...await store.save(candidate),baseId:id,before:a.meta.summary,after:b.meta.summary,warnings:b.meta.warnings};
    });
  tool('plan_export','Estimate game export work',
    'Read-only. Check target, IDs and optional previous manifest before exporting. '+
    'Includes an engine setup checklist for this package and flags for skill playback, volume, depth and refraction. '+
    'No inspection of the host. Reports clip order, largest per-clip particle and quad budgets, shader slots, OBJ files, cached meshes '+
    'and smoke bakes, and raw voxel bytes before compression. For PixiJS 3D, shaderSlots is the peak per effect and '+
    'shaderPrograms counts distinct surface programs across the library. Check compatibility.skills for clips with '+
    'skill definitions and compatibility.playableSkills for built-in controls. Compressed size remains unknown. Writes no files.',
    object({...exportInput,engine:{type:'string',enum:['unreal','unity','godot','pixi3d']},
      pipeline:{type:'string',enum:['builtin','urp','hdrp']}},['ids','engine']),
    true,({ids,engine,...options})=>store.inspectExport(ids,engine,options));
  tool('clear_export_cache','Clear reusable export data',
    'Discard only the derived fields, OBJ and shader buffers in this MCP process. All projects, manifests and published files remain intact.',
    object({}),false,()=>store.clearExportCache());
  tool('export_sound','Export a synchronized sound effect',
    'Mix the local sound bank to a separate 24-bit WAV. Stereo by default. Include sound kit WAVs with generated=true. '+
    'Optional overrides do not edit the project. Surround is channel-based PCM. '+
    'No file inputs, audio uploads or remote calls.',
    object({id,layout:{type:'string',enum:layouts},style:{type:'string',enum:styles},generated:{type:'boolean'},
      take:{type:'integer',minimum:0,maximum:7,description:'Zero-based variation.'},yaw},['id']),
    false,({id,...options})=>store.exportSound(id,options));
  tool('export_pack','Export an editable part pack',
    'Create a local .tsubunova-pack.zip from 1–24 unique preset or revision IDs. '+
    'Use creator and license terms supplied by the user. Never send recordings or paths. '+
    'No original WAVs are included. Returns the path, SHA-256 and number of distinct sample references that '+
    'require relinking. Open with Parts → My parts → Import pack.',
    object({ids:{...list(id),uniqueItems:true},title:{type:'string',minLength:1,maxLength:64},
      author:{type:'string',minLength:1,maxLength:64},license:{type:'string',minLength:1,maxLength:128},
      credits:{type:'string',maxLength:512}},['ids','title','author','license']),
    false,({ids,...info})=>store.exportPack(ids,info));
  tool('export_card','Export an editable PNG',
    'Write a local 1280 by 720 PNG that opens as a project in TsubuNova. '+
    'Includes all layers (even hidden ones), names, shader code and one camera mark at full detail. No upload. '+
    'Use preview for a plain image.',
    object({id,time,yaw,pitch,zoom,ortho:{type:'boolean'}},['id']),false,({id,...view})=>store.exportCard(id,view));
  tool('export_flipbook','Export a PNG flipbook',
    'Bake one camera angle into a local ZIP of a transparent PNG spritesheet, timing and UV metadata, and '+
    'project JSON. Default 36 frames of 256 pixels, full clip. Use start and end to isolate a shorter '+
    'interval. Set trim to remove the same transparent border from every tile. '+
    'scale 2 averages four spatial samples. samples 2 or 4 enables shutter blur. '+
    'Higher settings take longer.',
    object({id,trim:{type:'boolean'},frames:{type:'integer',enum:[16,36,64]},tile:{type:'integer',enum:[128,256,512]},
      scale:{type:'integer',enum:[1,2]},samples:{type:'integer',enum:[1,2,4]},shutter:number(0,1,'Fraction of a frame, default 0.5.'),
      start:time,end:time,yaw,pitch,zoom,ortho:{type:'boolean'}},['id']),false,({id,...options})=>store.exportFlipbook(id,options));
  tool('export_ue','Export Unreal Engine plugin',
    'Export one or more effects as one local Unreal Engine 5.8 C++ plugin ZIP, including editable JSON and '+
    'installation notes. Set effectId to pin each game key. First export uses ids order. '+
    'Returns path, SHA-256, manifestId, effect mapping and changed and retired files. Does not launch Unreal.',
    object(exportInput,['ids']),false,({ids,...update})=>store.exportUE(ids,update));
  tool('export_godot','Export Godot 3D scene',
    'Write a local Godot 4.8 .NET project ZIP with a playable orbit preview, reusable C# MeshInstance3D, '+
    'spatial shader, editable JSON and setup guide. Set effectId to pin each game key. '+
    'First export uses ids order. Returns path, SHA-256, manifestId, effect mapping and changed and retired '+
    'files.',
    object(exportInput,['ids']),false,({ids,...update})=>store.exportGodot(ids,update));
  tool('export_unity','Export Unity assets',
    'Write a local Unity 6 ZIP for the selected pipeline (builtin by default, urp or hdrp) with C# runtime, '+
    'additive shader, editable JSON and instructions. Set effectId to pin each game key. '+
    'First export uses ids order. Returns path, SHA-256, manifestId, effect mapping and changed and retired '+
    'files.',
    object({...exportInput,pipeline:{type:'string',enum:['builtin','urp','hdrp']}},['ids']),
    false,({ids,pipeline,...update})=>store.exportUnity(ids,pipeline,update));
  tool('export_pixi3d','Export PixiJS 3D package',
    'Write a local PixiJS 3D (@pixi/3d 0.2.1 with pixi.js 8.24+) ZIP that unpacks cleanly: index.html (English demo), '+
    'TsubuNovaLibrary.json (project JSON plus precompiled GLSL/WGSL shaders) and a single runtime/ folder with the '+
    'runtime scripts and WASM kernels (plus manifest, README.txt and LICENSE.txt). Serve the unzipped folder over '+
    'HTTP (e.g. Live Server) and open index.html directly - no runtime path setup needed. Complete ZIP only. '+
    'Up to 256 distinct surface programs across 64 effects, with the usual per-project limits. '+
    'Returns path, SHA-256, manifestId and effect mapping.',
    object({ids:exportInput.ids},['ids']),
    false,({ids})=>store.exportPixi3d(ids));
  for(const [key,mimeType,text] of [['guide','text/plain',guide],['schema','application/json',JSON.stringify(schema,null,2)]]) {
    server.registerResource('tsubunova-'+key,'tsubunova://studio/'+key,{mimeType},uri=>({contents:[{uri:uri.href,mimeType,text}]}));
  }
  return server;
}
// Use the official stdio negotiator for current and 2025-era clients. Stdout
// is reserved exclusively for JSON-RPC, including when launched by a desktop host.
serveStdio(buildServer,{onerror:error=>console.error('TsubuNova MCP:',error.message)});
