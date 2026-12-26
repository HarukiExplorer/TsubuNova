import test from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {enabledAudio,localAudio} from '../lib/mcp-audio.mjs';
import {generatedMix} from '../lib/mcp-sound-files.mjs';
import {workspace} from '../lib/workspace.mjs';
import {prepareMovie,moviePcm} from '../lib/movie-frames.mjs';
import {readBundle} from '../web/bundle.mjs';
import {waveBuffer} from '../web/mix.mjs';
import {clipRack} from '../web/recording.mjs';
import {skillSample} from '../web/skill-samples.mjs';
import {shotInput} from '../web/shot-record.mjs';
import {connect,temp} from './mcp-client.mjs';

function fixture() {
  const dir=temp(),store=workspace(dir);
  const python=join(temp(),'python.exe');
  writeFileSync(python,'test placeholder');
  const env={TSUBUNOVA_MCP_STABLE_AUDIO:'1',TSUBUNOVA_SFX_PYTHON:python};
  const requests=[];
  const service=async(action,request)=>{
    assert.equal(action,'events');
    assert.equal(request.provider,'stable');
    assert.deepEqual(Object.keys(request).sort(),['events','model','provider']);
    requests.push(request);
    const waves=request.events.map(({seconds},i)=>{
      const bytes=Buffer.from(waveBuffer(2,Math.floor(seconds*48000),24));
      for(let j=46;j<bytes.length;j+=3) bytes[j]=((j%13)-6)*(i+1);
      return bytes;
    });
    return {body:Buffer.concat(waves)};
  };
  return {dir,env,store,service,requests,audio:localAudio(store,env,service)};
}
const signal=()=>new AbortController().signal;

test('local MCP sound generation needs a dedicated opt-in plus a configured Python',async t=>{
  const {dir,env}=fixture();
  assert.equal(enabledAudio(env),true);
  assert.equal(enabledAudio({...env,TSUBUNOVA_MCP_STABLE_AUDIO:'true'}),false);
  for(const exe of ['python','../python',dir,'/missing/path/python3',process.execPath])
    assert.equal(enabledAudio({...env,TSUBUNOVA_SFX_PYTHON:exe}),false);
  const {call,raw,rpc}=await connect(t,dir,'2025-06-18',{...env,TSUBUNOVA_MCP_STABLE_AUDIO:''});
  const info=await call('capabilities');
  assert.equal(info.local.stableAudio,false);
  assert.ok(!JSON.stringify(info).includes(env.TSUBUNOVA_SFX_PYTHON));
  const {tools}=await rpc('tools/list');
  for(const name of ['generate_sfx','sound_kit']) {
    const tool=tools.find(t=>t.name==='tsubunova_'+name);
    assert.equal(tool.annotations.idempotentHint,false);
    assert.equal(tool.annotations.openWorldHint,false);
    const valid=name==='sound_kit'?{id:'solar-vortex'}:{prompt:'test'};
    const off=await raw(name,valid);
    assert.ok(off.isError);
    assert.match(off.content[0].text,/TSUBUNOVA_MCP_STABLE_AUDIO/);
    for(const bad of [{model:'other'},{seed:-1},{provider:'elevenlabs'},{python:'program'},{path:'out.wav'},
      {key:'secret'},{keep:true},name==='sound_kit'?{prompts:{file:'x'}}:{count:5}]) {
      const res=await raw(name,{...valid,...bad});
      assert.ok(res.isError);
      assert.doesNotMatch(res.content[0].text,/Local SFX generation is off/);
    }
  }
  assert.deepEqual(readdirSync(dir),[]);
});

test('one local request creates a bounded sequence of content-addressed takes',async()=>{
  const {dir,store,audio,requests}=fixture();
  const input={prompt:'An isolated strike',count:2,seed:2147483647,seconds:.5};
  assert.throws(()=>audio.generate({...input,seconds:16},signal()));
  assert.throws(()=>audio.generate({...input,count:5},signal()));
  assert.throws(()=>audio.generate(input,AbortSignal.abort()),{name:'AbortError'});
  assert.deepEqual(requests,[]);
  const pending=audio.generate(input,signal());
  assert.throws(()=>audio.generate(input,signal()),/running/);
  const {takes,model}=await pending;
  assert.equal(model,'small-sfx');
  assert.deepEqual(takes.map(t=>t.seed),[2147483647,0]);
  assert.equal(requests.length,1);
  for(const [i,take] of takes.entries()) {
    assert.equal(requests[0].events[i].prompt,input.prompt);
    assert.equal(take.path,join(dir,'exports','TsubuNova-LocalSFX-'+take.sha256.slice(0,20)+'.wav'));
    assert.equal(createHash('sha256').update(store.readTake(take.sha256)).digest('hex'),take.sha256);
    assert.equal(take.bits,24);
  }
  assert.throws(()=>store.readTake('../audio.wav'));
  assert.throws(()=>store.readTake(takes[0].sha256.slice(0,20)));
  writeFileSync(takes[0].path,Buffer.alloc(44));
  assert.throws(()=>store.readTake(takes[0].sha256),/changed/);
});

test('a kit returns a playable copy, an editor bundle and the exact linked local movie sources',async()=>{
  const {store,audio,requests}=fixture();
  const base=skillSample('thunder-lance');
  base.name='Secret project';
  const {id}=await store.save(base);
  const kit=await audio.kit({id,branch:'guard',model:'medium',seed:22,prompts:{contact:'bright wet splash'}},signal());
  assert.equal(kit.baseId,id);
  assert.notEqual(kit.id,id);
  assert.deepEqual(store.read(id),base);
  assert.deepEqual(kit.takes.map(t=>t.signal),['charge','release','guard','tail']);
  assert.deepEqual(kit.takes.map(t=>t.seed),[22,23,24,25]);
  assert.equal(requests.length,1);
  assert.equal(requests[0].model,'medium');
  assert.equal(requests[0].events[2].prompt,'bright wet splash');
  assert.ok(!JSON.stringify(requests).includes(base.name));
  const bytes=readFileSync(kit.bundle.path);
  assert.ok(!bytes.includes('bright wet splash'));
  assert.ok(kit.bundle.path.endsWith('.tsubunova'));
  const restored=readBundle(new Uint8Array(bytes));
  const copy=store.read(kit.id);
  assert.deepEqual(restored.project,copy);
  assert.equal(restored.audio.length,4);
  const rack=clipRack();
  await rack.linkAll(restored.audio);
  for(const {sha256,index} of kit.takes) {
    assert.equal(copy.layers[index].sfx.sample,sha256);
    assert.ok(store.readTake(sha256).equals(rack.original(sha256)));
  }
  const shot=shotInput({hold:.75,branch:'guard'});
  const options={sound:true,fps:30};
  assert.throws(()=>prepareMovie(copy,shot,options),/generated=true/);
  await assert.rejects(store.exportSound(kit.id),/generated=true/);
  const wav=await store.exportSound(kit.id,{generated:true,layout:'5.1'});
  assert.equal(wav.channels,6);
  assert.equal(readFileSync(wav.path).readUInt16LE(22),6);
  const checked=generatedMix(store,copy);
  const pcm=moviePcm(prepareMovie(copy,shot,options,checked));
  assert.ok(pcm.equals(moviePcm(prepareMovie(copy,shot,options,rack.samples))));
  assert.ok(!pcm.equals(moviePcm(prepareMovie(base,shot,options))));
  await assert.rejects(audio.kit({id:kit.id},signal()),/linked/);
  await assert.rejects(audio.kit({id:'solar-vortex'},signal()),/playable/);
  assert.equal(requests.length,1);
});

test('invalid batches and cancelled inference publish no WAVs, bundles or partial revisions',async()=>{
  const {store,dir,env,service}=fixture();
  const {id}=await store.save(skillSample('thunder-lance'));
  const ctrl=new AbortController();
  for(const cancel of [false,true]) {
    const audio=localAudio(store,env,async(...args)=>{
      const data=await service(...args);
      if(cancel) ctrl.abort();
      else data.body[data.body.lastIndexOf('RIFF')+34]=16;
      return data;
    });
    await assert.rejects(audio.kit({id,branch:'guard'},ctrl.signal));
  }
  assert.equal(store.list().totalSaved,1);
  assert.deepEqual(readdirSync(dir),['projects']);
});
