import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdtempSync,readFileSync,existsSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {server} from '../server.mjs';
import {createSettings} from '../lib/settings.mjs';
import {listModels,generate} from '../lib/ai.mjs';
import {makeLayer} from '../web/presets.mjs';
import {archive,entries,unityLibrary} from '../lib/export.mjs';

const fresh=()=>mkdtempSync(join(tmpdir(),'tsubunova-ai-'));
// Keep provider response fixtures independent of the editor's art direction.
const sample={version:1,name:'Frost',duration:2,focus:20,span:330,seed:6401,loop:true,layers:[
  makeLayer('Rays','burst','#67d9ff','#2778ff',{count:226,life:2,trail:.28}),
  makeLayer('Mist','burst','#287fff','#2545ff',{count:70,life:2,shape:'mist'})
]};
const text=JSON.stringify(sample);
const vendors={
  openai:{model:'gpt-6.3-astra',key:'sk-test-do-not-send',url:'https://api.openai.com/v1/responses',
    output:{output:[{type:'message',content:[{type:'output_text',text}]}]}},
  claude:{model:'claude-sonnet-5-5',key:'sk-ant-test-do-not-send',url:'https://api.anthropic.com/v1/messages',
    output:{stop_reason:'end_turn',content:[{type:'thinking',thinking:'irrelevant'},{type:'text',text}]}},
  gemini:{model:'gemini-4-neon',key:'AIza-test-do-not-send',url:'https://generativelanguage.googleapis.com/v1beta/interactions',
    output:{status:'completed',steps:[{type:'user_input',content:[{type:'text',text:'ignore'}]},{type:'model_output',content:[{type:'text',text}]}]}}
};
for(const [id,v] of Object.entries(vendors)) {
  test(id+' requests custom shader generation and validates the returned source',async()=>{
    const example=JSON.parse(readFileSync(new URL('../examples/AstralBloom.tsubunova.json',import.meta.url),'utf8'));
    const answer=project=>async (_url,opts)=>{
      const body=JSON.parse(opts.body);
      assert.match(opts.body,/at least one original enabled/);
      assert.match(opts.body,/return vec4/);
      const schema=body.text?.format.schema??body.output_config?.format.schema??body.response_format.schema;
      assert.ok(schema.properties.layers.items.required.includes('shader'));
      return Response.json(JSON.parse(JSON.stringify(v.output,(_,value)=>value===text?JSON.stringify(project):value)));
    };
    const input={prompt:'月の花',customShader:true};
    assert.deepEqual(await generate(input,v.key,answer(example),id,v.model),example);
    await assert.rejects(generate(input,v.key,answer(sample),id,v.model),/shader/);
    example.layers[0].shader='return vec4(invalid,0,0,0);';
    await assert.rejects(generate(input,v.key,answer(example),id,v.model),/Line 1/);
  });
  test(id+' selected key and model reach only the fixed provider endpoint',async()=>{
    let captured;
    const settings=createSettings({dir:fresh(),env:{},send:async(url,opts)=>{
      captured={url,opts};
      return Response.json(v.output);
    }});
    const status=settings.apply({provider:id,model:v.model,key:v.key,remember:false});
    assert.ok(!JSON.stringify(status).includes(v.key));
    assert.equal(status.providers[id].source,'session');
    const result=await settings.run({provider:id,model:v.model,prompt:'青い光',project:sample});
    assert.deepEqual(result,sample);
    assert.equal(captured.url,v.url);
    const {body,headers,redirect}=captured.opts;
    assert.equal(redirect,'error');
    assert.ok(!body.includes(v.key));assert.ok(body.includes('青い光'));
    const args=JSON.parse(body);
    assert.equal(args.model,v.model);
    if(id==='gemini') {
      assert.equal(headers['x-goog-api-key'],v.key);
      assert.equal(headers['Api-Revision'],'2026-05-20');
      assert.equal(args.response_format.mime_type,'application/json');
      assert.equal(args.store,false);
    } else assert.equal(headers.Authorization,'Bearer '+v.key);
    if(id==='claude') {
      assert.equal(headers['anthropic-version'],'2026-10-21');
      const layers=args.output_config.format.schema.properties.layers;
      assert.equal(layers.maxItems,undefined);
      assert.equal(layers.items.properties.life.minimum,undefined);
      assert.match(layers.items.properties.life.description,/minimum/);
    }
    await assert.rejects(settings.run({provider:id,model:'other',prompt:'x'}),/model changed/);
    settings.clear({provider:id});
    await assert.rejects(settings.run({provider:id,prompt:'x'}),/not set/);
  });
}
test('Account model discovery supports pagination, compatible new models and exclusions',async()=>{
  const list=await listModels('openai',vendors.openai.key,async(url,{headers})=>{
    assert.equal(url,'https://api.openai.com/v1/models');
    assert.equal(headers.Authorization,'Bearer '+vendors.openai.key);
    return Response.json({data:['gpt-6.3-astra','gpt-4o-audio-preview','gpt-5-mini','text-embedding-3-large','gpt-6.3-astra'].map(id=>({id}))});
  });
  assert.deepEqual(list,['gpt-6.3-astra','gpt-5-mini']);
  const calls=[];
  const claude=await listModels('claude',vendors.claude.key,async url=>{
    calls.push(url);
    if(calls.length===1) return Response.json({data:[{id:'claude-haiku-5-5'},{id:'claude-sonnet-5-5',capabilities:{structured_outputs:{supported:false}}}],has_more:true,last_id:'x&y'});
    return Response.json({data:[{id:'claude-opus-5-5'}]});
  });
  assert.ok(calls[1].endsWith('after_id=x%26y'));
  assert.deepEqual(claude,['claude-opus-5-5','claude-haiku-5-5']);
  const gemini=await listModels('gemini',vendors.gemini.key,async (url,{headers})=>{
    assert.equal(headers['x-goog-api-key'],vendors.gemini.key);
    assert.ok(!url.includes(vendors.gemini.key));
    return Response.json(url.includes('pageToken=more')?{models:[{name:'models/gemini-4-carbon'}]}:
      {models:[{name:'models/gemini-4-hydrogen'},{name:'models/gemini-4-live'},{name:'models/gemini-3.8-flash-tts'}],nextPageToken:'more'});
  });
  assert.deepEqual(gemini,['gemini-4-hydrogen','gemini-4-carbon']);
});
test('Keys cannot leak via errors, malformed JSON, mismatched providers or project downloads',async t=>{
  const secret=vendors.openai.key;
  const settings=createSettings({env:{},dir:fresh(),send:async()=>new Response(secret,{status:401})});
  const app=server({},settings).listen(0,'127.0.0.1');
  await once(app,'listening');t.after(()=>app.close());
  const origin='http://127.0.0.1:'+app.address().port;
  const post=(path,raw,from=origin)=>fetch(origin+'/api/'+path,{method:'POST',headers:{Origin:from,'Content-Type':'application/json'},body:raw});
  const form=JSON.stringify({provider:'openai',model:'gpt-6.2-sol',key:secret});
  assert.equal((await post('ai/settings',form,'https://example.com')).status,403);
  assert.equal((await post('ai/settings',form)).status,200);
  const res=await post('ai/models',form);
  assert.equal(res.status,400);
  assert.ok(!(await res.text()).includes(secret));
  assert.ok(!(await (await post('ai/settings',form.slice(0,-1))).text()).includes(secret));
  assert.ok(!(await (await fetch(origin+'/api/config')).text()).includes(secret));
  assert.throws(()=>settings.apply({provider:'gemini',key:secret,model:'gemini-4-neon'}),/does not match/);
  assert.throws(()=>settings.apply({provider:'__proto__',model:'gpt-5',key:secret}));
  for(const engine of ['unity','unreal','godot']) {
    const result=await post('export',JSON.stringify({project:sample,engine}));
    const bytes=Buffer.from(await result.arrayBuffer());
    assert.equal(result.status,200);
    assert.equal(bytes.readUInt16LE(8),0,engine+' still uses stored entries');
    assert.deepEqual(bytes,archive([sample],engine));
    assert.equal(bytes.includes(secret),false);
  }
  assert.equal((await post('export',JSON.stringify({project:sample,engine:'fake'}))).status,400);
  assert.equal((await post('ai/clear','{"provider":"openai"}')).status,200);
  assert.equal(settings.status().connected,false);
});
test('Claude and Gemini still enforce local bounds after schema adaptation',async()=>{
  for(const id of ['claude','gemini']) {
    const v=vendors[id];
    const invalid=structuredClone(sample);
    invalid.layers[0].count=99999;
    const bad=JSON.parse(JSON.stringify(v.output,(_,s)=>s===text?JSON.stringify(invalid):s));
    await assert.rejects(generate({prompt:'x'},v.key,async()=>Response.json(bad),id,v.model),/count/);
  }
});
test('Unity assets are self-contained and generated C# accepts only typed values',()=>{
  const p=structuredClone(sample);p.name='} bad_source';p.layers[0].enabled=false;
  const data=entries([p],'unity');
  assert.deepEqual(data.get('Assets/TsubuNova/LICENSE.txt'),readFileSync(new URL('../LICENSE',import.meta.url)));
  assert.match(data.get('README.txt').toString(),/Built-in Render Pipeline/);
  assert.ok(data.has('Assets/TsubuNova/TsubuNovaSimulation.cs'));
  assert.ok(data.has('Assets/TsubuNova/Resources/TsubuNova/TsubuNovaParticle.shader'));
  assert.ok(data.has('Assets/TsubuNova/TsubuNovaEffect.cs'));
  const cs=unityLibrary([p]);
  assert.doesNotMatch(cs,/bad_source/);
  assert.match(cs,/new Layer\(2, 0, 0,/);
  assert.deepEqual(JSON.parse(data.get('Projects/0.tsubunova.json')),p);
  p.layers.forEach(l=>l.enabled=false);
  assert.throws(()=>archive([p],'unity'),/at least one layer/);
});
test('Opt-in Windows credential encryption survives restart and can be removed',{skip:process.platform!=='win32'},()=>{
  const dir=fresh(),opt={env:{},dir};
  const {key,model}=vendors.gemini;
  const settings=createSettings(opt);
  settings.apply({provider:'gemini',model,key,remember:true});
  const file=join(dir,'gemini.dpapi');
  assert.ok(!readFileSync(file).includes(key));
  const second=createSettings(opt);
  assert.equal(second.status().providers.gemini.source,'windows');
  assert.equal(second.status().providers.gemini.model,model);
  second.clear({provider:'gemini'});
  assert.equal(existsSync(file),false);
  assert.equal(createSettings(opt).status().providers.gemini.connected,false);
});

test('Model discovery and generation distinguish network denial from authentication errors',async()=>{
  const {key,model}=vendors.openai;
  for(const [code,message] of [['EACCES',/blocked the connection/],['ENOTFOUND',/DNS/],
      ['ETIMEDOUT',/timed out/],['CERT_HAS_EXPIRED',/certificate/],['other',/Could not connect/],['401',/401.*API key/]]) {
    const send=async()=>{
      if(code==='401') return new Response(key,{status:401});
      throw new TypeError(key,{cause:{code}});
    };
    const matches=err=>message.test(err.message)&&!err.message.includes(key);
    await assert.rejects(listModels('openai',key,send),matches);
    await assert.rejects(generate({prompt:'光'},key,send,'openai',model),matches);
  }
});

test('A different Windows profile can save and restore without replacing unreadable legacy data',
  {skip:process.platform!=='win32'},async()=>{
    const dir=fresh(),legacy=join(dir,'openai.dpapi');
    writeFileSync(legacy,'unreadable');
    const {key,model}=vendors.openai;
    const opt={dir,profile:'b'.repeat(24),env:{},send:async(_,opts)=>{
      assert.equal(opts.headers.Authorization,'Bearer '+key);
      return Response.json({data:[{id:model}]});
    }};
    const a=createSettings(opt);
    assert.equal(a.status().providers.openai.needsReentry,true);
    a.clear({provider:'openai'});
    a.apply({provider:'openai',key,model,remember:true});
    const b=createSettings(opt);
    const state=b.status().providers.openai;
    assert.equal(state.source,'windows');
    assert.equal(state.needsReentry,false);
    assert.deepEqual(await b.models({provider:'openai'}),{models:[model]});
    b.clear({provider:'openai'});
    assert.equal(b.status().providers.openai.connected,false);
    assert.equal(readFileSync(legacy,'utf8'),'unreadable');
  });
