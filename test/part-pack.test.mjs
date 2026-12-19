import test from 'node:test';
import assert from 'node:assert/strict';
import {zip} from '../lib/export.mjs';
import {presets} from '../web/presets.mjs';
import {validatedSnapshot} from '../web/project.mjs';
import {waveFile} from '../web/mix.mjs';
import {clipRack} from '../web/recording.mjs';
import {readParts,partCredit} from '../web/part-reuse.mjs';
import {makePartPack,readPartPack,installPartPack} from '../web/part-pack.mjs';
import {audioName,encoder,decoder,read,store} from '../web/portable-zip.mjs';

const bytes=async blob=>new Uint8Array(await blob.arrayBuffer());
const info={title:'Spellbook',author:'絵と音',license:'Custom terms',credits:'A & B <original>'};
const source={...info,title:'Source',author:'A'};
const simple=[{project:presets[0]},{project:presets[1],credit:source}];
function sound(n) {
  const a=Float32Array.from({length:4800},(_,i)=>Math.sin(i*n*.08)*.1);
  return waveFile({layout:'stereo',channels:[a,a]});
}
async function linked() {
  const rack=clipRack();
  const {id}=await rack.link(sound(1)),other=await rack.link(sound(2));
  const entries=structuredClone(simple);
  for(const {project} of entries) project.layers[0].sfx={voice:'sample',sample:id,trim:{start:.02,end:.05}};
  entries[0].project.layers[1].sfx={voice:'sample',sample:other.id};
  entries[0].project.layers[1].enabled=false;
  return {entries,rack,id,other:other.id};
}
function useRack(rack) {
  return (type,_,opts)=>type==='forget'?rack.forget(opts.id):rack.linkAll(opts.audio,opts);
}
const shelfId='mine-00000000-0000-4000-8000-000000000000';

test('Part packs carry credits but omit local metadata, shelf IDs and every WAV by default',async()=>{
  const {entries}=await linked();
  Object.assign(entries[0],{id:shelfId,folder:'private-folder',tags:['private-tag'],favorite:true});
  const archive=await bytes(await makePartPack(entries,info,{getOriginal:()=>assert.fail('private WAV requested')}));
  for(const token of ['private-folder','private-tag',shelfId,'audio/','.wav']) assert.equal(Buffer.from(archive).includes(token),false);
  const pack=await readPartPack(archive);
  assert.deepEqual(pack.info,info);
  assert.equal(pack.referenced,2);assert.equal(pack.audio.length,0);
  assert.deepEqual(pack.entries[0].credit,info);
  assert.deepEqual(pack.entries[1].credit,source);
  const shelf=readParts(JSON.stringify([{...pack.entries[0],id:shelfId}]));
  assert.deepEqual(shelf[0].credit,info);
  assert.equal(validatedSnapshot(shelf[0].project),validatedSnapshot(entries[0].project));
  const next=await readPartPack(await bytes(await makePartPack(shelf,source)));
  assert.deepEqual(next.entries[0].credit,info);
  for(const value of [null,{}, {...info,author:''},{...info,license:' '},{...info,credits:'a'.repeat(513)},{...info,title:'x\ny'}])
    assert.throws(()=>partCredit(value));
  await assert.rejects(makePartPack([],info));
  await assert.rejects(makePartPack(Array(25).fill(entries[0]),info));
  await assert.rejects(makePartPack(entries,info,{includeAudio:'true'}));
});

test('Original WAV export is opt-in, deduplicated and checked even on muted parts',async()=>{
  const {entries,rack,id,other}=await linked();
  const requests=[];
  const options={includeAudio:true,getOriginal:key=>{requests.push(key);return rack.original(key);}};
  const blob=await makePartPack(entries,info,options);
  assert.deepEqual(requests,[id,other].sort());
  const pack=await readPartPack(await bytes(blob));
  assert.equal(pack.audio.length,2);
  const fresh=clipRack();
  let saved=[];
  const install=includeAudio=>installPartPack(pack,saved,{includeAudio,job:useRack(fresh),save:items=>saved.push(...items)});
  assert.deepEqual(await install(),{n:2,skipped:0,linked:0});
  assert.equal(fresh.usage().count,0);
  assert.deepEqual(await install(true),{n:0,skipped:2,linked:2});
  assert.deepEqual(fresh.original(id),rack.original(id));
  assert.deepEqual(fresh.original(other),rack.original(other));
  await assert.rejects(makePartPack(entries,info,{includeAudio:true,getOriginal:()=>sound(3)}));
  entries[0].project.layers[1].sfx.trim={start:.01,end:.25};
  await assert.rejects(makePartPack(entries,info,options));
});

test('A late save error removes only new audio and a full shelf does not touch the audio rack',async()=>{
  const {entries,rack,id,other}=await linked();
  const pack=await readPartPack(await bytes(await makePartPack(entries,info,{includeAudio:true,getOriginal:k=>rack.original(k)})));
  const live=clipRack();
  await live.link(rack.original(other));
  await assert.rejects(installPartPack(pack,[],{includeAudio:true,job:useRack(live),save:async()=>{throw Error('stale');}}),/stale/);
  assert.ok(live.samples.has(other)&&!live.samples.has(id));
  let touched=false;
  await assert.rejects(installPartPack(pack,Array(24).fill(simple[0]),{includeAudio:true,
    job:()=>{touched=true;},save:()=>{touched=true;}}));
  assert.equal(touched,false);
});

test('The pack reader rejects extra paths, missing or swapped audio, damaged records and oversized inputs',async()=>{
  const {entries,rack,id}=await linked();
  const archive=await bytes(await makePartPack(entries,info,{includeAudio:true,getOriginal:k=>rack.original(k)}));
  const name='parts/01.tsubunova.json';
  const limits=new Map([['manifest.json',131072],[name,65536],['parts/02.tsubunova.json',65536]]);
  const files=read(archive,limits,archive.length);
  const damaged=archive.slice();damaged[damaged.length-4]^=1;
  const corrupt=archive.slice();corrupt[87]^=1;
  for(const raw of [damaged,corrupt,archive.subarray(0,200),new Uint8Array(10)]) await assert.rejects(readPartPack(raw));
  const invalid=async edit=>{
    const copy=new Map(files);edit(copy);
    await assert.rejects(readPartPack(await bytes(store(copy,limits,archive.length+65536))));
  };
  await invalid(x=>x.delete(audioName(id)));
  await invalid(x=>x.set(audioName(id),sound(9)));
  await invalid(x=>x.set(name,encoder.encode('{}')));
  await invalid(x=>x.set('manifest.json',encoder.encode(decoder.decode(x.get('manifest.json')).replace(name,'../part.json'))));
  await invalid(x=>x.set('manifest.json',encoder.encode('{"format":"other"}')));
  for(const path of ['../outside','/absolute','aux.txt','parts/25.tsubunova.json','audio/abc.wav']) {
    const data=new Map([...files,[path,Buffer.from('secret')]]);
    assert.throws(()=>store(data,limits,archive.length+65536));
    await assert.rejects(readPartPack(zip(data)));
  }
  assert.throws(()=>read(archive,limits,archive.length-1));
  assert.throws(()=>store(new Map([[name,new Uint8Array(65537)]]),limits,131072));
});
