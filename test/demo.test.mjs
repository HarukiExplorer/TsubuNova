import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,mkdirSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {verifyDemo} from '../demo/verify.mjs';
import {checkRelease} from '../scripts/check-release.mjs';
import {demoFiles} from '../scripts/build-demo.mjs';
import {destination} from '../demo/deploy.mjs';

const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
const site='https://tsubunova-demo.example.workers.dev';
const input={account:'a'.repeat(32),token:'placeholder',name:'tsubunova-demo',digest:'v1-'+'a'.repeat(64)};
const missing=()=>Response.json({success:false,errors:[{code:10090}]},{status:404});
const ok=result=>Response.json({success:true,result});

test('the demo bundles only published assets and excludes the local server and its controls',async()=>{
  const {files}=checkRelease();
  files.set('web/private.json',Buffer.from('unlisted'));
  files.set('examples/MyEffect.tsubunova.json',Buffer.from('unlisted'));
  const out=await demoFiles(files);
  assert.deepEqual([...out.keys()].sort(),[
    '_headers','LICENSE.txt','SOUND-CREDITS.txt','main.js','card.js','audio.js','movie.js','gas.wgsl','mark.svg','parts.png','materials.png','skills.png','impacts.png',
    'presets.png','foley.wav','index.html','studio.css','tsubunova.wasm','tsubunova-hd.wasm',
    'examples/MoonGarden.views.json',...['AstralBloom','AuroraWeave','EmberCascade','PulseRelay','MoonGarden','AzureHelix','Stone']
      .map(s=>'examples/'+s+'.tsubunova.json')
  ].sort());
  const css=out.get('studio.css').toString();
  assert.doesNotMatch(css,/@import/);
  for(const [,name] of read('web/studio.css').matchAll(/@import "\.\/([\w-]+\.css)"/g))
    assert.ok(css.includes(read('web/'+name).trim()),name);
  const html=out.get('index.html').toString();
  assert.match(html,/src="\/main\.js"/);
  assert.doesNotMatch(html,/<!--\/?local-->|id="(?:provider|quality|mcp|iterations|reference)"/);
  const headers=out.get('_headers').toString();
  assert.match(headers,/script-src 'self' 'wasm-unsafe-eval'/);
  assert.match(headers,/connect-src 'self';/);
  assert.match(headers,/X-TsubuNova-Demo: v1-[a-f0-9]{64}\n$/);
  for(const name of ['main.js','card.js','audio.js','movie.js'])
    assert.doesNotMatch(out.get(name).toString(),/\/api\/|CLOUDFLARE_|api\.cloudflare\.com|127\.0\.0\.1/);
  assert.doesNotMatch(out.get('main.js').toString(),/mix-generate|sfx\/(generate|check|status|settings|clear)|api\.elevenlabs\.io|sfx-credentials|xi-api-key/);
  for(const data of out.values()) assert.ok(data.length>0&&data.length<=25*1024*1024);
  const config=JSON.parse(read('demo/wrangler.json'));
  assert.equal(config.name,input.name);
  assert.equal(config.main,undefined);
  assert.equal(config.workers_dev,true);
  assert.equal(config.preview_urls,false);
  assert.deepEqual(config.assets,{directory:'./public',not_found_handling:'none'});
  files.set('demo/_headers',Buffer.from(headers+'  X-Test: updated\n'));
  const next=await demoFiles(files);
  assert.notEqual(next.get('_headers').toString().trim().split('\n').at(-1),headers.trim().split('\n').at(-1));
});

test('the publish job needs trusted main CI and only the deploy step receives Cloudflare credentials',()=>{
  const workflow=read('.github/workflows/ci.yml');
  const [checks,publish]=workflow.split('\n  deploy-demo:');
  assert.match(checks,/node demo\/check-browser\.mjs/);
  assert.doesNotMatch(checks,/secrets\.CLOUDFLARE_|pull_request_target/);
  assert.match(publish,/if: github\.event_name == 'push' && github\.ref == 'refs\/heads\/main' && github\.repository == 'HarukiExplorer\/tsubunova'/);
  assert.match(publish,/needs: editor/);
  assert.match(publish,/name: cloudflare-demo/);
  const sensitive=publish.split('\n      - ').filter(step=>step.includes('secrets.CLOUDFLARE_'));
  assert.equal(sensitive.length,1);
  assert.match(sensitive[0],/demo\/deploy\.mjs/);
  assert.doesNotMatch(sensitive[0],/npm |uses:/);
});

test('only Cloudflare API lookups receive authentication and existing sites need the public marker',async()=>{
  const request=(service,marker)=>async(url,options)=>{
    assert.equal(options.redirect,'error');
    const base='https://api.cloudflare.com/client/v4/accounts/'+input.account+'/workers/';
    if(url.startsWith(base)) {
      assert.equal(options.headers.Authorization,'Bearer '+input.token);
      if(url===base+'subdomain') return ok({subdomain:'example'});
      assert.equal(url,base+'services/tsubunova-demo');
      return service();
    }
    assert.equal(url,site);
    assert.equal(options.method,'HEAD');
    assert.equal(options.headers,undefined);
    return new Response(null,{headers:marker?{'x-tsubunova-demo':marker}:{}});
  };
  const existing=()=>ok({id:'tsubunova-demo'});
  assert.deepEqual(await destination(input,request(missing)),{url:site,changed:true});
  assert.deepEqual(await destination(input,request(existing,input.digest)),{url:site,changed:false});
  assert.deepEqual(await destination(input,request(existing,'v1-'+'b'.repeat(64))),{url:site,changed:true});
  await assert.rejects(destination(input,request(existing)),/before upload/);
  await assert.rejects(destination(input,request(()=>Response.json({success:false},{status:403}))),/permissions/);
  await assert.rejects(destination(input,async()=>ok({subdomain:'example.invalid'})),/subdomain/);
  await assert.rejects(destination(input,missing),/Register/);
  await assert.rejects(destination({...input,account:'wrong'},async()=>assert.fail()),/ACCOUNT_ID/);
});

test('public verification retries an unavailable sample without reloading completed assets',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'tsubunova-demo-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  mkdirSync(join(dir,'examples'));
  writeFileSync(join(dir,'_headers'),'  X-TsubuNova-Demo: '+input.digest+'\n');
  writeFileSync(join(dir,'index.html'),'hello');
  writeFileSync(join(dir,'card.js'),'render');
  writeFileSync(join(dir,'examples','AzureHelix.tsubunova.json'),'sample');
  const calls=[];
  async function request(url,options) {
    const {origin,pathname}=new URL(url);
    assert.equal(origin,site);
    assert.equal(options.headers,undefined);
    calls.push(pathname);
    if(pathname==='/') return new Response('hello',{headers:{
      'x-tsubunova-demo':input.digest,'content-security-policy':"script-src 'self' 'wasm-unsafe-eval'"
    }});
    if(pathname==='/card.js') return new Response('render');
    if(pathname==='/api/config') return new Response(null,{status:404});
    assert.equal(pathname,'/examples/AzureHelix.tsubunova.json');
    const n=calls.filter(x=>x===pathname).length;
    if(n===1) return new Response(null,{status:404});
    return new Response(n===2?'old data':'sample');
  }
  assert.equal(await verifyDemo(site,dir,{request,delay:0,retries:2}),3);
  assert.equal(calls.length,6);
  assert.equal(calls.at(-1),'/api/config');
  calls.length=0;
  await assert.rejects(verifyDemo(site,dir,{request,delay:0,retries:1}),/AzureHelix/);
  await assert.rejects(verifyDemo(site+'.invalid',dir,{request,retries:0}),/match/);
});
