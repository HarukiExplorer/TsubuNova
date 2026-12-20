import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdtempSync,readFileSync,renameSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {catalogs,language,normalizeLanguage,setLanguage,tr} from '../web/i18n.mjs';
import {channels,events} from '../web/timing.mjs';
import {presets} from '../web/presets.mjs';
import {paths,shapes,qualityNames,globalLimits,limits,lookLimits,serializeProject,validate} from '../web/project.mjs';
import {workspace,presetIds} from '../lib/workspace.mjs';
import {createSettings} from '../lib/settings.mjs';
import {server} from '../server.mjs';

const languages=['en','ja','zh-CN','ko'];
const temp=t=>{
  const path=mkdtempSync(join(tmpdir(),'tsubunova-i18n-'));
  t.after(()=>rmSync(path,{recursive:true,force:true}));
  return path;
};

test('English is the default. All catalogs have the same keys and substitutions',()=>{
  assert.equal(language(),'en');
  assert.equal(normalizeLanguage('toString'),'en');
  assert.deepEqual(Object.keys(catalogs),languages);
  const variables=s=>[...s.matchAll(/\{(\w+)\}/g)].map(m=>m[1]).sort();
  for(const [code,messages] of Object.entries(catalogs)) {
    assert.deepEqual(Object.keys(messages).sort(),Object.keys(catalogs.en).sort(),code);
    for(const [key,text] of Object.entries(messages)) {
      assert.ok(text.trim(),key);
      assert.deepEqual(variables(text),variables(catalogs.en[key]),code+' '+key);
    }
  }
  assert.equal(tr('main.hide',{name:'{name} $&'}),'Hide {name} $&');
  const html=readFileSync(new URL('../web/index.html',import.meta.url),'utf8');
  assert.match(html,/<html lang="en">/);
  for(const code of languages) assert.ok(html.includes('value="'+code+'" lang="'+code+'"'));
  for(const [,key] of html.matchAll(/data-i18n(?:-[\w-]+)?="([^"]+)"/g)) assert.ok(catalogs.en[key],key);
  for(const group of [paths,shapes,qualityNames,channels,events]) {
    for(const key of Object.values(group)) assert.ok(catalogs.en[key],key);
  }
  for(const group of [limits,globalLimits,lookLimits]) {
    for(const [key] of Object.values(group)) assert.ok(catalogs.en[key],key);
  }
  for(const id of presetIds) assert.ok(catalogs.en['preset.'+id]);
});

test('Switching languages preserves Unicode project contents and legacy MCP revision IDs',async t=>{
  const store=workspace(temp(t));
  const project=structuredClone(presets[0]);
  project.name='光 · 빛 · 星';
  project.layers[0].name='Save';
  const before=serializeProject(project);
  const first=await store.save(project);
  assert.ok(first.path.endsWith('.tsubunova.json'));
  renameSync(first.path,first.path.replace('.tsubunova.json','.flux.json'));
  t.after(()=>setLanguage('en'));
  for(const code of languages) {
    setLanguage(code);
    assert.equal(language(),code);
    assert.equal(serializeProject(store.read(first.id)),before);
    assert.equal((await store.save(project)).id,first.id);
    assert.equal(store.list().totalSaved,1);
    assert.throws(()=>validate({...project,loop:'yes'}),e=>e.message.includes(tr('project.boolean')));
  }
  setLanguage('unknown');
  assert.equal(language(),'en');
});

test('Parallel editor requests isolate language, including provider failures and export workers',async t=>{
  const dir=temp(t);
  const settings=createSettings({dir,env:{},send:async()=>{
    await new Promise(resolve=>setImmediate(resolve));
    return new Response(null,{status:401});
  }});
  const app=server(workspace(dir),settings).listen(0,'127.0.0.1');
  await once(app,'listening');
  t.after(()=>app.close());
  const origin='http://127.0.0.1:'+app.address().port;
  const post=async(code,path,input)=>{
    const response=await fetch(origin+'/api/'+path,{method:'POST',
      headers:{Origin:origin,'Content-Type':'application/json','Accept-Language':code},body:JSON.stringify(input)});
    assert.equal(response.status,400);
    return (await response.json()).error;
  };
  for(const asset of ['i18n.mjs',...languages.map(code=>'locales/'+code+'.mjs')]) {
    const response=await fetch(origin+'/'+asset);
    assert.equal(response.status,200);
    assert.match(response.headers.get('content-type'),/javascript/);
    await response.text();
  }
  assert.equal((await fetch(origin+'/locales/other.mjs')).status,404);
  await Promise.all([...languages,'unknown'].map(async code=>{
    const c=catalogs[normalizeLanguage(code)];
    assert.equal(await post(code,'generate',[]),c['server.input']);
    const message=await post(code,'ai/models',{provider:'openai',key:'mock-test-token'});
    assert.equal(message,c['provider.apiError'].replace('{name}','OpenAI').replace('{status}','401').replace('{tip}',c['api.key']));
  }));
  await Promise.all(['ko','ja'].map(async code=>{
    const error=await post(code,'export',{project:presets[0],engine:'invalid'});
    assert.equal(error,catalogs[code]['render.engine']);
  }));
  assert.equal(language(),'en');
});
