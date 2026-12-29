import {createSoundService} from './lib/sfx.mjs';
import {version} from './lib/version.mjs';
import {AsyncLocalStorage} from 'node:async_hooks';
import {editorAssets} from './lib/editor-assets.mjs';
import {tr,normalizeLanguage,useLanguageResolver} from './web/i18n.mjs';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {compareLevels} from './lib/detail-comparison.mjs';
import { checkAngles,inspect,inspectSweep,tune } from './lib/quality.mjs';
import { validate,serializeProject } from './web/project.mjs';
import {exportSession} from './lib/export-session.mjs';
import {exportPackage} from './lib/export.mjs';
import {memoLimit} from './lib/export-memo.mjs';
import { workspace } from './lib/workspace.mjs';
import { createSettings,profileId } from './lib/settings.mjs';

const requestLanguage=new AsyncLocalStorage();
useLanguageResolver(()=>requestLanguage.getStore());
const assets=new Set(editorAssets);
const postRoutes=new Set([
  '/api/sfx/status','/api/sfx/settings','/api/sfx/clear','/api/sfx/events','/api/sfx/diagnose','/api/sfx/unload',
  '/api/sfx/check','/api/sfx/generate',
  '/api/export','/api/pixi3d-preview','/api/export-with-audio','/api/export-cache','/api/update-export',
  '/api/generate','/api/check-angles','/api/detail-levels','/api/inspect','/api/refine','/api/mcp',
  '/api/ai/models','/api/ai/settings','/api/ai/clear'
]);
const types={wav:'audio/wav',png:'image/png',svg:'image/svg+xml',wgsl:'text/plain; charset=utf-8',html:'text/html; charset=utf-8',mjs:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',wasm:'application/wasm'};
export function server(store=workspace(),ai=createSettings(),sounds=createSoundService()) {
  let exportsRunning=0;
  const jobs=exportSession();
  // Short-lived in-memory Pixi3D preview packages for the Preview button.
  const previewSessions=new Map();
  const previewTtl=15*60*1000;
  function sweepPreviews() {
    const now=Date.now();
    for(const [token,entry] of previewSessions) if(entry.expires<=now) previewSessions.delete(token);
  }
  return createServer((req,res)=>requestLanguage.run(
    normalizeLanguage(req.headers['accept-language']),()=>handle(req,res)))
    .on('close',jobs.close).on('close',()=>previewSessions.clear()).on('close',()=>sounds.close?.());
  async function handle(req,res) {
    function send(status,body,type='application/json; charset=utf-8') {
      res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',
        'Content-Security-Policy':"default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'"});
      res.end(typeof body==='object'&&!Buffer.isBuffer(body)?JSON.stringify(body):body);
    }
    const host='127.0.0.1:'+req.socket.localPort;
    if(req.headers.host!==host || (req.headers.origin && req.headers.origin!=='http://'+host))
      return send(403,{error:'Invalid origin'});
    try {
      if(req.method==='GET') {
        if(req.url==='/api/config') return send(200,{...ai.status(),profileId,app:'tsubunova',version});
        const list=req.url.match(/^\/api\/mcp(?:\?offset=(\d{1,7}))?$/);
        if(list) {
          const {saved,totalSaved,nextOffset}=store.list(Number(list[1]||0),12);
          return send(200,{saved,totalSaved,nextOffset});
        }
        const item=req.url.match(/^\/api\/mcp\/(fx-[0-9a-f]{20})$/);
        if(item) return send(200,store.read(item[1]));
        if(['/examples/AuroraWeave.tsubunova.json','/examples/EmberCascade.tsubunova.json','/examples/PulseRelay.tsubunova.json','/examples/Stone.tsubunova.json','/examples/AstralBloom.tsubunova.json','/examples/AzureHelix.tsubunova.json','/examples/MoonGarden.tsubunova.json','/examples/MoonGarden.views.json'].includes(req.url))
          return send(200,await readFile(new URL('.'+req.url,import.meta.url)));
        const previewMatch=req.url.match(/^\/pixi3d-preview\/([0-9a-f]{32})\/([A-Za-z0-9._/-]+)$/);
        if(previewMatch) {
          const [,token,rel]=previewMatch;
          sweepPreviews();
          const session=previewSessions.get(token);
          const file=session&&!rel.includes('..')?session.files.get(rel):null;
          if(!file){res.writeHead(404);return res.end();}
          const type=rel.endsWith('.html')?'text/html; charset=utf-8'
            :rel.endsWith('.mjs')?'text/javascript; charset=utf-8'
            :rel.endsWith('.json')?'application/json; charset=utf-8'
            :rel.endsWith('.wasm')?'application/wasm'
            :'text/plain; charset=utf-8';
          res.writeHead(200,{
            'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',
            'Content-Security-Policy':"default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' https://cdn.jsdelivr.net; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data: blob:; worker-src 'self' blob:; base-uri 'none'"
          });
          return res.end(file);
        }
        const name=req.url==='/'?'index.html':req.url.slice(1);
        if(!assets.has(name)) return send(404,{error:'Not found'});
        return send(200,await readFile(new URL('./web/'+name,import.meta.url)),types[name.split('.').pop()]);
      }
      if(req.method!=='POST'||!postRoutes.has(req.url)) return send(404,{error:'Not found'});
      if(req.headers.origin!=='http://'+host || req.headers['content-type']!=='application/json')
        return send(403,{error:'JSON only'});
      const chunks=[];
      const update=req.url==='/api/update-export';
      const audio=req.url==='/api/export-with-audio';
      const limit=['/api/refine','/api/generate'].includes(req.url)?1300000:audio?8*1024*1024:update?208*1024:65536;
      let size=0;
      for await (const chunk of req) {
        size+=chunk.length;
        if(size>limit) return send(413,{error:tr('server.large')});
        chunks.push(chunk);
      }
      let input;
      try {input=JSON.parse(Buffer.concat(chunks).toString('utf8'));}
      catch {return send(400,{error:tr('server.json')});}
      if(!input||typeof input!=='object'||Array.isArray(input)) return send(400,{error:tr('server.input')});
      if(req.url==='/api/ai/models') return send(200,await ai.models(input));
      if(req.url==='/api/ai/settings') return send(200,ai.apply(input));
      if(req.url==='/api/ai/clear') return send(200,ai.clear(input));
      if(req.url==='/api/mcp') return send(200,{id:(await store.save(input)).id});
      const controller=new AbortController();
      res.on('close',()=>{if(!res.writableEnded) controller.abort();});
      const {signal}=controller;
      if(req.url.startsWith('/api/sfx/')) {
        const {body,type}=await sounds(req.url.slice('/api/sfx/'.length),input,signal);
        return send(200,body,type);
      }
      if(req.url==='/api/detail-levels')
        return send(200,(await compareLevels(validate(input),{image:false,signal})).meta);
      if(req.url==='/api/check-angles') return send(200,await checkAngles(validate(input),{signal}));
      if(req.url==='/api/export-cache') {
        if(!['stats','clear'].includes(input.action)||Object.keys(input).length!==1)
          return send(400,{error:tr('server.input')});
        if(input.action==='clear') {
          if(exportsRunning) return send(429,{error:tr('server.busy')});
          jobs.clear();
        }
        const {bytes=0,entries=0}=jobs.stats()??{};
        return send(200,{bytes,entries,limit:memoLimit});
      }
      if(req.url==='/api/pixi3d-preview') {
        if(Object.keys(input).some(k=>!['engine','project'].includes(k))||(input.engine!==undefined&&input.engine!=='pixi3d')||!input.project)
          return send(400,{error:tr('server.input')});
        if(exportsRunning>=2) return send(429,{error:tr('server.busy')});
        exportsRunning++;
        try {
          const {files}=exportPackage([validate(input.project)],'pixi3d');
          if(signal.aborted) return;
          sweepPreviews();
          while(previewSessions.size>=8) previewSessions.delete(previewSessions.keys().next().value);
          const token=randomBytes(16).toString('hex');
          previewSessions.set(token,{files,expires:Date.now()+previewTtl});
          return send(200,{url:'/pixi3d-preview/'+token+'/index.html'});
        } finally {exportsRunning--;}
      }
      if(req.url==='/api/export'||update||audio) {
        if(audio) {
          // Leave the original project and patch limits intact. Only this
          // loopback route accepts one base64 mix in addition to the metadata.
          const {recordingMix,...metadata}=input;
          if(!['unity','unreal','godot'].includes(input.engine)||!input.project||!input.gameAudio||
             Object.keys(metadata).some(k=>!['engine','project','gameAudio','options','update'].includes(k))||
             Buffer.byteLength(JSON.stringify(metadata))>208*1024||
             recordingMix!==undefined&&(!recordingMix||recordingMix.consent!==true||
               typeof recordingMix.pcm!=='string'||Object.keys(recordingMix).length!==2))
            return send(400,{error:tr('gameAudio.invalidMix')});
        } else if(Object.hasOwn(input,'gameAudio')||Object.hasOwn(input,'recordingMix')) {
          return send(400,{error:tr('server.input')});
        }
        if(update&&(!['unity','unreal','godot'].includes(input.engine)||!input.update?.previous))
          return send(400,{error:tr('identity.invalid')});
        if(exportsRunning>=2) return send(429,{error:tr('server.busy')});
        exportsRunning++;
        try {
          const {body,reused}=await jobs.run(input,signal);
          if(signal.aborted) return;
          res.setHeader('X-TsubuNova-Reused',String(reused));
          return send(200,body,input.engine==='card'?'image/png':'application/zip');
        }
        finally {exportsRunning--;}
      }
      if(req.url==='/api/inspect'||req.url==='/api/refine') {
        const project=validate(input.project);
        const respond=(result,report)=>send(200,{...result,report:report.meta,image:report.image.toString('base64')});
        if(req.url==='/api/inspect'&&input.detailed===true) {
          if(input.tune||input.time!=null) throw Error(tr('quality.capture'));
          return respond({},await inspectSweep(project,{signal,directional:input.directional}));
        }
        const review=await inspect(project,{signal,time:req.url==='/api/inspect'?input.time:undefined});
        if(req.url==='/api/inspect') {
          if(input.tune!==true) return respond({project},review);
          const n=input.maxParticles;
          if(n!==undefined&&(!Number.isInteger(n)||n<1||n>8192)) throw Error(tr('server.budget'));
          const next=tune(project,review.meta,n,input.profile,input.corrections);
          return respond({project:next},await inspect(next,{signal,time:input.profile?review.meta.views.time:undefined}));
        }
        signal.throwIfAborted();
        const result=await ai.run(input,review,signal);
        const same=serializeProject(result.project)===serializeProject(project);
        const checked=same?review:await inspect(result.project,{signal});
        if(checked.meta.summary.coverage<.0005&&review.meta.summary.coverage>.005) throw Error(tr('server.invisible'));
        return respond({...result,finish:same||result.finish},checked);
      }
      return send(200,await ai.run(input,null,signal));
    } catch(e) {
      if(!res.destroyed&&!res.writableEnded) send(400,{error:e.message==='fetch failed'?tr('server.connect'):e.message});
    }
  }
}
if(process.argv[1]===fileURLToPath(import.meta.url)) {
  if(existsSync('.env')) process.loadEnvFile('.env');
  const port=Number(process.env.TSUBUNOVA_PORT||process.env.FLUX_PORT||4317);
  const app=server();
  const open=process.platform==='win32'&&process.argv.includes('--open');
  function show(url) {
    console.log('TsubuNova   '+url);
    if(open) {
      const system=join(process.env.SystemRoot,'System32');
      spawn(join(system,'rundll32.exe'),[join(system,'url.dll')+',FileProtocolHandler',url],
        {windowsHide:true,stdio:'ignore'}).on('error',()=>console.warn('Open the address above in your browser.')).unref();
    }
  }
  app.on('error',async error=>{
    if(open && error.code==='EADDRINUSE') {
      const url='http://127.0.0.1:'+port+'/';
      const r=await fetch(url+'api/config',{redirect:'error',signal:AbortSignal.timeout(1500)}).then(r=>r.json()).catch(()=>null);
      if(typeof r?.connected==='boolean'&&typeof r.model==='string') {
        if(r.app==='tsubunova'&&r.profileId===profileId) return show(url);
        console.error('A different Windows account or an older TsubuNova server is using this port. Stop that server and open TsubuNova.cmd again.');
        process.exitCode=1;
        return;
      }
    }
    console.error(error.message);process.exitCode=1;
  });
  app.listen(port,'127.0.0.1',()=>show('http://127.0.0.1:'+app.address().port+'/'));
}
