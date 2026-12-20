import test from 'node:test';
import {editProject} from '../web/edit-commands.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {connect,temp} from './mcp-client.mjs';

test('MCP creates, edits, previews and exports shader layers without a provider key',async t=>{
  const {call,raw}=await connect(t,temp());
  const shader='return vec4(r,t,1-t,0);';
  const {id,viewCheck}=await call('create',{name:'Custom',layers:[{name:'Field',motion:'shader',shader}]});
  assert.ok(viewCheck.retention>0);
  assert.deepEqual(viewCheck.warnings,[]);
  const first=(await call('get',{id})).project.layers[0];
  assert.equal(first.count,1);
  assert.equal(first.shader,shader);
  assert.equal(first.life,6);
  assert.equal(first.offset,75);
  assert.equal(first.surface,'shell');
  assert.ok(first.depth>.5);
  const flat=await call('edit',{id,changes:[{index:0,surface:'plane'}]});
  assert.ok(flat.viewCheck.warnings.some(w=>w.code==='flat'));
  assert.deepEqual(flat.viewCheck.planes,[0]);
  const pinned=await call('analyze_quality',{id:flat.id,time:1.521});
  assert.ok(pinned.frames.slice(6).every(f=>f.time===1.521));
  assert.deepEqual(pinned.views.planes,[0]);
  const sweep=await call('analyze_quality',{id:flat.id,detailed:true});
  assert.equal(sweep.frames.length,36);
  assert.ok(sweep.rows.some(r=>r.flags.some(f=>f.code==='flat')));
  const directional=await call('analyze_quality',{id:flat.id,detailed:true,directional:true});
  assert.equal(directional.warnings.some(w=>w.code==='flat'),false);
  assert.deepEqual(directional.frames.map(f=>f.energy),sweep.frames.map(f=>f.energy));
  assert.ok((await raw('analyze_quality',{id,time:0,detailed:true})).isError);
  assert.ok((await raw('analyze_quality',{id,directional:true})).isError);
  assert.equal((await raw('analyze_quality',{id,time:7})).isError,true);
  const short=await call('edit',{id,changes:[{index:0,life:.2}]});
  const angles=await call('preview_multiview',{id:short.id,width:192});
  assert.ok(angles.frames.every(f=>f.time===short.viewCheck.time&&f.time<.2&&f.coverage>.01));
  const polar=await raw('preview',{id,time:.5,pitch:90,size:256});
  assert.equal(polar.content[1].mimeType,'image/png');
  const fail=await raw('edit',{id,changes:[{index:0,shader:'float q = unknown;'}]});
  assert.ok(fail.isError);
  const second=await call('edit',{id,changes:[{index:0,shader:'return vec4(t,0,0,0);'}]});
  assert.notEqual(id,second.id);
  assert.equal((await raw('preview',{id:second.id,size:256,time:1})).content[1].mimeType,'image/png');
  const out=await call('export_ue',{ids:[id,second.id]});
  assert.ok(readFileSync(out.path).includes('kind<18.0'));
  const back=await call('edit',{id,changes:[{index:0,motion:'burst'}]});
  assert.equal((await call('get',{id:back.id})).project.layers[0].shader,undefined);
});

test('Cast returns editable timeline links and the contact event without mutating its impact',async t=>{
  const {call,raw}=await connect(t,temp());
  const impactId='frost-nova';
  const source=await call('get',{id:impactId});
  const result=await call('cast',{element:'frost',distance:300,arc:0,radius:40,charge:.5,speed:400,impactId});
  assert.equal(result.shot.hit,true);
  assert.equal(result.castStatus,'hit');
  assert.equal(result.shot.end,1.15);
  const {project}=await call('get',{id:result.id});
  assert.equal(project.layers.length,source.project.layers.length+5);
  assert.equal(project.layers[2].travel.x,-260);
  assert.deepEqual(source,await call('get',{id:impactId}));
  const missed=await call('cast',{lateral:-90});
  assert.equal(missed.shot.hit,false);
  assert.equal(missed.castStatus,'launch');
  assert.ok((await raw('cast',{radius:0})).isError);
  assert.ok((await raw('cast',{impactId,lateral:80})).isError);
});

test('MCP supports a volume shader without manually configuring a renderer',async t=>{
  const {call}=await connect(t,temp());
  const shader='return vec4(heat,abs(z),density,1);';
  const {id}=await call('create',{name:'Gas',layers:[{name:'Fire',motion:'volume',shader}]});
  const {project}=await call('get',{id});
  assert.equal(project.look.quality,'medium');
  assert.equal(project.layers[0].shader,shader);
  const next=await call('edit',{id,changes:[{index:0,motion:'fountain'}]});
  assert.equal((await call('get',{id:next.id})).project.layers[0].shader,undefined);
});

test('The documented MCP edit renders the example and leaves the preset intact',async t=>{
  const {call}=await connect(t,temp());
  const markdown=readFileSync(new URL('../mcp/README.md',import.meta.url),'utf8');
  const request=JSON.parse(markdown.split('```json')[1].split('```')[0]);
  const before=await call('get',{id:request.id});
  const edited=await call('edit',request);
  const after=await call('get',{id:edited.id});
  assert.equal(after.project.name,request.settings.name);
  for(const {index,color} of request.changes) assert.equal(after.project.layers[index].color,color);
  const sheet=await call('render_sequence',{id:edited.id,times:[.5,1,1.5],width:192});
  assert.deepEqual(sheet.frames.map(frame=>frame.time),[.5,1,1.5]);
  assert.deepEqual(await call('get',{id:request.id}),before);
});

test('Extract a branch to an immutable revision and reuse its id in a composition',async t=>{
  const {call,raw}=await connect(t,temp());
  const original=JSON.parse(readFileSync(new URL('../examples/PulseRelay.tsubunova.json',import.meta.url)));
  const {id}=await call('create',original);
  const a=await call('extract_part',{id,root:1,name:'Branch'});
  const b=await call('extract_part',{id,indices:[4,1],name:'Branch'});
  assert.notEqual(a.id,id);
  assert.equal(a.id,b.id);
  assert.deepEqual(a.indices,[1,4]);
  assert.equal(a.start,.75);
  assert.equal(a.graph.nodes[1].start,.18);
  const next=await call('compose',{parts:[{sourceId:a.id,start:.5}]});
  const {project,graph}=await call('get',{id:next.id});
  assert.equal(project.layers[1].sfx.voice,'electric');
  assert.equal(graph.nodes[1].start,.68);
  assert.equal((await call('get',{id})).graph.nodes[4].start,.93);
  for(const options of [{},{indices:[]},{indices:[1,1]},{root:23},{indices:[0],root:0}])
    assert.ok((await raw('extract_part',{id,...options})).isError);
});

test('MCP respects locks and shifts related layers atomically',async t=>{
  const {call,raw}=await connect(t,temp());
  const p=await call('create',{name:'Two',layers:[
    {name:'Flash',motion:'burst',delay:.2,life:1,group:'A'},
    {name:'Dust',motion:'burst',trigger:0,event:'end',delay:.1,group:'A',locked:true}
  ]});
  const shift={indices:[0,1],seconds:.4};
  for(const args of [{shift},{shift:{indices:[0],seconds:.3}},{changes:[{index:0,life:1.6}]},
    {remove:[0]},{remove:[1]},{changes:[{index:1,locked:false,count:60}]}])
    assert.ok((await raw('edit',{id:p.id,...args})).isError);
  const q=await call('edit',{id:p.id,changes:[{index:1,locked:false}]});
  const r=await call('edit',{id:q.id,shift});
  const {project}=await call('get',{id:r.id});
  assert.deepEqual(project.layers.map(l=>l.delay),[.6,.1]);
  assert.equal(project.layers[0].group,'A');
  assert.ok((await raw('edit',{id:q.id,shift,remove:[0]})).isError);
});

test('MCP accepts partial force objects, clears them and prevents inert physics on unrelated paths',async t=>{
  const {call,raw}=await connect(t,temp());
  const args={name:'Wind',layers:[{name:'Drops',motion:'rain',physics:{windX:50,ground:true}}]};
  const a=await call('create',args);
  const physics={pull:-20,spin:100,sphere:15};
  const b=await call('edit',{id:a.id,changes:[{index:0,physics}]});
  assert.deepEqual((await call('get',{id:b.id})).project.layers[0].physics,physics);
  const c=await call('edit',{id:b.id,changes:[{index:0,physics:null}]});
  assert.equal((await call('get',{id:c.id})).project.layers[0].physics,null);
  const d=await call('edit',{id:b.id,changes:[{index:0,motion:'bolt'}]});
  assert.equal((await call('get',{id:d.id})).project.layers[0].physics,undefined);
  for(const physics of [{range:-3},{ground:'true'},{windX:50000},{password:'unused'}])
    assert.ok((await raw('edit',{id:a.id,changes:[{index:0,physics}]})).isError);
});

test('MCP can preview both ends of a particle fade and clear the authored distances',async t=>{
  const {call,raw}=await connect(t,temp());
  const {id}=await call('create',{name:'Fade test',lod:{start:8,end:28},
    layers:[{name:'Ring',motion:'orbit',turns:1,count:100,size:4,offset:75}]});
  const image=async(effect,distance)=>(await raw('preview',{id:effect,time:1,size:256,distance})).content[1].data;
  const meta=await call('preview',{id,distance:32,size:256,time:1});
  assert.equal(meta.retained,25);
  assert.equal(meta.distance,32);
  const a=await image(id,2);
  assert.notEqual(a,await image(id,32));
  const b=await call('edit',{id,settings:{lod:null}});
  assert.equal(a,await image(b.id,32));
  assert.equal((await raw('preview',{id,distance:-1})).isError,true);
  assert.equal((await raw('edit',{id,settings:{lod:{start:8,end:7}}})).isError,true);
});

test('MCP links return the resolved graph and create independent revisions',async t=>{
  const {call,raw}=await connect(t,temp());
  const id='solar-vortex';
  const before=await call('get',{id});
  const link={parent:0,child:1,event:'cue',cueAt:.75,delay:.05};
  const next=await call('edit',{id,link});
  const source=before.project.layers[0];
  const stamp=+((source.delay??0)+source.life*.75+.05).toFixed(8);
  assert.equal(next.graph.nodes[1].start,stamp);
  assert.deepEqual(next.graph.edges.find(e=>e.child===1),link);
  assert.equal(next.graph.nodes[0].name,source.name);
  const detached=await call('edit',{id:next.id,link:{parent:-1,child:1}});
  assert.equal(detached.graph.nodes[1].start,stamp);
  assert.ok(!detached.graph.edges.some(e=>e.child===1));
  assert.deepEqual(await call('get',{id}),before);
  for(const input of [{link:{child:0,parent:1}},{link:{...link,cueAt:2}},{link:{child:2,parent:-1,event:'end'}},
    {link,settings:{seed:12}},{link:{...link,event:'start'}},{link:{child:23,parent:0}}])
    assert.ok((await raw('edit',{id:next.id,...input})).isError);
});

test('MCP aims a beam, discovers the catalog and exports all three engine targets offline',async t=>{
  const {call,raw}=await connect(t,temp());
  const {parts}=await call('list_parts',{group:'beams',query:'レーザー'});
  assert.equal(parts.length,8);
  const example=await call('compose',{parts:[{id:'prism-cannon'}]});
  const {id}=await call('create',{name:'Ray',duration:2,focus:47,layers:[{name:'Core',motion:'beam',delay:.5}]});
  const {project}=await call('get',{id});
  assert.equal(project.layers[0].count,1);
  assert.equal(project.layers[0].offset,47);
  assert.equal(project.layers[0].life,1.5);
  assert.deepEqual((await call('validate',{project})).warnings,[]);
  const travel={x:-60,y:12,z:0,toX:93,toY:-62,toZ:38,lift:34};
  const pose={x:10,y:0,z:14,rx:0,ry:-7,rz:32,scale:1.2};
  const aimed=await call('edit',{id,changes:[{index:0,shape:'star',travel,pose}]});
  assert.deepEqual((await call('get',{id:aimed.id})).project.layers[0].pose,pose);
  assert.deepEqual((await call('get',{id:aimed.id})).project.layers[0].travel,travel);
  assert.deepEqual(aimed.viewCheck.warnings,[]);
  assert.equal((await raw('preview',{id:aimed.id,size:256,time:1})).content[1].mimeType,'image/png');
  for(const tool of ['export_ue','export_unity','export_godot']) {
    const out=await call(tool,{ids:[aimed.id,example.id]});
    assert.ok(readFileSync(out.path).includes('BeamMesh'),tool);
  }
  for(const patch of [{count:2},{travel:{...travel,lift:1001}}])
    assert.ok((await raw('edit',{id,changes:[{index:0,...patch}]})).isError);
});

test('A motion change uses the same defaults and cleanup as the inspector',async t=>{
  const {call}=await connect(t,temp());
  let {id}=await call('create',{name:'Twin',layers:[{name:'Spark',motion:'drift',shape:'petal',count:8}]});
  for(const motion of ['wave','debris','volume','ice','rock','shader','beam']) {
    const {project:base}=await call('get',{id});
    const changes=[{index:0,motion}];
    const expected=editProject(base,{changes});
    const next=await call('edit',{id,changes});
    assert.deepEqual((await call('get',{id:next.id})).project,expected);
    assert.deepEqual((await call('get',{id})).project,base);
    id=next.id;
  }
});
