import {readFileSync,writeFileSync} from 'node:fs';
import {runtime,motionId,shapeId,profileId,channelId,scalarFields} from '../web/runtime-schema.mjs';

const groups={Motion:motionId,Shape:shapeId,Profile:profileId,Channel:channelId};
const title=name=>name[0].toUpperCase()+name.slice(1);

export function declarations(cs) {
  const lines=['// Generated from web/runtime-schema.mjs.'];
  for(const [type,table] of Object.entries(groups)) {
    const ids=Object.entries(table).sort((a,b)=>a[1]-b[1]);
    const names=ids.map(([name,id],index)=>{
      if(id!==index) throw Error('Non-contiguous '+type+' IDs');
      return title(name);
    });
    if(!cs&&['Motion','Shape'].includes(type)) {
      lines.push('enum class '+type+' : int { '+names.join(', ')+' };');
      continue;
    }
    lines.push((cs?'internal static class ':'namespace ')+type+'Id {');
    for(const [i,name] of names.entries())
      lines.push('    '+(cs?'internal const':'constexpr')+' int '+name+' = '+i+';');
    lines.push('}');
  }
  if(cs) lines.push('internal static class RuntimeLimits {');
  for(const [key,value] of Object.entries(runtime)) {
    if(!Number.isInteger(value)||value<1) throw Error('Invalid size '+key);
    lines.push((cs?'    internal const':'constexpr')+' int '+key+' = '+value+';');
  }
  if(cs) lines.push('}');
  return lines.join('\n');
}

// Shared arithmetic uses named IDs even where the simulation needs integers.
export function resolveNames(source,cs) {
  return source.replace(/\b(MotionId|ShapeId|ChannelId|ProfileId|RuntimeLimits)\.(\w+)/g,(_,type,name)=>{
    const table=type==='RuntimeLimits'?runtime:groups[type.slice(0,-2)];
    if(!Object.keys(table).some(key=>title(key)===name)) throw Error('Unknown '+type+'.'+name);
    if(cs) return type+'.'+name;
    if(type==='RuntimeLimits') return name;
    if(type==='MotionId'||type==='ShapeId') return 'static_cast<int>('+type.slice(0,-2)+'::'+name+')';
    return type+'::'+name;
  });
}

export function runtimeSource(template,cs) {
  const block=/\/\/ BEGIN GENERATED RUNTIME[\s\S]*?\/\/ END GENERATED RUNTIME/g;
  if(template.match(block)?.length!==1) throw Error('Expected a single runtime declaration block');
  return template.replace(block,'// BEGIN GENERATED RUNTIME\n'+declarations(cs)+'\n// END GENERATED RUNTIME');
}

export function bridgeSource(template) {
  const block=/\/\/ BEGIN GENERATED LAYER[\s\S]*?\/\/ END GENERATED LAYER/g;
  if(template.match(block)?.length!==1) throw Error('Expected one Wasm layer bridge');
  const names=[...scalarFields.map(title),'Linger','Detail','Obstacle','Depth','Profile'];
  const args=names.map(name=>(name==='Profile'?'int ':'float ')+name);
  return template.replace(block,[
    '// BEGIN GENERATED LAYER',
    '    void addLayer(int Path, int Style, int Count, float R, float G, float B, float R2, float G2, float B2,',
    '                  '+args.slice(0,7).join(', ')+',',
    '                  '+args.slice(7,14).join(', ')+',',
    '                  '+args.slice(14).join(', ')+') {',
    '        if (Slots >= MaxLayers || Count < 0 || Count > MaxParticles) return;',
    '        Layers[Slots++] = {Motion(Path), Shape(Style), Count, {R,G,B}, {R2,G2,B2},',
    '                           '+names.join(', ')+'};',
    '    }',
    '    // END GENERATED LAYER'
  ].join('\n'));
}

export function buildBridge() {
  const path='core/preview.cpp',src=readFileSync(path,'utf8').replaceAll('\r','');
  const next=bridgeSource(src);
  if(next!==src) writeFileSync(path,next);
}
