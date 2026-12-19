import {channelId,motionId,shapeId,profileId,runtime} from '../web/runtime-schema.mjs';
import {runtimeSource,bridgeSource,resolveNames} from '../scripts/runtime.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fields,paths,shapes,surfaces,limits} from '../web/project.mjs';
import {channels,keyArgs} from '../web/timing.mjs';
import {presets} from '../web/presets.mjs';

const header=readFileSync(new URL('../unreal/TsubuNova/Source/TsubuNova/Public/TsubuNovaCore.h',import.meta.url),'utf8');
const bridge=readFileSync(new URL('../core/preview.cpp',import.meta.url),'utf8');
const layer={...presets[0].layers[0],motion:'burst',shape:'star',enabled:true};
function assertIds(names,choices,encode) {
  assert.deepEqual([...names].sort(),Object.keys(choices).sort());
  names.forEach((name,i)=>assert.equal(encode(name),i,name));
}
function nativeNames(type) {
  const match=header.match(new RegExp('enum class '+type+'\\s*:\\s*int\\s*\\{([^}]+)\\}'));
  assert.ok(match,'Check the C++ '+type+' enum');
  return match[1].toLowerCase().split(',').map(item=>item.trim());
}

test('every editor choice maps to its native identifier, including material slots',()=>{
  assertIds(nativeNames('Motion'),paths,motion=>fields({...layer,motion})[0]);
  assertIds(nativeNames('Shape'),shapes,shape=>fields({...layer,shape})[1]);
  assertIds(['shell','petals','plane'],surfaces,surface=>fields({...layer,motion:'wave',surface}).at(-1));
  assertIds(['glow','scale','color','progress','heat'],channels,channel=>keyArgs({channel})[0]);
  assert.equal(fields({...layer,motion:'shader',shape:'shard'},5)[1],3*32+5);
  assert.equal(fields({...layer,motion:'rock',shader:'sample'},5)[1],128+5);
  assert.equal(fields({...layer,enabled:false})[2],0);
});

test('scalar fields match the WASM bridge, independent of slider ordering',()=>{
  const args=bridge.match(/void addLayer\(([^)]+)\)/)[1].split(',').map(arg=>arg.trim().split(/\s+/).at(-1).toLowerCase());
  const names=args.slice(9,-5);
  assert.deepEqual(names.slice().sort(),Object.keys(limits).filter(k=>k!=='count').sort());
  const values=Object.fromEntries(names.map((name,i)=>[name,i+1]));
  const result=fields({...layer,...values,motion:'volume',linger:.25,obstacle:.5},0,{quality:'high',turbulence:1});
  assert.equal(result.length,args.length);
  assert.deepEqual(result.slice(9,-5),Object.values(values));
  assert.deepEqual(result.slice(-5),[.25,1,.5,0,0]);
});

test('C++ and C# runtime tables and the Wasm bridge are current with the editor',()=>{
  const managed=readFileSync(new URL('../unity/TsubuNovaSimulation.cs',import.meta.url),'utf8');
  const clean=s=>s.replaceAll('\r','');
  assert.equal(clean(runtimeSource(header,false)),clean(header));
  assert.equal(clean(runtimeSource(managed,true)),clean(managed));
  assert.equal(clean(bridgeSource(bridge)),clean(bridge));
  for(const [type,table] of Object.entries({MotionId:motionId,ShapeId:shapeId,ProfileId:profileId,ChannelId:channelId,
                                           RuntimeLimits:runtime})) {
    const block=managed.split('class '+type+' {')[1].split('}')[0];
    for(const [name,id] of Object.entries(table)) {
      const word=name[0].toUpperCase()+name.slice(1);
      assert.ok(block.includes('int '+word+' = '+id+';'),type+'.'+name);
      assert.ok(resolveNames(type+'.'+word,false));
    }
  }
  assert.throws(()=>resolveNames('MotionId.Missing',false));
  assert.throws(()=>bridgeSource('no marker'));
  assert.throws(()=>runtimeSource(header+header,false));
});
