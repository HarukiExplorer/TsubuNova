import {starter} from './shader.mjs';
import {tr} from './i18n.mjs';
import {checkEdit,selection} from './editing.mjs';
import {continuous,carriesTravel,removeLayers} from './timing.mjs';
import {carriesForces} from './forces.mjs';
import {centeredBlade,centeredBeam,canTessellate,hasSurface,depthOf,lookDefaults,total,schema} from './project.mjs';

// Start from existing values, discard attributes that cannot survive a
// motion change, and apply explicit values last. Never repair invalid input
// supplied by a caller in place of validating it.
function changeLayer(project,layer,patch) {
  const {motion}=patch;
  const replacement={...layer,motion:motion??layer.motion};
  if(replacement.shape==='petal') {
    if(continuous(replacement)) replacement.trail=0;
    else replacement.shape='spark';
  }
  if(motion&&motion!==layer.motion) {
    if(replacement.motion==='horizon') delete replacement.pose;
    if(replacement.motion!=='rock') delete replacement.mesh;
    if(replacement.motion!=='shader') {delete replacement.texture;delete replacement.flow;}
    if(!carriesTravel(replacement)) delete replacement.travel;
    if(!carriesForces(replacement)) delete replacement.physics;
    if(replacement.motion==='blade') Object.assign(replacement,centeredBlade(project));
    if(replacement.motion==='beam') {
      const route=replacement.travel;
      if(route&&route.x===route.toX&&route.y===route.toY&&route.z===route.toZ) delete replacement.travel;
      Object.assign(replacement,centeredBeam(project));
    }
    if(replacement.motion==='ice') {replacement.shape='shard';replacement.trail=0;}
    if(['wave','horizon','ground','shader'].includes(replacement.motion)) {replacement.trail=0;replacement.count=1;}
    if(['rock','volume'].includes(replacement.motion)) {
      const stone=replacement.motion==='rock';
      Object.assign(replacement,{count:stone?1:Math.min(1024,8192-total(project)+layer.count),size:stone?42:27,
        radius:0,height:0,trail:0,gravity:0,offset:project.focus,turns:.6});
    }
    if(replacement.motion==='debris') Object.assign(replacement,{count:Math.min(27,8192-total(project)+layer.count),
      size:8,radius:226,height:144,gravity:-620,offset:25,turns:2,spread:.8,trail:0});
    if(replacement.motion!=='volume') {
      if(replacement.shape==='dust') replacement.shape='mist';
      delete replacement.linger;
      if(replacement.keys) replacement.keys=replacement.keys.filter(k=>k.channel!=='heat');
    }
    if(hasSurface(replacement)) {
      replacement.surface='shell';replacement.depth=depthOf({motion:replacement.motion});
      if(replacement.motion==='shader'&&replacement.shape==='mist') replacement.shape='spark';
    } else {delete replacement.surface;delete replacement.depth;}
    if(replacement.motion==='shader') replacement.shader=starter;
    else delete replacement.shader;
  }
  const next={...replacement,...patch};
  if(!canTessellate(next)&&!Object.hasOwn(patch,'tessellation')) delete next.tessellation;
  if(next.tessellation==='full'&&canTessellate(next)) delete next.tessellation;
  if(patch.shape==='petal'&&continuous(next)&&patch.trail===undefined) next.trail=0;
  if(patch.surface&&next.motion==='shader'&&patch.surface!=='plane'&&
    next.shape==='mist'&&patch.shape===undefined) next.shape='spark';
  return next;
}

// All indices refer to the original project. Deletions are resolved once,
// then additions are appended. A failed batch leaves no partial edits.
export function editProject(base,{settings={},changes=[],remove=[],addLayers=[]},complete=layer=>layer) {
  if(Object.keys(settings).some(k=>k==='layers'||k==='version'||!Object.hasOwn(schema.properties,k)))
    throw Error(tr('tracks.selection'));
  const project=structuredClone({...base,...settings});
  if(settings.skill===null) delete project.skill;
  const indices=[...remove,...changes.map(c=>c.index)];
  if(indices.length) selection(base,indices,{allowLocked:true});
  for(const index of remove) if(base.layers[index].locked) throw Error(tr('tracks.protected'));
  for(const {index,...patch} of changes) {
    const layer=project.layers[index];
    if(layer.locked&&!(patch.locked===false&&Object.keys(patch).length===1))
      throw Error(tr('tracks.protected'));
    project.layers[index]=changeLayer(project,layer,structuredClone(patch));
  }
  project.layers=removeLayers(project.layers,remove);
  for(const layer of addLayers) project.layers.push(complete(structuredClone(layer),project));
  if(!project.look&&(changes.some(c=>c.motion==='volume')||project.layers.some(l=>l.motion==='volume'&&l.shader)))
    project.look={...lookDefaults};
  checkEdit(base,project,remove);
  return project;
}
