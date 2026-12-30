import {createSoundService} from './lib/sfx.mjs';
import {version} from './lib/version.mjs';
import {AsyncLocalStorage} from 'node:async_hooks';
import {editorAssets} from './lib/editor-assets.mjs';
import {tr,normalizeLanguage,useLanguageResolver} from './web/i18n.mjs';
import { createServer } from 'node:http';
import { createHash,randomBytes } from 'node:crypto';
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

// Inline scripts on a preview page run by hash. Markup that reaches the page
// later cannot add a script or an event handler. Browsers hash the text after
// newline normalization, so a CRLF checkout needs the same step here.
// From other hosts, only the exact module files in the page's import map load:
// its import targets and the on-demand chunks listed under "integrity".
// The page is the static pixi3d/index.html. Project data never enters it, so
// every hash comes from repository content.
function previewPolicy(html,parentOrigin) {
  const inline=[...html.replace(/\r\n?/g,'\n').matchAll(/<script\b(?![^>]*\ssrc\s*=)([^>]*)>([\s\S]*?)<\/script\b[^>]*>/gi)];
  const hashes=inline.map(m=>"'sha256-"+createHash('sha256').update(m[2]).digest('base64')+"'");
  let modules=[];
  try {
    const map=JSON.parse(inline.find(m=>/\btype\s*=\s*["']?importmap\b/i.test(m[1]))[2]);
    modules=[...new Set([...Object.values(map.imports),...Object.keys(map.integrity??{})])]
      .filter(url=>typeof url==='string'&&/^https:\/\/[A-Za-z0-9.-]+\/[A-Za-z0-9._~@\/+-]*$/.test(url));
  } catch {
    // Without a readable import map no other host is allowed.
  }
  return ["default-src 'self'",
    ["script-src 'self' 'unsafe-eval' 'wasm-unsafe-eval'",...modules,...hashes].join(' '),
    "style-src 'self' 'unsafe-inline'","connect-src 'self'","img-src 'self' data: blob:","worker-src 'self' blob:",
    "object-src 'none'","base-uri 'none'","form-action 'none'",
    `frame-ancestors ${parentOrigin||"'none'"}`].join('; ');
}

// Editor pages keep their script-src untouched; only HTML documents get a
// frame-src for the exact loopback origin serving PixiJS 3D preview pages.
function editorPolicy(frameOrigin) {
  return "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:;"+
    (frameOrigin?` frame-src ${frameOrigin};`:'')+" frame-ancestors 'none'; base-uri 'none'";
}

// PixiJS 3D preview pages use eval for Pixi's shader setup. They are served
// from their own loopback origin, so nothing on a preview page can call the
// editor API or read the editor's browser storage. Each session is framed
// only by the editor origin that created it; other pages and origins cannot.
// Packages stay in memory for a short time under an unguessable path.
function previewHost(ttl=15*60*1000,limit=8) {
  const sessions=new Map();
  let listener,ready;
  function sweep() {
    const now=Date.now();
    for(const [token,entry] of sessions) if(entry.expires<=now) sessions.delete(token);
  }
  function handle(req,res) {
    const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
      'Cross-Origin-Resource-Policy':'same-origin'};
    const stop=status=>{res.writeHead(status,headers);res.end();};
    if(req.headers.host!=='127.0.0.1:'+req.socket.localPort) return stop(403);
    const match=req.method==='GET'&&req.url.split('?')[0].match(/^\/([0-9a-f]{32})\/([A-Za-z0-9._/-]+)$/);
    if(!match) return stop(404);
    sweep();
    const [,token,rel]=match;
    const session=sessions.get(token),file=session?.files.get(rel);
    if(!file) return stop(404);
    const kind=rel.split('.').pop();
    res.writeHead(200,{...headers,'Content-Security-Policy':session.policy,
      'Content-Type':kind==='json'?'application/json; charset=utf-8':['html','mjs','wasm'].includes(kind)?types[kind]:'text/plain; charset=utf-8'});
    res.end(file);
  }
  const start=()=>ready??=new Promise((resolve,reject)=>{
    listener=createServer(handle);
    listener.on('error',error=>{ready=undefined;reject(error);});
    // The editor server keeps the process alive. This listener must not.
    listener.listen(0,'127.0.0.1',()=>{listener.unref();resolve(listener.address().port);});
  });
  return {
    async origin() {
      return 'http://127.0.0.1:'+(await start());
    },
    async open(files,{parentOrigin}={}) {
      const port=await start();
      sweep();
      while(sessions.size>=limit) sessions.delete(sessions.keys().next().value);
      const token=randomBytes(16).toString('hex');
      sessions.set(token,{files,policy:previewPolicy(files.get('index.html').toString(),parentOrigin),expires:Date.now()+ttl});
      return 'http://127.0.0.1:'+port+'/'+token+'/index.html';
    },
    close() {
      sessions.clear();
      listener?.closeAllConnections();
      listener?.close();
      listener=ready=undefined;
    }
  };
}

export function server(store=workspace(),ai=createSettings(),sounds=createSoundService()) {
  let exportsRunning=0;
  const jobs=exportSession();
  const previews=previewHost();
  return createServer((req,res)=>requestLanguage.run(
    normalizeLanguage(req.headers['accept-language']),()=>handle(req,res)))
    .on('close',jobs.close).on('close',previews.close).on('close',()=>sounds.close?.());
  async function handle(req,res) {
    function send(status,body,type='application/json; charset=utf-8',frameOrigin) {
      res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',
        'Content-Security-Policy':editorPolicy(frameOrigin)});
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
        // The editor must open even if the preview listener cannot start. Without a
        // frame-src the export dialog still writes the ZIP. Only the framed preview is missing.
        const frameOrigin=name==='index.html'?await previews.origin().catch(()=>undefined):undefined;
        return send(200,await readFile(new URL('./web/'+name,import.meta.url)),types[name.split('.').pop()],frameOrigin);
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
          const url=await previews.open(files,{parentOrigin:'http://'+host});
          if(signal.aborted) return;
          return send(200,{url});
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
