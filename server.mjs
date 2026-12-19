import {createSoundService} from './lib/sfx.mjs';
import {version} from './lib/version.mjs';
import {AsyncLocalStorage} from 'node:async_hooks';
import {tr,catalogs,language,normalizeLanguage,useLanguageResolver} from './web/i18n.mjs';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {compareLevels} from './lib/detail-comparison.mjs';
import { checkAngles,inspect,inspectSweep,tune } from './lib/quality.mjs';
import { validate,serializeProject } from './web/project.mjs';
import { Worker } from 'node:worker_threads';
import { workspace } from './lib/workspace.mjs';
import { createSettings,profileId } from './lib/settings.mjs';

const requestLanguage=new AsyncLocalStorage();
useLanguageResolver(()=>requestLanguage.getStore());
const assets=new Set(['edit-commands.mjs','formats.mjs','i18n.mjs',...Object.keys(catalogs).map(code=>'locales/'+code+'.mjs'),'index.html','mark.svg','studio.css','main.mjs','history.mjs','drafts.mjs','inspector.mjs','editing.mjs','detail.mjs','detail-panel.mjs','effect-id.mjs','lighting.mjs','forces.mjs','colliders.mjs','collider-panel.mjs','force-panel.mjs','projects.mjs','card.mjs','card-panel.mjs','bundle.mjs','bundle-panel.mjs','portable-zip.mjs','part-pack.mjs','part-pack-panel.mjs','graph.mjs','node-editor.mjs','shader-panel.mjs','tracks.mjs','effect-graph.mjs','effect-panel.mjs','branch-panel.mjs','views.mjs','sound.mjs','foley.wav','dialogs.mjs','live.mjs','live-panel.mjs','live-session.mjs','renderer.mjs','timing.mjs','curves.mjs','review.mjs','sweep-panel.mjs','volume.mjs','march.mjs','gas.wgsl','icons.mjs','parts.mjs','part-reuse.mjs','variations.mjs','variant-panel.mjs','geometry.mjs','model-import.mjs','action.mjs','action-panel.mjs','audio-worker.mjs','foley.mjs','mix.mjs','tone.mjs','tone-panel.mjs','score.mjs','mixer-panel.mjs','sfx-panel.mjs','takes.mjs','recording.mjs','clip.mjs','clip-panel.mjs','movie.mjs','movie-mux.mjs','movie-worker.mjs','movie-panel.mjs','instances.mjs','model-panel.mjs','texture.mjs','image-import.mjs','recipes.mjs','collections.mjs','patterns.mjs','parts-editor.mjs','part-thumbnails.mjs','part-library.mjs','library-panel.mjs','parts.png','optics.mjs','shader.mjs','materials.mjs','material-panel.mjs','materials.png','mesh.mjs','presets.mjs','presets.png','project.mjs','tsubunova.wasm','tsubunova-hd.wasm']);
const types={wav:'audio/wav',png:'image/png',svg:'image/svg+xml',wgsl:'text/plain; charset=utf-8',html:'text/html; charset=utf-8',mjs:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',wasm:'application/wasm'};
function exportJob(input,signal) {
  const {engine,project,options,update}=Object.hasOwn(input,'project')?input:{project:input};
  return new Promise((resolve,reject)=>{
    signal.throwIfAborted();
    const worker=new Worker(new URL('./lib/export-worker.mjs',import.meta.url),{workerData:{project,engine,options,update,language:language()},execArgv:[]});
    const abort=()=>{worker.terminate();reject(signal.reason);};
    signal.addEventListener('abort',abort,{once:true});
    // Node watch mode can forward dependency notifications on this port
    // before the worker has finished rendering the export.
    worker.on('message',result=>{
      if(result?.type!=='tsubunova:export') return;
      if(result.bytes instanceof Uint8Array)
        resolve(Buffer.from(result.bytes.buffer,result.bytes.byteOffset,result.bytes.byteLength));
      else reject(Error(result.error||tr('server.export')));
    });
    worker.once('error',reject);
    worker.once('exit',()=>{
      signal.removeEventListener('abort',abort);
      reject(Error(tr('server.export')));
    });
  });
}
export function server(store=workspace(),ai=createSettings(),sounds=createSoundService()) {
  let exportsRunning=0;
  return createServer((req,res)=>requestLanguage.run(
    normalizeLanguage(req.headers['accept-language']),()=>handle(req,res)));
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
        const name=req.url==='/'?'index.html':req.url.slice(1);
        if(!assets.has(name)) return send(404,{error:'Not found'});
        return send(200,await readFile(new URL('./web/'+name,import.meta.url)),types[name.split('.').pop()]);
      }
      if(req.method!=='POST' || !['/api/sfx/status','/api/sfx/settings','/api/sfx/clear','/api/sfx/check','/api/sfx/generate','/api/export','/api/update-export','/api/generate','/api/check-angles','/api/detail-levels','/api/inspect','/api/refine','/api/mcp','/api/ai/models','/api/ai/settings','/api/ai/clear'].includes(req.url)) return send(404,{error:'Not found'});
      if(req.headers.origin!=='http://'+host || req.headers['content-type']!=='application/json')
        return send(403,{error:'JSON only'});
      const chunks=[];
      const update=req.url==='/api/update-export';
      const limit=['/api/refine','/api/generate'].includes(req.url)?1300000:update?208*1024:65536;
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
      if(req.url==='/api/mcp') return send(200,{id:store.save(input).id});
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
      if(req.url==='/api/export'||update) {
        if(update&&(!['unity','unreal','godot'].includes(input.engine)||!input.update?.previous))
          return send(400,{error:tr('identity.invalid')});
        if(exportsRunning>=2) return send(429,{error:tr('server.busy')});
        exportsRunning++;
        try {return send(200,await exportJob(input,signal),input.engine==='card'?'image/png':'application/zip');}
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
          const next=tune(project,review.meta,n,input.profile);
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
