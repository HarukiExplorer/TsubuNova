import {composeParts} from './parts.mjs';
import {validate} from './project.mjs';
import {tr} from './i18n.mjs';

const examples={
  weave:['AuroraWeave','nodes.weavePrompt'],
  cascade:['EmberCascade','force.prompt'],
  relay:['PulseRelay','flow.prompt'],
  stone:['Stone','main.stonePrompt'],
  shader:['AstralBloom','main.shaderPrompt'],
  helix:['AzureHelix','main.helixPrompt'],
  garden:['MoonGarden','main.gardenPrompt'],
  blade:[()=>composeParts([{id:'moon-cut'}],{name:'Moon Cut'}),'blade.prompt'],
  beam:[()=>composeParts([{id:'ion-gate'}],{name:'Ion Gate'}),'beam.prompt']
};

export function samplePrompt(id) {
  return Object.hasOwn(examples,id)?examples[id][1]:'ui.defaultPrompt';
}

export async function readSample(id) {
  if(!Object.hasOwn(examples,id)) return null;
  const [source]=examples[id];
  if(typeof source==='function') return source();
  const response=await fetch('/examples/'+source+'.tsubunova.json');
  if(!response.ok) throw Error(tr('demo.loadError'));
  return validate(await response.json());
}
