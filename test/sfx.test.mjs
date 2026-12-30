import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter,once} from 'node:events';
import {PassThrough} from 'node:stream';
import {resolve} from 'node:path';
import {server} from '../server.mjs';
import {createSoundService,checkLocalWave} from '../lib/sfx.mjs';
import {decodeRecording} from '../web/recording.mjs';
import {waveFile} from '../web/mix.mjs';
import {tr} from '../web/i18n.mjs';
import {gestures} from '../web/score.mjs';
import {soundExamples} from '../web/sfx-panel.mjs';
import {setupCommands} from '../web/sfx-setup.mjs';

const python=resolve('Audio Studio','venv','python.exe');
const forbidden='test-only-parent-env-value';
const env={TSUBUNOVA_SFX_PYTHON:python,HF_HOME:resolve('private','example-cache'),
  HF_TOKEN:forbidden,OPENAI_API_KEY:forbidden,ELEVENLABS_API_KEY:forbidden,PYTHONPATH:forbidden,HF_HUB_OFFLINE:'0'};
const request={provider:'stable',prompt:'A single crack of ice 雪',seconds:.5,seed:31};
const signal=()=>new AbortController().signal;
const x=Float32Array.from({length:24000},(_,i)=>.1*Math.sin(i*.03));
const sound=Buffer.from(waveFile({layout:'stereo',channels:[x,x]}));
function mock(done) {
  const calls=[];
  const launch=(path,args,options)=>{
    const child=new EventEmitter();
    child.stdin=new PassThrough();
    child.stdout=new PassThrough();
    child.kill=()=>{child.killed=true;setImmediate(()=>child.emit('close',null));};
    child.stdin.once('data',bytes=>done?.(child,JSON.parse(bytes.toString())));
    calls.push({path,args,options,child});
    return child;
  };
  return {calls,launch};
}

test('setup instructions use only the selected model and the same isolated Python environment',()=>{
  for(const model of ['small-sfx','medium']) for(const os of ['win','win-cuda','posix','linux-cuda']) {
    const {install,login,cache}=setupCommands(model,os);
    const python=os.startsWith('win')?'.\\.venv\\Scripts\\python.exe':'.venv/bin/python';
    assert.ok(install.includes('uv pip install --python '+python));
    assert.match(install,/stable-audio-3\.git@[\da-f]{40}"/);
    assert.equal(install.includes('whl/cu126'),os.endsWith('-cuda'));
    assert.equal(login,os.startsWith('win')?'.\\.venv\\Scripts\\hf.exe auth login':'.venv/bin/hf auth login');
    assert.ok(cache.startsWith(python+' -I -c '));
    assert.ok(cache.includes("from_pretrained('"+model+"')"));
    assert.ok(cache.includes('TSUBUNOVA_SFX_PYTHON='));
    assert.doesNotMatch(install+login+cache,/HF_TOKEN|--token|[>]|\.env\b/);
  }
  for(const id of ['medium;echo',null,['medium'],'__proto__','other/model'])
    assert.throws(()=>setupCommands(id,'win'),/Unknown audio model/);
});

test('every mixer gesture has an editable, bounded sound description',()=>{
  assert.deepEqual(Object.keys(soundExamples).sort(),Object.keys(gestures).sort());
  assert.equal(new Set(Object.values(soundExamples)).size,Object.keys(gestures).length);
  for(const text of Object.values(soundExamples)) assert.ok(text.length>30&&text.length<400);
});

test('offline Python is opt-in and sound input cannot pick a program, files or endpoint',async()=>{
  const {launch,calls}=mock();
  const remote=process.platform==='win32'?['\\\\server\\share\\python.exe','\\python.exe','/python.exe']:[];
  for(const path of [undefined,'python','./python.exe',resolve('cmd.exe'),resolve('python.exe --args'),...remote]) {
    const local=createSoundService({env:{TSUBUNOVA_SFX_PYTHON:path},launch});
    assert.deepEqual((await local('status',{},signal())).body,{local:false});
    await assert.rejects(local('generate',request,signal()),{message:tr('sfx.setup')});
  }
  const run=createSoundService({env,launch});
  for(const data of [{seed:-1},{seed:2**31},{seed:2.5},{prompt:''},{prompt:' '.repeat(80)},
    {prompt:'A'.repeat(451)},{prompt:'\ud800'},{prompt:'bad\0data'},{seconds:NaN},{seconds:30.1},
    {seconds:'1'},{seconds:.49},{provider:'toString'},{path:python},{url:'https://example.com'},
    {model:'other'},{env},{project:{}},{apiKey:'secret'},{args:['other']}]) {
    await assert.rejects(run('generate',{...request,...data},signal()),{message:tr('sfx.invalid')});
  }
  await assert.rejects(run('check',request,signal()));
  await assert.rejects(run('status',{prompt:'secret'},signal()));
  await assert.rejects(run('other',request,signal()));
  assert.equal(calls.length,0);
});

test('only built-in sound models can reach the local worker, never a cloud request',async()=>{
  const {launch,calls}=mock();
  const run=createSoundService({env,launch,send:assert.fail});
  const stable={provider:'stable'};
  for(const model of ['','large','Medium','medium ','../medium','stabilityai/stable-audio-3-medium',
    'https://example.com/model','medium\0','constructor','toString','__proto__',null,0,true,{},['medium']]) {
    for(const [action,data] of [['generate',request],['check',stable]]) {
      await assert.rejects(run(action,{...data,model},signal()),{message:tr('sfx.invalid')});
    }
  }
  await assert.rejects(run('status',{model:'medium'},signal()),{message:tr('sfx.invalid')});
  await assert.rejects(run('generate',{provider:'elevenlabs',prompt:'ice',seconds:1,
    influence:.5,model:'medium'},signal()),{message:tr('sfx.invalid')});
  assert.equal(calls.length,0);
});

test('check, generation and consecutive takes select the requested local model independently',async()=>{
  const commands=[];
  const {launch}=mock((child,command)=>{
    commands.push(command);
    child.stdout.write(command.check?Buffer.from('ready'):Buffer.concat(Array(command.count??1).fill(sound)));
    setImmediate(()=>child.emit('close',0));
  });
  const run=createSoundService({env,launch,send:assert.fail});
  const {prompt,seconds,seed}=request;
  for(const model of ['medium','small-sfx']) {
    assert.deepEqual((await run('check',{provider:'stable',model},signal())).body,{ready:true});
    assert.deepEqual((await run('generate',{...request,model},signal())).body,sound);
    assert.deepEqual((await run('generate',{...request,model,count:2},signal())).body,Buffer.concat([sound,sound]));
    assert.deepEqual(commands.splice(0),[{check:true,model},{model,prompt,seconds,seed},{model,prompt,seconds,seed,count:2}]);
  }
  const missing=createSoundService({env,launch:mock(c=>setImmediate(()=>c.emit('close',21))).launch});
  await assert.rejects(missing('check',{provider:'stable',model:'medium'},signal()),
    {message:tr('sfx.cache',{model:'Medium'})});
});

test('the worker receives a fixed command and offline environment, with only sound parameters on stdin',async()=>{
  const commands=[];
  const {launch,calls}=mock((child,command)=>{
    commands.push(command);
    child.stdout.write(command.check?Buffer.from('ready'):sound);
    setImmediate(()=>child.emit('close',0));
  });
  const run=createSoundService({env,launch});
  assert.deepEqual((await run('check',{provider:'stable'},signal())).body,{ready:true});
  const {type,body}=await run('generate',request,signal());
  assert.equal(type,'audio/wav');assert.deepEqual(body,sound);
  assert.equal(decodeRecording(body)[0].length,24000);
  assert.deepEqual(commands,[{check:true,model:'small-sfx'},
    {model:'small-sfx',prompt:request.prompt,seconds:request.seconds,seed:request.seed}]);
  for(const {path,args,options} of calls) {
    assert.equal(path,python);
    assert.deepEqual(args.slice(0,2),['-I','-B']);
    assert.equal(args.length,3);
    assert.match(args[2],/lib[\\/]stable_audio\.py$/);
    assert.equal(options.shell,false);
    assert.equal(options.env.HF_HUB_OFFLINE,'1');
    assert.equal(options.env.HF_HOME,env.HF_HOME);
    assert.doesNotMatch(Object.keys(options.env).join(' '),/HF_TOKEN|API_KEY|PYTHONPATH/);
    assert.ok(!JSON.stringify(options).includes(forbidden));
  }
});

test('a bad bridge response never reaches audio playback and failure text is sanitized',async()=>{
  assert.throws(()=>checkLocalWave(sound,.6));
  for(const i of [0,4,8,16,20,22,24,28,32,34,36,40]) {
    const bad=Buffer.from(sound);bad[i]^=7;
    assert.throws(()=>checkLocalWave(bad,.5));
  }
  for(const [code,key] of [[20,'sfx.package'],[21,'sfx.cache'],[22,'sfx.inference'],[23,'sfx.audioError'],[1,'sfx.localError'],[0,'sfx.audioError']]) {
    const {launch}=mock(c=>{c.stdout.write('sensitive traceback');setImmediate(()=>c.emit('close',code));});
    await assert.rejects(createSoundService({env,launch})('generate',request,signal()),{message:tr(key,{model:'Small SFX'})});
  }
  const fail=()=>{throw Error('private process name');};
  await assert.rejects(createSoundService({env,launch:fail})('generate',request,signal()),{message:tr('sfx.localError')});
});

test('one local job at a time, stopped on abort, timeout and runaway output',async()=>{
  const {calls,launch}=mock();
  const run=createSoundService({env,launch,timeout:1000});
  const guard=new AbortController();
  const first=run('generate',request,guard.signal);
  await assert.rejects(run('generate',request,signal()),{message:tr('sfx.busy')});
  guard.abort();
  await assert.rejects(first,{name:'AbortError'});
  await assert.rejects(run('generate',request,guard.signal),{name:'AbortError'});
  const next=run('check',{provider:'stable'},signal());
  calls[1].child.stdout.write(Buffer.alloc(1024));
  await assert.rejects(next,{message:tr('sfx.audioError')});
  await assert.rejects(createSoundService({env,launch,timeout:5})('generate',request,signal()),{message:tr('sfx.timeout')});
  assert.ok(calls.length===3&&calls.every(c=>c.child.killed));
});

test('sound routes require same-origin JSON, return private WAV data, and never serve the Python script',async t=>{
  const {calls,launch}=mock(c=>{c.stdout.write(sound);setImmediate(()=>c.emit('close',0));});
  const app=server({}, {},createSoundService({env,launch})).listen(0,'127.0.0.1');
  t.after(()=>app.close());
  await once(app,'listening');
  const origin='http://127.0.0.1:'+app.address().port;
  const post=(from,type='application/json',body=request)=>fetch(origin+'/api/sfx/generate',
    {method:'POST',headers:{origin:from,'Content-Type':type},body:JSON.stringify(body)});
  assert.equal((await post('https://example.com')).status,403);
  assert.equal((await post(origin,'text/plain')).status,403);
  assert.equal((await post(origin,'application/json',{...request,file:'../test'})).status,400);
  assert.equal((await fetch(origin+'/stable_audio.py')).status,404);
  assert.equal((await fetch(origin+'/api/sfx/generate')).status,404);
  const response=await post(origin);
  assert.equal(response.status,200);
  assert.equal(response.headers.get('cache-control'),'no-store');
  assert.equal(response.headers.get('content-type'),'audio/wav');
  assert.deepEqual(Buffer.from(await response.arrayBuffer()),sound);
  assert.equal(calls.length,1);
});

test('a local batch loads the model once, accepts complete takes only and never batches a provider request',async()=>{
  const {takeWaves}=await import('../web/takes.mjs');
  const results=[Buffer.concat([sound,sound,sound]),sound,Buffer.concat([sound,sound.subarray(0,46)]),
    Buffer.concat([sound,sound,Buffer.alloc(2)])];
  const commands=[];
  const {launch,calls}=mock((child,command)=>{
    commands.push(command);
    child.stdout.write(results.shift());
    setImmediate(()=>child.emit('close',0));
  });
  const run=createSoundService({env,launch,send:assert.fail});
  for(const count of [0,1.1,5,'3',null,true,NaN,Infinity]) {
    await assert.rejects(run('generate',{...request,count},signal()),{message:tr('sfx.invalid')});
  }
  await assert.rejects(run('generate',{...request,count:3,seconds:10.01},signal()),{message:tr('sfx.invalid')});
  await assert.rejects(run('generate',{provider:'elevenlabs',prompt:'short crack',seconds:.5,influence:.3,count:2},signal()));
  assert.equal(calls.length,0);
  const {type,body}=await run('generate',{...request,count:3},signal());
  assert.equal(type,'application/octet-stream');
  assert.equal(calls.length,1);
  assert.deepEqual(commands,[{model:'small-sfx',prompt:request.prompt,seed:31,seconds:.5,count:3}]);
  assert.deepEqual(takeWaves(body,3),[sound,sound,sound]);
  const data=Buffer.from(body);data.writeUInt32LE(0xffffffff,sound.length+4);
  assert.equal(takeWaves(data,3),null);
  assert.equal(takeWaves(body,2),null);
  for(let i=0;i<3;i++) await assert.rejects(run('generate',{...request,count:2},signal()),{message:tr('sfx.audioError')});
});

const machine={python:'3.13.1',torch:'2.7.1',sdk:'0.1',device:'cuda',gpu:'Example GPU',
  cuda:'12.6',cached:true,total:24576,free:19123};

test('offline diagnostics report only bounded capability fields without loading a model',async()=>{
  const commands=[];
  let info={...machine,path:python,apiKey:'sensitive',trace:'do not return'};
  const {launch,calls}=mock((child,command)=>{
    commands.push(command);
    child.stdout.write(JSON.stringify(info));
    setImmediate(()=>child.emit('close',0));
  });
  const run=createSoundService({env,launch,send:assert.fail});
  const data={provider:'stable',model:'medium'};
  for(const extra of [{model:'../'}, {prompt:'x'}, {provider:'elevenlabs'}, {keep:true}])
    await assert.rejects(run('diagnose',{...data,...extra},signal()));
  for(const extra of [{provider:'elevenlabs'},data,{provider:'stable',keep:true}])
    await assert.rejects(run('unload',extra,signal()));
  for(const keep of ['yes',1,null,{}])
    await assert.rejects(run('generate',{...request,keep},signal()));
  assert.equal(calls.length,0);
  assert.deepEqual((await run('diagnose',data,signal())).body,machine);
  assert.deepEqual(commands,[{diagnose:true,model:'medium'}]);
  for(const patch of [{gpu:'C:/hidden'},{torch:'path'},{device:'token'},{cached:2},{total:1},{gpu:'x'.repeat(1300)}]) {
    info={...machine,...patch};
    await assert.rejects(run('diagnose',data,signal()),/^(?!.*hidden)/);
  }
});

function reply(child,bytes) {
  const frame=Buffer.alloc(4);
  frame.writeUInt32LE(bytes.length);
  child.stdout.write(frame.subarray(0,1));
  child.stdout.write(Buffer.concat([frame.subarray(1),bytes.subarray(0,2)]));
  child.stdout.write(bytes.subarray(2));
}

test('opt-in local sessions reuse one model, unload on switch or request, and expire',async t=>{
  const commands=[];
  const {launch,calls}=mock((child,first)=>{
    const answer=input=>{
      commands.push(input);
      if(input.keep) reply(child,input.check?Buffer.from('ready'):sound);
      else {child.stdout.write(sound);setImmediate(()=>child.emit('close',0));}
    };
    child.stdin.on('data',b=>answer(JSON.parse(b)));
    answer(first);
  });
  const run=createSoundService({env,launch,send:assert.fail,idleMs:60});
  t.after(run.close);
  const local={provider:'stable'},job={...request,keep:true};
  assert.deepEqual((await run('check',{...local,keep:true},signal())).body,{ready:true});
  assert.equal((await run('status',{},signal())).body.loaded,'small-sfx');
  assert.deepEqual((await run('generate',job,signal())).body,sound);
  assert.equal(calls.length,1);
  assert.equal(commands.length,2);
  assert.ok(commands.every(d=>d.keep));
  await run('generate',{...job,model:'medium'},signal());
  assert.ok(calls[0].child.killed);
  assert.equal((await run('status',{},signal())).body.loaded,'medium');
  assert.deepEqual((await run('unload',local,signal())).body,{local:true});
  assert.ok(calls[1].child.killed);
  await run('generate',job,signal());
  await run('generate',request,signal());
  assert.ok(calls[2].child.killed);
  assert.deepEqual((await run('status',{},signal())).body,{local:true});
  await run('generate',job,signal());
  const done=once(calls[4].child,'close');
  const guard=setTimeout(()=>calls[4].child.emit('error',Error('expired too late')),2500);
  try {await done;} finally {clearTimeout(guard);}
  assert.ok(calls[4].child.killed);
  assert.deepEqual((await run('status',{},signal())).body,{local:true});
});

test('a missing, overlong, invalid or aborted resident reply always drops the session',async()=>{
  for(const kind of ['oversize','extra','bad','abort','exit']) {
    const {launch,calls}=mock();
    const run=createSoundService({env,launch,send:assert.fail,timeout:1000});
    const controller=new AbortController();
    const done=run('generate',{...request,keep:true},controller.signal);
    const c=calls[0].child;
    await assert.rejects(run('unload',{provider:'stable'},signal()),{message:tr('sfx.busy')});
    if(kind==='abort') controller.abort();
    if(kind==='bad') reply(c,Buffer.from('private'));
    if(kind==='oversize') c.stdout.write(Buffer.alloc(4,255));
    if(kind==='extra') c.stdout.write(Buffer.from([1,0,0,0,1,2]));
    if(kind==='exit') c.emit('close',0);
    await assert.rejects(done);
    assert.deepEqual((await run('status',{},signal())).body,{local:true});
    if(kind!=='exit') assert.ok(c.killed);
  }
});

test('only same-origin JSON can control local models and server shutdown frees a resident worker',async t=>{
  const {calls,launch}=mock(child=>reply(child,Buffer.from('ready')));
  const app=server({}, {},createSoundService({env,launch})).listen(0,'127.0.0.1');
  await once(app,'listening');
  t.after(()=>{if(app.listening) app.close();});
  const origin='http://127.0.0.1:'+app.address().port;
  const post=(action,data,from=origin)=>fetch(origin+'/api/sfx/'+action,{method:'POST',
    headers:{origin:from,'content-type':'application/json'},body:JSON.stringify(data)});
  for(const action of ['diagnose','unload']) {
    assert.equal((await post(action,{provider:'stable'},'https://example.org')).status,403);
    assert.equal((await fetch(origin+'/api/sfx/'+action)).status,404);
  }
  assert.equal(calls.length,0);
  const ready=await post('check',{provider:'stable',model:'medium',keep:true});
  assert.deepEqual(await ready.json(),{ready:true});
  const status=await (await post('status',{})).json();
  assert.ok(status.loaded==='medium'&&Number.isSafeInteger(status.until));
  const stopped=once(app,'close');
  app.close();
  await stopped;
  assert.ok(calls[0].child.killed);
});

test('event batches validate each cue separately with a total duration cap and never use cloud',async()=>{
  const events=[{prompt:'sizzle',seconds:.5,seed:1},{prompt:'pop',seconds:.5,seed:2}];
  const input={provider:'stable',model:'medium',events};
  const {launch,calls}=mock((child,command)=>{
    assert.deepEqual(command,{model:'medium',events});
    child.stdout.write(Buffer.concat([sound,sound]));
    setImmediate(()=>child.emit('close',0));
  });
  const run=createSoundService({env,launch,send:assert.fail});
  for(const patch of [{provider:'elevenlabs'},{count:2},{seconds:.5},{events:[]},{events:Array(5).fill(events[0])},
    {events:[{...events[0],path:'test'}]},{events:[{...events[0],seconds:30},events[1]]},{events:[{seed:-1}]}])
    await assert.rejects(run('events',{...input,...patch},signal()));
  assert.equal(calls.length,0);
  const {type,body}=await run('events',input,signal());
  assert.deepEqual(body,Buffer.concat([sound,sound]));
  assert.equal(type,'application/octet-stream');
  assert.equal(calls.length,1);
  const short=mock(c=>{
    c.stdout.write(Buffer.concat([sound,sound]));setImmediate(()=>c.emit('close',0));
  });
  await assert.rejects(createSoundService({env,launch:short.launch})('events',
    {...input,events:[events[0],{...events[1],seconds:1}]},signal()));
});
