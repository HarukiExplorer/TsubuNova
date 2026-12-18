import assert from 'node:assert/strict';
import test from 'node:test';
import {deflateSync} from 'node:zlib';
import {packCard} from '../web/card.mjs';
import {makeBundle,readBundle} from '../web/bundle.mjs';
import {waveFile,mixSound} from '../web/mix.mjs';
import {clipRack} from '../web/recording.mjs';
import {presets} from '../web/presets.mjs';
import {parseViewFile} from '../web/views.mjs';

const view={yaw:1,pitch:.15,zoom:1.3,time:.1,ortho:false};
const toBytes=async blob=>new Uint8Array(await blob.arrayBuffer());
const pixels=deflateSync(Buffer.alloc(720*(1280*3+1)));
function preview(project) {
  const payload=JSON.stringify({format:'tsubunova.card',version:1,project,view});
  return toBytes(packCard({payload,width:1280,height:720},pixels));
}
function sound(n) {
  const a=Float32Array.from({length:4800},(_,i)=>Math.sin(n*i*.25)*.2);
  return waveFile({layout:'stereo',channels:[a,a]});
}
test('a portable project reproduces the mix from only referenced sources in a fresh library',async()=>{
  const project=structuredClone(presets[0]),rack=clipRack();
  const first=await rack.link(sound(1)),unused=await rack.link(sound(2));
  project.layers=project.layers.slice(0,2);
  for(const l of project.layers) l.sfx={voice:'sample',sample:first.id,delay:.025};
  project.layers[0].sfx.trim={start:.01,end:.05};
  project.layers[1].sfx.trim={start:.05,end:.1};
  project.layers[0].sfx.tone={bass:4,treble:-1,ratio:2,send:.65};
  project.layers[1].sfx.tone={bass:-2,treble:3,ratio:1.5,send:1.8};
  const slots=[view,null,{...view,yaw:2,time:.3}];
  const requested=[];
  const pack=await makeBundle(project,await preview(project),slots,id=>{
    requested.push(id);return rack.original(id);
  });
  assert.deepEqual(requested,[first.id]);
  const bytes=await toBytes(pack);
  assert.ok(!Buffer.from(bytes).includes(unused.id));
  const restored=readBundle(bytes),fresh=clipRack();
  assert.deepEqual(restored.project,project);
  assert.deepEqual(restored.view,view);
  assert.deepEqual(parseViewFile(restored.views),slots);
  assert.equal(restored.audio.length,1);
  await fresh.linkAll(restored.audio);
  assert.deepEqual(fresh.original(first.id),sound(1));
  const a=waveFile(mixSound(project,{},{samples:rack.samples}));
  const b=waveFile(mixSound(restored.project,{},{samples:fresh.samples}));
  assert.ok(Buffer.from(a).equals(b));
  const flat=structuredClone(restored.project);
  for(const layer of flat.layers) delete layer.sfx.tone;
  assert.ok(!Buffer.from(a).equals(waveFile(mixSound(flat,{},{samples:fresh.samples}))));
  assert.deepEqual(fresh.original(first.id),sound(1));
});

test('a portable cut cannot exceed its WAV even when the layer is muted',async()=>{
  const p=structuredClone(presets[0]),rack=clipRack();
  const {id}=await rack.link(sound(1));
  p.layers[0].enabled=false;
  p.layers[0].sfx={voice:'sample',sample:id,trim:{start:.075,end:.11}};
  await assert.rejects(makeBundle(p,await preview(p),null,()=>rack.original(id)),/WAV|clip|recording|range/i);
});

test('a bundle with no recordings never reads the audio library',async()=>{
  const p=presets[0],card=await preview(p);
  const data=await toBytes(await makeBundle(p,card,null,assert.fail));
  const restored=readBundle(data);
  assert.equal(restored.views,null);
  assert.equal(restored.audio.length,0);
  await assert.rejects(makeBundle({...p,name:'different'},card,null,assert.fail));
  await assert.rejects(makeBundle(p,card,[null,null,null],assert.fail));
  for(const offset of [0,6,8,14,18,22,26,28,30,52,data.length-9,data.length-1]) {
    const wrong=data.slice();wrong[offset]^=1;
    assert.throws(()=>readBundle(wrong));
  }
  const path=data.slice();
  path.set(Buffer.from('../config.txt'),30);
  assert.throws(()=>readBundle(path));
  assert.throws(()=>readBundle(data.subarray(1)));
  assert.throws(()=>readBundle(Buffer.concat([data,Buffer.from([0])])));
});

test('a valid ZIP checksum cannot substitute a different WAV for a linked recording',async()=>{
  const p=structuredClone(presets[0]),rack=clipRack();
  const first=await rack.link(sound(1));
  p.layers[0].sfx={voice:'sample',sample:first.id};
  const card=await preview(p);
  await assert.rejects(makeBundle(p,card,null,()=>clipRack().original(first.id)),/sound.missing/);
  const spoof=await makeBundle(p,card,null,()=>sound(3));
  const clean=clipRack();
  await assert.rejects(clean.linkAll(readBundle(await toBytes(spoof)).audio),/sound.other/);
  assert.equal(clean.list().length,0);
});
