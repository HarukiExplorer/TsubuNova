import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdtempSync,readFileSync,readdirSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {server} from '../server.mjs';
import {createSettings,createSoundSettings} from '../lib/settings.mjs';
import {createSoundService} from '../lib/sfx.mjs';
import {soundWave} from '../lib/elevenlabs.mjs';
import {decodeRecording} from '../web/recording.mjs';
import {waveFile} from '../web/mix.mjs';
import {tr} from '../web/i18n.mjs';

const provider='elevenlabs',secret='sk_example_audio_key',key='sk_session_audio_key';
const prompt='An icy snap with a short trail of tiny shards.';
const request={provider,prompt,seconds:.5,influence:.35};
const x=Float32Array.from({length:24000},(_,i)=>.1*Math.sin(i*.03));
const sound=Buffer.from(waveFile({layout:'stereo',channels:[x,x]}));
const signal=()=>new AbortController().signal;
function setup(t,send,env={ELEVENLABS_API_KEY:secret},timeout) {
  const dir=mkdtempSync(join(tmpdir(),'tsubunova-sound-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const settings=createSoundSettings({dir,env});
  return {dir,settings,run:createSoundService({env,settings,send,timeout})};
}

test('a sound key stays separate from chat providers, with no traffic on save, status or removal',async t=>{
  const {run,dir,settings}=setup(t,()=>assert.fail('unexpected request'),{OPENAI_API_KEY:'sk-chat-private'});
  const visual=createSettings({env:{OPENAI_API_KEY:'sk-chat-private'},dir});
  const original=visual.status();
  const status=async()=> (await run('status',{provider},signal())).body;
  assert.equal((await status()).source,'none');
  await assert.rejects(run('generate',request,signal()),{message:tr('sfx.noKey')});
  for(const bad of ['',null,'sk-visualKey','AIzaWrongKind','bad key','bad\nkey123','x'.repeat(1025)]) {
    await assert.rejects(run('settings',{provider,key:bad,remember:false},signal()));
  }
  const saved=await run('settings',{provider,remember:false,key},signal());
  assert.deepEqual(saved.body,{source:'session',canRemember:process.platform==='win32',locked:false});
  assert.deepEqual(await status(),saved.body);
  assert.deepEqual(visual.status(),original);
  assert.deepEqual(readdirSync(dir),[]);
  assert.equal(settings.key(),key);
  assert.equal(createSoundSettings({env:{},dir}).status().source,'none');
  await run('clear',{provider},signal());
  assert.equal((await status()).source,'none');
  assert.deepEqual(visual.status(),original);
});

test('Windows audio key is account-scoped, encrypted and removable without changing a visual key',
  {skip:process.platform!=='win32'},t=>{
    const {dir}=setup(t);
    const opts={env:{},dir,profile:'a'.repeat(24)};
    const settings=createSoundSettings(opts);
    const visual=createSettings(opts);
    const name=visual.status().providers.openai.model;
    visual.apply({provider:'openai',key:'sk-visual-private',model:name,remember:true});
    assert.equal(settings.apply({key,remember:true}).source,'windows');
    const files=readdirSync(dir);
    assert.equal(files.length,2);
    for(const file of files) assert.ok(!readFileSync(join(dir,file)).includes(key));
    assert.equal(createSoundSettings(opts).key(),key);
    assert.equal(createSoundSettings({...opts,profile:'b'.repeat(24)}).status().source,'none');
    settings.clear();
    assert.equal(createSoundSettings(opts).status().source,'none');
    assert.equal(createSettings(opts).status().providers.openai.source,'windows');
  });

test('only an explicit request can use the fixed SFX v3 endpoint and sound settings',async t=>{
  const calls=[];
  const {run}=setup(t,async(url,opts)=>{calls.push({url,opts});return new Response(sound);});
  for(const extra of [{provider:'other'},{project:{}},{url:'http://example.invalid'},{key},{seed:3},
    {model:'other'},{path:'output'},{seconds:.25},{influence:1.2},{influence:NaN},{influence:'0.2'},{prompt:' '}])
    await assert.rejects(run('generate',{...request,...extra},signal()));
  for(const [action,extra] of [['check',{}],['settings',{remember:'true',key}],['status',{key}],
    ['clear',{key}],['settings',{remember:false,key,model:'other'}]])
    await assert.rejects(run(action,{provider,...extra},signal()));
  assert.equal(calls.length,0);
  const {type,body}=await run('generate',request,signal());
  assert.equal(type,'audio/wav');assert.deepEqual(body,sound);
  assert.equal(calls.length,1);
  const {url,opts}=calls[0];
  assert.equal(url,'https://api.elevenlabs.io/v1/sound-generation?output_format=wav_48000');
  assert.equal(opts.redirect,'error');assert.equal(opts.method,'POST');
  assert.ok(opts.signal instanceof AbortSignal);
  assert.deepEqual(opts.headers,{'Content-Type':'application/json','xi-api-key':secret});
  assert.deepEqual(JSON.parse(opts.body),{model_id:'eleven_text_to_sound_v3',
    prompt_influence:.35,text:prompt,duration_seconds:.5});
  const saved=await run('settings',{provider,remember:false,key},signal());
  assert.equal(saved.body.source,'session');
  await run('generate',request,signal());assert.equal(calls[1].opts.headers['xi-api-key'],key);
  assert.equal((await run('clear',{provider},signal())).body.source,'env');
  await run('generate',request,signal());assert.equal(calls[2].opts.headers['xi-api-key'],secret);
});

test('cloud WAV data is bounded, decoded once for validation and stripped of non-audio metadata',()=>{
  const wave=Buffer.from(sound);
  wave.writeUInt32LE(0xffffffff,4);wave.writeUInt32LE(0xffffffff,40);
  assert.throws(()=>decodeRecording(wave));
  assert.deepEqual(soundWave(wave,.5),sound);
  const tagged=Buffer.concat([sound,Buffer.from('LIST'),Buffer.from([6,0,0,0]),Buffer.from('secret')]);
  tagged.writeUInt32LE(tagged.length-8,4);
  assert.deepEqual(soundWave(tagged,.5),sound);
  const silent=Buffer.from(sound);silent.fill(0,44);
  const wrong=Buffer.from(sound);wrong.writeUInt32LE(44100,24);wrong.writeUInt32LE(44100*6,28);
  for(const b of [Buffer.alloc(0),Buffer.from(secret),silent,sound.subarray(0,52),wrong])
    assert.throws(()=>soundWave(b,.5),{message:tr('sfx.cloudAudio')});
  assert.throws(()=>soundWave(sound,12),{message:tr('sfx.cloudAudio')});
});

test('no redirects, retries, or unbounded reads on provider errors and no raw API errors in the editor',async t=>{
  let calls=0,cancelled=false,answer;
  const {run}=setup(t,async()=>{calls++;return answer();});
  for(const [status,code] of [[401,'auth'],[403,'access'],[402,'access'],[429,'rate'],
    [422,'rejected'],[500,'remote'],[302,'remote'],[200,'cloudAudio']]) {
    answer=()=>new Response(secret,{status});
    await assert.rejects(run('generate',request,signal()),{message:tr('sfx.'+code)});
  }
  answer=()=>{throw Error('sensitive upstream URL '+secret);};
  await assert.rejects(run('generate',request,signal()),{message:tr('sfx.network')});
  answer=()=>new Response(sound,{headers:{'Content-Length':'9999999999'}});
  await assert.rejects(run('generate',request,signal()),{message:tr('sfx.cloudAudio')});
  answer=()=>new Response(new ReadableStream({
    pull(c){c.enqueue(new Uint8Array(65536));},cancel(){cancelled=true;}
  }));
  await assert.rejects(run('generate',request,signal()),{message:tr('sfx.cloudAudio')});
  assert.equal(cancelled,true);assert.equal(calls,11);
});

test('in-flight cloud audio is cancellable and shares the one-at-a-time limit',async t=>{
  let calls=0;
  const {run}=setup(t,(_,opts)=>new Promise((_,reject)=>{
    calls++;
    opts.signal.addEventListener('abort',()=>reject(opts.signal.reason),{once:true});
  }),{ELEVENLABS_API_KEY:key},100);
  const controller=new AbortController();
  const pending=run('generate',request,controller.signal);
  await assert.rejects(run('check',{provider:'stable'},signal()),{message:tr('sfx.busy')});
  await assert.rejects(run('generate',request,signal()),{message:tr('sfx.busy')});
  controller.abort();await assert.rejects(pending,{name:'AbortError'});
  const tick=setTimeout(()=>{},1000);
  try {await assert.rejects(run('generate',request,signal()),{message:tr('sfx.cloudTimeout')});}
  finally {clearTimeout(tick);}
  assert.equal(calls,2);
});

test('cancel stops a stalled body after its headers arrive',async t=>{
  let closed=false;
  const {run}=setup(t,async()=>new Response(new ReadableStream({cancel(){closed=true;}})));
  const ctrl=new AbortController();
  const pending=run('generate',request,ctrl.signal);
  await new Promise(resolve=>setImmediate(resolve));
  ctrl.abort();
  await assert.rejects(pending,{name:'AbortError'});
  assert.equal(closed,true);
});

test('audio HTTP settings require the editor origin and never return a secret',async t=>{
  const {run}=setup(t,async()=>new Response(sound),{});
  const app=server({}, {status:()=>({})},run).listen(0,'127.0.0.1');
  t.after(()=>app.close());
  await once(app,'listening');
  const origin='http://127.0.0.1:'+app.address().port;
  const send=(action,body,from=origin)=>fetch(origin+'/api/sfx/'+action,{method:'POST',
    headers:{Origin:from,'Content-Type':'application/json'},body:JSON.stringify(body)});
  const input={key,provider,remember:false};
  assert.equal((await send('settings',input,'https://example.com')).status,403);
  assert.equal((await send('generate',request)).status,400);
  const response=await send('settings',input);
  assert.equal(response.headers.get('cache-control'),'no-store');
  const data=await response.text();
  assert.ok(!data.includes(key));assert.equal(JSON.parse(data).source,'session');
  assert.equal(await (await send('status',{provider})).text(),data);
  assert.deepEqual(Buffer.from(await (await send('generate',request)).arrayBuffer()),sound);
  assert.equal((await (await send('clear',{provider})).json()).source,'none');
});
