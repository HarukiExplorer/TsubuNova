import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {studyIds,factoryProject,studyReplay} from '../web/impact-studies.mjs';
import {skillSample} from '../web/skill-samples.mjs';
import {readShot,prepareShot,shotMoment} from '../web/shot-record.mjs';
import {workspace} from '../lib/workspace.mjs';
import {connect,temp} from './mcp-client.mjs';

test('MCP makes an impact, samples one chosen outcome and saves portable input for the editor',async t=>{
  const dir=temp(),{call,raw}=await connect(t,dir);
  const src=await call('impact',{sample:'thunder-lance',branch:'guard',material:'water',path:'reflect',normal:[-1,0,1]});
  const project=(await call('get',{id:src.id})).project;
  assert.ok(project.skill&&project.layers.length<=24);
  const args={id:src.id,hold:.72,branch:'guard',aim:[170,35,9],camera:{shake:.25,flash:.3,freeze:.05},size:256};
  const res=await raw('replay',args);
  assert.ok(!res.isError,res.content[0].text);
  assert.equal(res.content[1].mimeType,'image/png');
  assert.equal(Buffer.from(res.content[1].data,'base64').readUInt32BE(16),256);
  const info=res.structuredContent;
  assert.deepEqual(info.timeline.map(r=>r.signal),['charge','release','guard']);
  assert.equal(info.preview.signal,'guard');
  assert.equal(info.timeline[1].start,.72);
  assert.match(info.replayId,/^shot-[a-f0-9]{20}$/);
  assert.equal(info.path,join(dir,'exports','TsubuNova-Replay-'+info.sha256.slice(0,20)+'.tsubunova.replay.json'));
  const text=readFileSync(info.path,'utf8');
  const record=readShot(project,text);
  assert.deepEqual(record.camera,args.camera);
  assert.deepEqual(record.aim,args.aim);
  assert.ok(!text.includes('layers')&&!text.includes(project.name));
  const shot=prepareShot(project,record);
  assert.equal(info.preview.sourceTime,shotMoment(shot,info.preview.time).sample.time);
  const again=await call('replay',{id:src.id,replayId:info.replayId,rate:.5,time:.2,size:256});
  assert.equal(again.duration,2*info.duration);
  assert.equal(again.preview.signal,'charge');
  assert.equal(again.replayId,info.replayId);
  const changed=await call('edit',{id:src.id,settings:{name:'Alternate'}});
  const alt=await call('replay',{id:changed.id,record,size:256});
  assert.equal(alt.replayId,info.replayId);
  assert.deepEqual(alt.timeline,info.timeline);
  assert.equal(readdirSync(join(dir,'exports')).length,1);
  writeFileSync(info.path,text+' ');
  assert.ok((await raw('replay',{id:src.id,replayId:info.replayId})).isError);
});

test('rejects unknown input, illegal cancellation and path selection before publishing',async t=>{
  const dir=temp(),ws=workspace(dir),{call,raw}=await connect(t,dir);
  const {id}=await ws.save(skillSample('thunder-lance'));
  for(const args of [{id:'solar-vortex'},{id,time:20},{id,cut:1},{id,hold:30},{id,hold:12,rate:.25},
    {id,aim:[2]},{id,aim:[0,0,2001]},{id,camera:{shake:1}},{id,path:'here.json'},
    {id,replayId:'../shot'},{id,replayId:'shot-'+'0'.repeat(20),hold:.4}])
    assert.ok((await raw('replay',args)).isError,JSON.stringify(args));
  for(const bad of [{},{id,sample:'thunder-lance'},{id,allowTrim:true},{id,normal:[0,0,0]},{id,distance:200}])
    assert.ok((await raw('impact',{material:'metal',...bad})).isError);
  assert.deepEqual(readdirSync(dir),['projects']);
  for(const cut of [0,.15]) {
    const info=await call('replay',{id,hold:.4,cut,size:256});
    assert.deepEqual(info.timeline.map(p=>p.signal),cut?['charge','release','cancel']:['charge','cancel']);
    assert.equal(info.preview.signal,'cancel');
  }
  assert.deepEqual(ws.read(id),skillSample('thunder-lance'));
});

test('dense factory responses require a separate trim choice and keep custom revisions intact',async t=>{
  const dir=temp(),{call,raw}=await connect(t,dir);
  const dense={sample:'echo-ring',material:'water',branch:'guard',path:'chain',residue:'melt'};
  const blocked=await raw('impact',dense);
  assert.equal(blocked.isError,true);
  assert.match(blocked.content[0].text,/omit 2 silent hit/);
  assert.deepEqual(readdirSync(dir),[]);
  const accepted=await call('impact',{...dense,allowTrim:true});
  assert.equal(accepted.trimmed,2);
  const p=workspace(dir).read(accepted.id);
  assert.equal(p.layers.length,24);
  const input={id:accepted.id,branch:'ground',material:'metal',path:'split'};
  assert.ok((await raw('impact',input)).isError);
  assert.deepEqual(workspace(dir).read(accepted.id),p);
});

test('replay keyframes retain editor radians and use the new skill binding at playback',async t=>{
  const dir=temp(),{call,raw}=await connect(t,dir);
  const project=skillSample('thunder-lance');
  project.skill.routes.guard='ground';
  const {id}=await workspace(dir).save(project);
  const record={format:'tsubunova.replay',version:1,hold:.8,branch:'guard',cut:null,aim:[150,22,10],
    keys:[{at:0,aim:[120,0,0],yaw:0,pitch:0,zoom:1},{at:.8,aim:[150,22,10],yaw:.5,pitch:.2,zoom:1.1}]};
  const info=await call('replay',{id,record,size:256,time:.4});
  assert.deepEqual(info.preview.aim,[135,11,5]);
  assert.equal(info.timeline.at(-1).cue,'ground');
  assert.deepEqual(JSON.parse(readFileSync(info.path)),record);
  for(const change of [{keys:[record.keys[1]]},{keys:record.keys.slice().reverse()},{path:'outside'},{version:99}])
    assert.ok((await raw('replay',{id,record:{...record,...change}})).isError);
});

test('MCP lists and opens the same impact examples and camera inputs as Playtest',async t=>{
  const {call,raw}=await connect(t,temp());
  const {skills,showcases}=await call('list');
  assert.equal(skills.length,10);
  assert.deepEqual(showcases.map(s=>s.sample),studyIds);
  for(const sample of ['thunder-lance','../frost-mirror','constructor'])
    assert.ok((await raw('showcase',{sample})).isError);
  const item=showcases.find(s=>s.sample==='frost-mirror');
  assert.equal(item.branch,'guard');
  assert.equal(item.material,'water');
  assert.equal(item.path,'reflect');
  assert.ok(item.name&&item.description);
  const {id,replayId,replay}=await call('showcase',{sample:item.sample});
  const project=(await call('get',{id})).project;
  assert.deepEqual(project,factoryProject(item.sample));
  assert.deepEqual(readShot(project,readFileSync(replay.path,'utf8')),studyReplay(item.sample,project));
  const picture=await call('replay',{id,replayId,size:256});
  assert.equal(picture.replayId,replayId);
  assert.equal(picture.preview.signal,'guard');
});
