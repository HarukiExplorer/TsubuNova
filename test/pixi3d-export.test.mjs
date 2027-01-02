import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,mkdtempSync,mkdirSync,readFileSync,realpathSync,rmSync,statSync,writeFileSync} from 'node:fs';
import {once} from 'node:events';
import {tmpdir} from 'node:os';
import http from 'node:http';
import {dirname,isAbsolute,join,posix,relative} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import vm from 'node:vm';
import {inflateRawSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {exportPackage,planExport} from '../lib/export.mjs';
import {pixi3dRuntimeFiles} from '../scripts/pixi3d-runtime.mjs';
import {loadPixi3DLibrary,normalizePixi3DLibrary,resolvePixi3DLoaderUrls,untrustedPixi3DLibrary} from '../pixi3d/library.mjs';
import {validate} from '../web/project.mjs';
import {defaultPose,layerSpace} from '../web/pose.mjs';
import {pathPoint} from '../web/timing.mjs';
import {workspace} from '../lib/workspace.mjs';
import {presets} from '../web/presets.mjs';
import {factoryProject,studyIds} from '../web/impact-studies.mjs';
import {skillIds} from '../web/skill-samples.mjs';
import {placedBeamFixture} from './fixtures.mjs';
import {server} from '../server.mjs';
import {connect,temp} from './mcp-client.mjs';
import {createPixi3dDialogChannel} from '../web/dialogs.mjs';

function withCustomShader(src,name) {
  const project=structuredClone(presets[0]);
  project.name=name;
  const shaderLayer={...project.layers[0],name:'Custom surface',motion:'shader',count:1,trail:0,shader:src};
  project.layers=[shaderLayer,...project.layers.filter(l=>l.motion!=='shader')];
  return project;
}

// Parse a ZIP central directory (handles deflate and data descriptors).
function readZip(bytes) {
  let eocd=bytes.length-22;
  while(eocd>=0&&bytes.readUInt32LE(eocd)!==0x06054b50) eocd--;
  assert.ok(eocd>=0,'Missing ZIP end-of-central-directory record');
  const count=bytes.readUInt16LE(eocd+10);
  let offset=bytes.readUInt32LE(eocd+16);
  const out=new Map();
  for(let i=0;i<count;i++) {
    assert.equal(bytes.readUInt32LE(offset),0x02014b50);
    const method=bytes.readUInt16LE(offset+10),packed=bytes.readUInt32LE(offset+20);
    const nameLength=bytes.readUInt16LE(offset+28),extraLength=bytes.readUInt16LE(offset+30),commentLength=bytes.readUInt16LE(offset+32);
    const localOffset=bytes.readUInt32LE(offset+42);
    const name=bytes.toString('utf8',offset+46,offset+46+nameLength);
    const localNameLength=bytes.readUInt16LE(localOffset+26),localExtraLength=bytes.readUInt16LE(localOffset+28);
    const dataStart=localOffset+30+localNameLength+localExtraLength;
    const body=bytes.subarray(dataStart,dataStart+packed);
    out.set(name,method===0?Buffer.from(body):inflateRawSync(body));
    offset+=46+nameLength+extraLength+commentLength;
  }
  return out;
}

test('Pixi3D export packs data, English index.html and a single self-contained runtime/ folder',()=>{
  const clips=[presets[0],withCustomShader('float f=exp(-6*r); return vec4(f, x, t, 0.5);','Custom A')];
  const plan=planExport(clips,'pixi3d');
  assert.equal(plan.engine,'pixi3d');
  assert.match(plan.compatibility.target,/PixiJS 3D/);

  const {files,manifest,summary}=exportPackage(clips,'pixi3d');
  const rootEntries=[...files.keys()].filter(n=>!n.startsWith('runtime/')).sort();
  assert.deepEqual(rootEntries,['LICENSE.txt','README.txt','TsubuNova.manifest.json','TsubuNovaLibrary.json','index.html']);
  assert.ok([...files.keys()].some(n=>n.startsWith('runtime/')));
  assert.ok(!files.has('TsubuNovaRuntime.mjs'));
  // Every relative .mjs import inside the archive must resolve within the archive itself.
  for(const [name,body] of files) {
    if(!name.endsWith('.mjs')) continue;
    for(const m of body.toString().matchAll(/(?:from|import)\s*\(?\s*['"](\.[^'"]+)['"]/g)) {
      const target=posix.normalize(posix.join(posix.dirname(name),m[1]));
      assert.ok(files.has(target),name+' imports missing '+target);
    }
  }
  const html=files.get('index.html').toString();
  assert.match(html,/<html lang="en">/);
  assert.doesNotMatch(html,/[一-鿿]/);
  assert.match(html,/TsubuNovaLibrary\.json/);
  assert.match(html,/importmap/);
  assert.match(html,/\.\/runtime\//);
  assert.equal(manifest.engine,'pixi3d');
  assert.equal(manifest.effects.length,2);
  assert.equal(summary.changesOnly,false);
  for(const [name,bytes] of files)
    if(name!=='TsubuNova.manifest.json')
      assert.equal(manifest.files[name],createHash('sha256').update(bytes).digest('hex'));

  const lib=JSON.parse(files.get('TsubuNovaLibrary.json').toString());
  assert.equal(lib.format,'tsubunova.pixi3d/1');
  assert.equal(lib.effects.length,2);
  assert.equal(lib.surfaceShaders.length,2);
  for(const entry of lib.effects) {
    assert.ok(entry.project.layers.length>0);
    assert.ok(entry.surface<lib.surfaceShaders.length);
  }
  for(const surface of lib.surfaceShaders) {
    assert.match(surface.glsl,/fxSurface/);
    assert.match(surface.wgsl,/fn tnParticleColor/);
    assert.doesNotMatch(surface.wgsl,/\bvec[234]\(/);
  }
});

test('Pixi3D plans slots per effect and packs both sample sets with the same surfaces as separate ZIPs',()=>{
  const groups=[skillIds,studyIds].map(ids=>ids.map(id=>factoryProject(id)));
  const clips=groups.flat();
  const plan=planExport(clips,'pixi3d');
  assert.equal(plan.shaderSlots,5);
  assert.equal(plan.shaderPrograms,48);
  assert.equal(plan.compatibility.skills,clips.length);
  assert.equal(plan.compatibility.playableSkills,0);
  assert.ok(plan.compatibility.volume);
  assert.equal(plan.volumeFrames,0);
  const {files}=exportPackage(clips,'pixi3d');
  const lib=JSON.parse(files.get('TsubuNovaLibrary.json'));
  assert.deepEqual(lib.effects.map(e=>e.id),plan.clips.map(c=>c.effectId));
  assert.ok(![...files.keys()].some(k=>/\.(bytes|obj|wav)$/.test(k)));
  const unpack=lib=>lib.effects.map(({surface,...entry})=>({...entry,shaders:lib.surfaceShaders[surface]}));
  const split=groups.flatMap(g=>unpack(JSON.parse(exportPackage(g,'pixi3d').files.get('TsubuNovaLibrary.json'))));
  assert.deepEqual(unpack(lib),split);
  for(const engine of ['unity','godot','unreal']) {
    for(const fn of [planExport,exportPackage]) assert.throws(()=>fn(clips,engine),/32 distinct shaders/);
  }
});

test('Pixi3D enforces the same library and project limits before planning and packaging',()=>{
  const base=withCustomShader('return vec4(red,green,blue,1);','Test');
  const layer=i=>({...base.layers[0],color:'#'+(0x123400+i).toString(16)});
  const clips=Array.from({length:64},(_,i)=>({...base,effectId:'test-'+i,
    layers:Array.from({length:4},(_,j)=>layer(4*i+j))}));
  const plan=planExport(clips,'pixi3d');
  assert.equal(plan.shaderProgramLimit,256);
  assert.equal(plan.shaderPrograms,256);
  assert.equal(plan.shaderSlots,4);
  assert.equal(exportPackage(clips,'pixi3d').manifest.effects.length,64);
  clips[0].layers.push(layer(256));
  const large=clips.map((p,i)=>({...p,layers:Array.from({length:10},(_,j)=>layer(10*i+j))}));
  const over={...base,layers:Array.from({length:9},(_,i)=>({...layer(i),shader:'return vec4('+i+',0,0,1);'}))};
  for(const fn of [planExport,exportPackage]) {
    assert.throws(()=>fn(clips,'pixi3d'),/256.*1–63 \/ 64/);
    assert.throws(()=>fn(large,'pixi3d'),/256.*1–25 \/ 26–50 \/ 51–64/);
    assert.throws(()=>fn([...clips,base],'pixi3d'),/64 projects/);
    assert.throws(()=>fn([over],'pixi3d'),/8 distinct shaders/);
  }
});

test('Pixi3D data export deduplicates shared surface shaders without aliasing distinct ones',()=>{
  const a=withCustomShader('float f=exp(-6*r); return vec4(f, x, t, 0.5);','Same');
  const b=structuredClone(a);b.name='Same again';
  const c=withCustomShader('float d=x*r+2.; return vec4(d, y, r, 1.0);','Different');
  const {files}=exportPackage([a,b,c],'pixi3d');
  const lib=JSON.parse(files.get('TsubuNovaLibrary.json').toString());
  assert.equal(lib.effects[0].surface,lib.effects[1].surface);
  assert.notEqual(lib.effects[0].surface,lib.effects[2].surface);
  assert.equal(lib.surfaceShaders.length,2);
});

test('Shared library loader resolves index 0 surface and loads JSON over HTTP',async t=>{
  const libData=JSON.parse(exportPackage([presets[0]],'pixi3d').files.get('TsubuNovaLibrary.json').toString());
  // Index 0 must resolve to surfaceShaders[0], not fall through via falsiness.
  const norm=normalizePixi3DLibrary({effects:[{...libData.effects[0],surface:0}],surfaceShaders:[{glsl:'A',wgsl:'B'}]});
  assert.deepEqual(norm.effects[0].surface,{glsl:'A',wgsl:'B'});

  const srv=http.createServer((req,res)=>{
    if(req.url!=='/lib.json') {res.writeHead(404);res.end();return;}
    res.writeHead(200,{'content-type':'application/json'});
    res.end(JSON.stringify(libData));
  });
  srv.listen(0,'127.0.0.1');
  await once(srv,'listening');
  t.after(()=>srv.close());
  const loaded=await loadPixi3DLibrary({libraryUrl:`http://127.0.0.1:${srv.address().port}/lib.json`});
  assert.equal(loaded.effects.length,1);
  assert.equal(loaded.effects[0].effectId,libData.effects[0].effectId);
  assert.ok(loaded.effects[0].surface.wgsl);
  // Both runtime entry points must route libraryUrl through the shared JSON/.mjs loader.
  const offscreenSrc=readFileSync(new URL('../pixi3d/TsubuNovaPixi3D.mjs',import.meta.url),'utf8');
  assert.match(offscreenSrc,/loadPixi3DLibrary\(/);
});

test('Standalone runtime package is self-contained and separate from data exports',()=>{
  const rt=pixi3dRuntimeFiles();
  assert.ok(rt.has('runtime/TsubuNovaPixi3DNative.mjs')&&rt.has('runtime/library.mjs')&&rt.has('index.html'));
  assert.ok(rt.has('TsubuNovaLibrary.json'),'Runtime carries a bundled sample JSON');
  // Offscreen copies 2D canvases (which upload un-premultiplied) -> must ask Pixi to premultiply on upload.
  const offscreenRtSrc=rt.get('runtime/TsubuNovaPixi3D.mjs').toString();
  assert.match(offscreenRtSrc,/alphaMode:\s*'premultiply-alpha-on-upload'/);
  assert.doesNotMatch(offscreenRtSrc,/alphaMode:\s*'premultiplied-alpha'/);
  assert.ok(!rt.has('Projects/0.tsubunova.json'));
  const demoHtml=rt.get('index.html').toString();
  assert.match(demoHtml,/<html lang="en">/);
  assert.doesNotMatch(demoHtml,/[一-鿿]/,'Demo index.html should use English UI labels');
  for(const wasm of ['runtime/web/tsubunova.wasm','runtime/web/tsubunova-hd.wasm'])
    assert.ok(WebAssembly.validate(rt.get(wasm)));
  for(const [name,body] of rt) {
    if(!name.endsWith('.mjs')) continue;
    for(const m of body.toString().matchAll(/(?:from|import)\s*\(?\s*['"](\.[^'"]+)['"]/g)) {
      const targetPath=posix.normalize(posix.join(posix.dirname(name),m[1]));
      assert.ok(rt.has(targetPath),name+' imports missing '+targetPath);
    }
  }
});

test('Pixi3D export and inspection reject patch, quality-level and audio options',()=>{
  for(const fn of [planExport,exportPackage]) {
    for(const update of [{changesOnly:true},{allLevels:true},{previous:{}}])
      assert.throws(()=>fn([presets[0]],'pixi3d',undefined,update),/Pixi3D/);
    assert.throws(()=>fn([presets[0]],'pixi3d',{pipeline:'urp'}),/Pixi3D/);
    assert.throws(()=>fn([presets[0]],'pixi3d',undefined,undefined,{gameAudio:{mode:'stereo'}}),/Pixi3D/);
  }
  const store=workspace(temp());
  assert.throws(()=>store.inspectExport(['solar-vortex'],'pixi3d',{gameAudio:{mode:'stereo'}}),/Pixi3D/);
});

test('HTTP /api/export deflates the complete Pixi3D package without changing any entry',async t=>{
  const app=server({},{}).listen(0,'127.0.0.1');
  await once(app,'listening');t.after(()=>app.close());
  const origin='http://127.0.0.1:'+app.address().port;
  const response=await fetch(origin+'/api/export',{method:'POST',headers:{origin,'content-type':'application/json'},
    body:JSON.stringify({project:presets[0],engine:'pixi3d'})});
  assert.equal(response.status,200);
  const bytes=Buffer.from(await response.arrayBuffer());
  assert.equal(bytes.readUInt16LE(8),8,'Pixi3D uses ZIP DEFLATE');
  const unzipped=readZip(bytes);
  assert.ok(unzipped.has('index.html')&&unzipped.has('TsubuNovaLibrary.json')&&unzipped.has('runtime/TsubuNovaPixi3DNative.mjs'));
  for(const v of ['pixi.min.mjs','pixijs-3d.min.mjs','pixijs-3d-extras.min.mjs','dat.gui.module.mjs'])
    assert.ok(unzipped.has('runtime/vendor/'+v),'Export ZIP includes local vendor module '+v);
  for(const lic of ['PIXIJS-LICENSE.txt','PIXI3D-LICENSE.txt','DATGUI-LICENSE.txt'])
    assert.ok(unzipped.get('runtime/vendor/'+lic)?.length>0,'Export ZIP includes license '+lic);
  assert.equal(unzipped.has('runtime/vendor/PIXJS-LICENSE.txt'),false,'old misspelled license name is not shipped');
  for(const k of unzipped.keys()) assert.ok(!k.includes('/')||k.startsWith('runtime/'),'Unexpected root subfolder: '+k);
  const {files}=exportPackage([presets[0]],'pixi3d');
  assert.deepEqual(unzipped,files);
  assert.ok(bytes.length<[...files.values()].reduce((sum,file)=>sum+file.length,0));
});

// The preview page needs eval for Pixi and runs on its own loopback origin, never on the editor origin.
test('Pixi3D preview pages are served from an isolated loopback origin with hashed inline scripts',async t=>{
  const app=server({},{}).listen(0,'127.0.0.1');
  await once(app,'listening');t.after(()=>app.close());
  const origin='http://127.0.0.1:'+app.address().port;
  const post=body=>fetch(origin+'/api/pixi3d-preview',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(body)});
  const previewRes=await post({engine:'pixi3d',project:presets[0]});
  assert.equal(previewRes.status,200);
  const {url}=await previewRes.json();
  assert.match(url,/^http:\/\/127\.0\.0\.1:\d+\/[0-9a-f]{32}\/index\.html$/);
  const preview=new URL(url),token=preview.pathname.split('/')[1];
  assert.notEqual(preview.origin,origin,'preview pages never share the editor origin');

  const pageRes=await fetch(url);
  assert.equal(pageRes.status,200);
  assert.match(pageRes.headers.get('content-type'),/text\/html/);
  assert.equal(pageRes.headers.get('cross-origin-resource-policy'),'same-origin');
  assert.equal(pageRes.headers.get('referrer-policy'),'no-referrer');
  const html=await pageRes.text();
  assert.match(html,/new GUI\(/);

  // Inline scripts are allowed by hash only, without 'unsafe-inline', and only the editor origin may frame it.
  const csp=pageRes.headers.get('content-security-policy');
  const scriptSrc=csp.split('; ').find(d=>d.startsWith('script-src '));
  assert.doesNotMatch(scriptSrc,/'unsafe-inline'|'unsafe-hashes'|\*/);
  const inline=[...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script\b[^>]*>/gi)].map(m=>m[1]);
  assert.equal(inline.length,2,'import map and module script');
  const hashes=inline.map(text=>"'sha256-"+createHash('sha256').update(text).digest('base64')+"'");
  assert.deepEqual(scriptSrc.match(/'sha256-[^']+'/g),hashes);
  // All modules are local same-origin vendor files, so script-src needs no external host at all.
  const importMap=JSON.parse(inline[0]);
  const modules=[...new Set([...Object.values(importMap.imports),...Object.keys(importMap.integrity)])];
  assert.equal(modules.length,7,'four import targets and three on-demand @pixi/3d chunks');
  for(const mod of modules) assert.match(mod,/^\.\/runtime\/vendor\/[A-Za-z0-9.-]+\.mjs$/);
  assert.deepEqual(scriptSrc.split(' ').filter(source=>source.startsWith('http')),[]);
  assert.deepEqual(scriptSrc.split(' ').slice(0,4),['script-src',"'self'","'unsafe-eval'","'wasm-unsafe-eval'"]);
  for(const directive of ["default-src 'self'","connect-src 'self'","object-src 'none'","base-uri 'none'","form-action 'none'",`frame-ancestors ${origin}`])
    assert.ok(csp.split('; ').includes(directive),'missing '+directive);
  assert.ok(!csp.split('; ').includes("frame-ancestors 'none'"));

  // The editor HTML gets frame-src for exactly that preview origin, with script-src unchanged.
  const editorRes=await fetch(origin+'/');
  assert.equal(editorRes.status,200);
  const editorCsp=editorRes.headers.get('content-security-policy');
  const editorDirectives=editorCsp.split('; ');
  assert.ok(editorDirectives.includes('frame-src '+preview.origin),'editor frame-src allows exact preview origin');
  assert.ok(!editorDirectives.some(d=>d.startsWith('frame-src ')&&d.includes('*')),'no wildcard frame-src');
  assert.ok(editorDirectives.includes("script-src 'self' 'wasm-unsafe-eval'"),'editor script-src unchanged');
  assert.ok(editorDirectives.includes("frame-ancestors 'none'"));

  // ?embed=1 is served on the isolated preview origin, never on the editor origin.
  const embedRes=await fetch(url+'?embed=1');
  assert.equal(embedRes.status,200,'embed query string is allowed on preview HTML URL');

  // The hashes are only safe while the page holds no project text. A project named like a script tag
  // must get the same static page and the same policy.
  const taggedRes=await post({engine:'pixi3d',project:{...structuredClone(presets[0]),name:'<script>alert(1)</script>'}});
  assert.equal(taggedRes.status,200);
  const taggedPage=await fetch((await taggedRes.json()).url);
  assert.equal(taggedPage.headers.get('content-security-policy'),csp);
  assert.equal(await taggedPage.text(),html);
  assert.equal(html,readFileSync(new URL('../pixi3d/index.html',import.meta.url),'utf8'));

  const base=url.slice(0,url.lastIndexOf('/')+1);
  const libRes=await fetch(base+'TsubuNovaLibrary.json');
  assert.equal(libRes.status,200);
  assert.equal((await libRes.json()).effects.length,1);
  const modRes=await fetch(base+'runtime/TsubuNovaPixi3DNative.mjs');
  assert.equal(modRes.status,200);
  assert.match(modRes.headers.get('content-type'),/text\/javascript/);
  const wasmRes=await fetch(base+'runtime/web/tsubunova.wasm');
  assert.equal(wasmRes.status,200);
  assert.equal(wasmRes.headers.get('content-type'),'application/wasm');
  assert.ok((await wasmRes.arrayBuffer()).byteLength>1000);
  for(const v of ['pixi.min.mjs','pixijs-3d.min.mjs','pixijs-3d-meshopt.min.mjs','dat.gui.module.mjs']) {
    const vRes=await fetch(base+'runtime/vendor/'+v);
    assert.equal(vRes.status,200,'local vendor module served: '+v);
    assert.match(vRes.headers.get('content-type'),/text\/javascript/);
    assert.ok((await vRes.arrayBuffer()).byteLength>10000);
  }

  // The editor origin serves no preview files, and the preview origin serves nothing else.
  assert.equal((await fetch(origin+preview.pathname)).status,404);
  assert.equal((await fetch(origin+'/pixi3d-preview/'+token+'/index.html')).status,404);
  assert.equal((await fetch(preview.origin+'/')).status,404);
  assert.equal((await fetch(preview.origin+'/api/config')).status,404);
  assert.equal((await fetch(preview.origin+'/api/pixi3d-preview',{method:'POST',headers:{origin:preview.origin,'content-type':'application/json'},
    body:JSON.stringify({project:presets[0]})})).status,404);
  assert.equal((await fetch(url,{method:'POST'})).status,404);

  // Bad tokens, path traversal, other host names and invalid bodies are rejected.
  assert.equal((await fetch(base+'missing.txt')).status,404);
  assert.equal((await fetch(url.replace(token,'0'.repeat(32)))).status,404);
  assert.notEqual((await fetch(base+'%2e%2e/package.json')).status,200);
  const rebound=http.get({host:'127.0.0.1',port:preview.port,path:preview.pathname,headers:{host:'attacker.example'}});
  const [reboundRes]=await once(rebound,'response');
  reboundRes.resume();
  assert.equal(reboundRes.statusCode,403);
  assert.equal((await fetch(origin+'/api/pixi3d-preview',{method:'POST',headers:{origin,'content-type':'application/json'},body:'{}'})).status,400);
  assert.equal((await post({project:presets[0],extra:1})).status,400);

  // Closing the editor server also takes the preview origin down.
  app.close();
  await once(app,'close');
  await assert.rejects(fetch(url));
});

test('MCP export_pixi3d and plan_export write self-contained packages',async t=>{
  const dir=temp();
  const {call}=await connect(t,dir);
  const planned=await call('plan_export',{engine:'pixi3d',ids:['solar-vortex']});
  assert.equal(planned.engine,'pixi3d');
  const result=await call('export_pixi3d',{ids:['solar-vortex']});
  assert.match(result.path,/TsubuNova-Pixi3D-[a-f0-9]{20}\.zip$/);
  assert.equal(result.effects.length,1);
  const zip=readZip(readFileSync(result.path));
  assert.ok(zip.has('index.html')&&zip.has('TsubuNovaLibrary.json')&&zip.has('runtime/TsubuNovaPixi3DNative.mjs'));
  for(const k of zip.keys()) assert.ok(!k.includes('/')||k.startsWith('runtime/'),'Unexpected root subfolder: '+k);

  const store=workspace(dir),ids=[];
  for(const sample of [...skillIds,...studyIds]) ids.push((await store.save(factoryProject(sample))).id);
  const batch=await call('plan_export',{engine:'pixi3d',ids});
  assert.equal(batch.compatibility.skills,ids.length);
  assert.equal(batch.shaderPrograms,48);
  const library=await call('export_pixi3d',{ids});
  const data=readZip(readFileSync(library.path)).get('TsubuNovaLibrary.json');
  assert.deepEqual(JSON.parse(data).effects.map(e=>e.id),batch.clips.map(c=>c.effectId));
});

function writeFilesToDir(files,dir) {
  for(const [name,body] of files) {
    const file=join(dir,name);
    mkdirSync(dirname(file),{recursive:true});
    writeFileSync(file,body);
  }
}

// Minimal browser Pixi / @pixi/3d stand-ins so extracted runtime modules load in
// Node with their real simulation, loader and buffer code. They live only inside
// the extracted temporary directory, never in the repository.
function writePixiStubs(dir) {
  const pixiDir=join(dir,'node_modules','pixi.js');
  const d3Dir=join(dir,'node_modules','@pixi','3d');
  mkdirSync(pixiDir,{recursive:true});
  mkdirSync(d3Dir,{recursive:true});
  writeFileSync(join(pixiDir,'package.json'),JSON.stringify({name:'pixi.js',type:'module',exports:'./index.mjs'}));
  writeFileSync(join(pixiDir,'index.mjs'),`
export const BufferUsage={VERTEX:1,COPY_DST:2,INDEX:4};
export const buffers=[];
export class Buffer{
  constructor(options={}){this.data=options.data;this.byteLength=this.data?.byteLength??0;this.updates=0;this.destroyed=false;buffers.push(this);}
  update(){this.updates++;}
  destroy(){this.destroyed=true;}
}
export class BufferImageSource{
  constructor(options={}){Object.assign(this,options);}
  update(){}
  destroy(){}
}
export class Texture{
  constructor(options={}){this.source=options.source;}
  destroy(){}
}
export class CanvasSource{
  constructor(options={}){Object.assign(this,options);}
  update(){}
  destroy(){}
}
`);
  writeFileSync(join(d3Dir,'package.json'),JSON.stringify({name:'@pixi/3d',type:'module',exports:'./index.mjs'}));
  writeFileSync(join(d3Dir,'index.mjs'),`
const vec=(init={})=>({x:init.x??0,y:init.y??0,z:init.z??0,set(x=0,y=0,z=0){this.x=x;this.y=y;this.z=z;}});
export class Vector3{constructor(x=0,y=0,z=0){this.x=x;this.y=y;this.z=z;}}
export class Box{constructor(min,max){this.min=min;this.max=max;}}
export class Matrix4{constructor(){this.elements=new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);}}
export class Geometry3D{
  constructor(options={}){Object.assign(this,options);}
  destroy(destroyBuffers=true){
    this.destroyed=true;
    if(destroyBuffers)for(const attr of Object.values(this.attributes??{}))attr.buffer?.destroy?.();
  }
}
export class PlaneGeometry{constructor(options={}){Object.assign(this,options);}}
export class Container3D{
  constructor(options={}){
    this.position=vec(options.position);
    this.scale=vec({x:1,y:1,z:1});
    this.quaternion={x:0,y:0,z:0,w:1};
    this.rotation={x:0,y:0,z:0};
    this.children=[];
    this.parent=null;
    this.visible=true;
    this.renderOrder=0;
    this.worldTransform=new Matrix4();
  }
  addChild(...items){for(const item of items){this.children.push(item);item.parent=this;}}
  removeFromParent(){if(this.parent){this.parent.children=this.parent.children.filter(c=>c!==this);this.parent=null;}}
  getGlobalTransform(out=new Matrix4()){return out;}
  getGlobalPosition(){return {x:this.position.x,y:this.position.y,z:this.position.z};}
}
export class Mesh3D extends Container3D{
  constructor(options={}){super(options);this.material=options.material;this.geometry=options.geometry;}
}
export class BaseMaterial3D{
  constructor(options={}){
    this.state={blend:false,blendMode:'normal',depthTest:false,depthMask:false,culling:false};
    this.textures=options.textures??{};
    this.data={};
    this.alphaMode=options.alphaMode??'blend';
  }
  update(){}
  _toOptions(){return {};}
  destroy(){this.destroyed=true;}
}
`);
}

function fileResponse(rootDir,relPath) {
  const rel=decodeURIComponent(relPath).replaceAll('\\','/').replace(/^\/+/,'');
  const file=join(rootDir,rel);
  if(!rel||rel.split('/').includes('..')||!existsSync(file)||!statSync(file).isFile())
    return new Response('not found',{status:404});
  const type=file.endsWith('.json')?'application/json':file.endsWith('.wasm')?'application/wasm':'text/javascript';
  return new Response(readFileSync(file),{status:200,headers:{'content-type':type}});
}

function stubFetch(t,handler) {
  const original=globalThis.fetch;
  const requests=[];
  const fetchMock=async(input,init)=>{
    const url=typeof input==='string'?input:(input?.href??input?.url);
    requests.push(url);
    const response=await handler(url,init);
    return response??original(input,init);
  };
  globalThis.fetch=fetchMock;
  const restore=()=>{if(globalThis.fetch===fetchMock)globalThis.fetch=original;};
  t.after(restore);
  return {requests,restore};
}

function mockAppView(camPos=[0,2.1,6.8]) {
  const app={
    ticker:{fns:new Set(),add(fn){this.fns.add(fn);},remove(fn){this.fns.delete(fn);}},
    stage:{addChild(){}},
    renderer:{width:1280,height:720,name:'stub'}
  };
  const camera={
    mode:'perspective',fov:50,zoom:1,
    worldTransform:{elements:new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,camPos[0],camPos[1],camPos[2],1])},
    getGlobalTransform(){return this.worldTransform;},
    getGlobalPosition(){return {x:camPos[0],y:camPos[1],z:camPos[2]};}
  };
  const view={root:{addChild(){}},camera,getSize(){return {width:1280,height:720};}};
  return {app,view};
}

async function extractedPixi3D(t,projects=[presets[0]]) {
  const {files}=exportPackage(projects,'pixi3d');
  const dir=mkdtempSync(join(tmpdir(),'tsubunova-pixi3d-test-'));
  writeFilesToDir(files,dir);
  writePixiStubs(dir);
  const runtimes=[];
  t.after(()=>{
    for(const rt of runtimes){try{rt.destroy();}catch{}}
    rmSync(dir,{recursive:true,force:true});
  });
  const nativeUrl=pathToFileURL(join(dir,'runtime','TsubuNovaPixi3DNative.mjs')).href;
  const quadUrl=pathToFileURL(join(dir,'runtime','TsubuNovaPixi3D.mjs')).href;
  const nativeMod=await import(nativeUrl);
  const quadMod=await import(quadUrl);
  const track=rt=>{runtimes.push(rt);return rt;};
  return {dir,files,nativeMod,quadMod,track};
}

test('Both Pixi3D runtimes resolve IDs before display names regardless of library order',async t=>{
  const projects=[{...presets[0],name:'spark',effectId:'fire'},{...presets[1],name:'Ice',effectId:'spark'}];
  const {dir,nativeMod,quadMod,track}=await extractedPixi3D(t,projects);
  const prefix='https://fx.example/';
  stubFetch(t,url=>url.startsWith(prefix)?fileResponse(dir,url.slice(prefix.length)):null);
  const {app,view}=mockAppView();
  for(const load of [nativeMod.loadTsubuNovaPixi3DNative,quadMod.loadTsubuNovaPixi3D]) {
    const rt=track(await load(app,view,{libraryUrl:prefix+'TsubuNovaLibrary.json',wasmBaseUrl:prefix+'runtime/web/'}));
    const ice=rt.find(1);
    assert.equal(ice.id,'spark');
    assert.equal(rt.find('spark'),ice);
    assert.equal(rt.find('Ice'),ice);
    assert.equal(rt.find(ice),ice);
    assert.equal(rt.find('unknown'),undefined);
    rt.effects.reverse();
    assert.equal(rt.find('spark'),ice);
    assert.equal(rt.find(0),ice);
    // Host libraries can supply separate id and effectId fields.
    ice.effectId='fire';
    assert.equal(rt.find('fire').id,'fire');
    ice.effectId='frost';
    assert.equal(rt.find('frost'),ice);
  }
});

test('Preview bounds follow transformed layers and curved paths without moving the project',async t=>{
  const {dir}=await extractedPixi3D(t);
  const {previewBounds}=await import(pathToFileURL(join(dir,'runtime/framing.mjs')));
  const stone=JSON.parse(readFileSync(new URL('../examples/Stone.tsubunova.json',import.meta.url)));
  const original=previewBounds(stone);
  const moved=structuredClone(stone);
  moved.layers[0].pose={...defaultPose,x:300,y:-70,z:10,scale:2};
  moved.layers[0].offset=25;
  moved.layers.push({...stone.layers[0],enabled:false,offset:-480});
  const snapshot=structuredClone(moved);
  const {center,radius}=previewBounds(validate(moved));
  assert.deepEqual(center,[300,-70,35]);
  assert.equal(radius,original.radius*2);
  assert.deepEqual(moved,snapshot);
  const rock=moved.layers[0];
  Object.assign(rock,{radius:150,gravity:-160,pose:{...rock.pose,ry:36}});
  const flight=previewBounds(validate(moved)),rockSpace=layerSpace(rock);
  for(const t of [0,.25,.5,.75,1]) {
    const point=rockSpace.world([150*(1-t),0,80*rock.life**2*t*(1-t)]);
    assert.ok(Math.hypot(...point.map((v,i)=>v-flight.center[i]))<flight.radius);
  }
  const project=placedBeamFixture(),beam=project.layers[0];
  const arc=previewBounds(project);
  const space=layerSpace(beam);
  for(let i=0;i<=40;i++) {
    const point=space.world(pathPoint(beam.travel,i/40));
    assert.ok(Math.hypot(...point.map((v,j)=>v-arc.center[j]))<arc.radius);
  }
  const empty=previewBounds({...stone,layers:[moved.layers[1]]});
  assert.deepEqual(empty.center,[0,0,stone.focus]);
  assert.ok(empty.radius>0);
});

test('URL library parameters load validated JSON only and never import modules without trusted opt-in',async t=>{
  const libData=JSON.parse(exportPackage([presets[0]],'pixi3d').files.get('TsubuNovaLibrary.json').toString());
  const dir=mkdtempSync(join(tmpdir(),'tsubunova-lib-test-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const legacyFile=join(dir,'legacy.mjs');
  writeFileSync(legacyFile,`globalThis.__tsubuLegacyModuleExecuted=true;export default {effects:[{id:'legacy',project:{layers:[]}}]};`);
  const legacyUrl=pathToFileURL(legacyFile).href;

  const {requests}=stubFetch(t,url=>{
    if(url==='https://fx.example/code.mjs')
      return new Response(`globalThis.__tsubuUrlModuleExecuted=true;export default {effects:[]};`,{status:200,headers:{'content-type':'text/javascript'}});
    if(url==='https://fx.example/json-at-mjs.mjs')
      return new Response(JSON.stringify(libData),{status:200,headers:{'content-type':'application/json'}});
    if(url==='https://fx.example/no-extension')
      return new Response(JSON.stringify(libData),{status:200,headers:{'content-type':'application/json'}});
    if(url==='https://fx.example/invalid-json') return new Response('<script>alert(1)</script>',{status:200});
    if(url==='https://fx.example/bad-shape.json')
      return new Response(JSON.stringify({effects:[{id:'missing-project'}]}),{status:200});
    return null;
  });

  await assert.rejects(loadPixi3DLibrary({libraryUrl:'https://fx.example/code.mjs'}),/valid JSON/);
  assert.equal(globalThis.__tsubuUrlModuleExecuted,undefined);
  assert.equal(requests.filter(u=>u==='https://fx.example/code.mjs').length,1,'module URL was only fetched, not imported');

  // Even when a URL ends in .mjs or has no extension, default loading is fetch + JSON.
  const fromMjsPath=await loadPixi3DLibrary({libraryUrl:'https://fx.example/json-at-mjs.mjs'});
  assert.equal(fromMjsPath.effects.length,libData.effects.length);
  const fromExtensionless=await loadPixi3DLibrary({libraryUrl:'https://fx.example/no-extension'});
  assert.equal(fromExtensionless.effects.length,libData.effects.length);

  await assert.rejects(loadPixi3DLibrary({libraryUrl:'https://fx.example/invalid-json'}),/valid JSON/);
  await assert.rejects(loadPixi3DLibrary({libraryUrl:'https://fx.example/bad-shape.json'}),/project\.layers/);
  await assert.rejects(loadPixi3DLibrary({libraryUrl:'javascript:globalThis.__tsubuUrlModuleExecuted=1'}),/protocol/);
  assert.equal(globalThis.__tsubuUrlModuleExecuted,undefined);

  // Local .mjs modules are also untouched by default and work with explicit trusted config.
  await assert.rejects(loadPixi3DLibrary({libraryUrl:legacyUrl}));
  assert.equal(globalThis.__tsubuLegacyModuleExecuted,undefined);
  try {
    const legacy=await loadPixi3DLibrary({libraryUrl:legacyUrl,allowModuleLibrary:true});
    assert.equal(legacy.effects[0].id,'legacy');
    assert.equal(globalThis.__tsubuLegacyModuleExecuted,true);
  } finally {
    delete globalThis.__tsubuLegacyModuleExecuted;
    delete globalThis.__tsubuUrlModuleExecuted;
  }
});

// A library the page did not ship (for example ?library=) is cut down to what the project validator accepts.
function hostileLibrary(libData) {
  const hostile=structuredClone(libData);
  Object.assign(hostile.effects[0],{name:'<img src onerror=alert(1)>',id:'"><svg onload=alert(1)>',
    sound:'https://evil.example/ping.wav',surface:{glsl:'#error hostile',wgsl:'hostile'},extra:{nested:true}});
  hostile.surfaceShaders=[{glsl:'#error hostile',wgsl:'hostile'}];
  return hostile;
}

test('Untrusted libraries keep only validated project data',async t=>{
  const libData=JSON.parse(exportPackage([presets[0]],'pixi3d').files.get('TsubuNovaLibrary.json').toString());
  const hostile=hostileLibrary(libData);

  const safe=untrustedPixi3DLibrary(structuredClone(hostile),validate);
  assert.deepEqual(Object.keys(safe.effects[0]).sort(),['duration','effectId','id','name','project']);
  assert.equal(safe.effects[0].name,presets[0].name,'the label comes from the checked project');
  assert.equal(safe.effects[0].id,libData.effects[0].effectId);
  assert.equal(safe.effects[0].effectId,libData.effects[0].effectId);
  assert.deepEqual(safe.effects[0].project,libData.effects[0].project,'a valid exported project is unchanged');
  assert.deepEqual(safe.surfaceShaders,[]);

  // IDs outside the effect ID grammar are replaced. A pinned project ID is used when the row has none.
  const badIds=structuredClone(hostile);
  badIds.effects[0].effectId='Bad ID';
  assert.equal(untrustedPixi3DLibrary(structuredClone(badIds),validate).effects[0].id,'fx-0');
  badIds.effects[0].project.effectId='pinned-id';
  assert.equal(untrustedPixi3DLibrary(structuredClone(badIds),validate).effects[0].id,'pinned-id');

  // Anything the editor would refuse as a project is refused here, with the entry named.
  for(const change of [p=>{p.name='x'.repeat(49);},p=>{p.onload='alert(1)';},p=>{p.layers[0].count=1e9;},p=>{p.layers=[];},p=>{p.duration='6';}]) {
    const invalid=structuredClone(libData);
    change(invalid.effects[0].project);
    assert.throws(()=>untrustedPixi3DLibrary(invalid,validate),/effect at index 0 is not a valid project/);
  }
  assert.throws(()=>untrustedPixi3DLibrary(structuredClone(libData)),/project validator/);
  assert.throws(()=>untrustedPixi3DLibrary({effects:'nope'},validate),/effects array/);

  const {requests}=stubFetch(t,url=>{
    if(url==='https://fx.example/hostile.json')
      return new Response(JSON.stringify(hostile),{status:200,headers:{'content-type':'application/json'}});
    if(url==='https://fx.example/code.mjs')
      return new Response(`globalThis.__tsubuUrlModuleExecuted=true;export default {effects:[]};`,{status:200,headers:{'content-type':'text/javascript'}});
    return null;
  });
  const untrusted={untrustedLibrary:true,validateProject:validate};
  const loaded=await loadPixi3DLibrary({libraryUrl:'https://fx.example/hostile.json',...untrusted});
  assert.deepEqual(loaded,safe);
  assert.deepEqual(await loadPixi3DLibrary({library:structuredClone(hostile),...untrusted}),safe,'library objects can be loaded as untrusted too');
  // The trusted path is unchanged and keeps what the library says.
  const trusted=await loadPixi3DLibrary({libraryUrl:'https://fx.example/hostile.json'});
  assert.equal(trusted.effects[0].name,'<img src onerror=alert(1)>');
  assert.equal(trusted.effects[0].sound,'https://evil.example/ping.wav');

  // Without the validator nothing is fetched. A module is never imported for untrusted data.
  const before=requests.length;
  await assert.rejects(loadPixi3DLibrary({libraryUrl:'https://fx.example/hostile.json',untrustedLibrary:true}),/project validator/);
  assert.equal(requests.length,before);
  try {
    await assert.rejects(loadPixi3DLibrary({libraryUrl:'https://fx.example/code.mjs',allowModuleLibrary:true,...untrusted}),/valid JSON/);
    assert.equal(globalThis.__tsubuUrlModuleExecuted,undefined);
  } finally {
    delete globalThis.__tsubuUrlModuleExecuted;
  }
});

test('Every preset and example library passes the untrusted loader unchanged',()=>{
  const examples=['AuroraWeave','EmberCascade','PulseRelay','Stone','AstralBloom','AzureHelix','MoonGarden']
    .map(name=>JSON.parse(readFileSync(new URL(`../examples/${name}.tsubunova.json`,import.meta.url),'utf8')));
  const libData=JSON.parse(exportPackage([...presets,...examples],'pixi3d').files.get('TsubuNovaLibrary.json').toString());
  const safe=untrustedPixi3DLibrary(structuredClone(libData),validate);
  assert.equal(safe.effects.length,presets.length+examples.length);
  safe.effects.forEach((entry,i)=>{
    assert.deepEqual(entry.project,libData.effects[i].project);
    assert.equal(entry.id,libData.effects[i].id);
    assert.equal(entry.name,libData.effects[i].name);
  });
});

test('Runtime loaders render an untrusted library from its validated project only',async t=>{
  const {dir,files,nativeMod,quadMod,track}=await extractedPixi3D(t);
  const libData=JSON.parse(files.get('TsubuNovaLibrary.json').toString());
  const invalid=structuredClone(libData);
  invalid.effects[0].project.layers[0].count=1e9;
  stubFetch(t,url=>{
    const prefix='https://fx.example/';
    const json=data=>new Response(JSON.stringify(data),{status:200,headers:{'content-type':'application/json'}});
    if(url===prefix+'hostile.json') return json(hostileLibrary(libData));
    if(url===prefix+'invalid.json') return json(invalid);
    return url.startsWith(prefix)?fileResponse(dir,url.slice(prefix.length)):null;
  });
  const {app,view}=mockAppView();
  const options={libraryUrl:'https://fx.example/hostile.json',wasmBaseUrl:'https://fx.example/runtime/web/',untrustedLibrary:true};

  const rt=track(await nativeMod.loadTsubuNovaPixi3DNative(app,view,options));
  assert.deepEqual(rt.list().map(it=>[it.id,it.name]),[[libData.effects[0].effectId,presets[0].name]]);
  const inst=rt.spawn(rt.list()[0].id,{soundAutoplay:false});
  assert.equal(inst.name,presets[0].name);
  assert.equal(inst.soundUrl,null,'sound links in the library are ignored');
  // Surface shaders are rebuilt from the project and match what the export precompiled.
  assert.deepEqual(inst.surface,libData.surfaceShaders[libData.effects[0].surface]);
  assert.ok(Math.max(inst.solid._active,inst.under._active,inst.over._active)>0,'the validated project still renders');

  const quad=track(await quadMod.loadTsubuNovaPixi3D(app,view,options));
  assert.deepEqual(quad.list().map(it=>[it.id,it.name]),[[libData.effects[0].effectId,presets[0].name]]);

  for(const load of [nativeMod.loadTsubuNovaPixi3DNative,quadMod.loadTsubuNovaPixi3D])
    await assert.rejects(load(app,view,{...options,libraryUrl:'https://fx.example/invalid.json'}),/effect at index 0 is not a valid project/);
});

// Execute the exported demo's real module script with browser globals mocked.
async function runDemoPage(html,{search='',hostConfig,webgpuAvailable=true,failWebGpuInit=false,ancestorOrigin,noAncestorOrigins=false,
  pageOrigin='https://demo.example',failInitialLoad=false,failLoad=()=>false,earlyMessage,bounds,
  items=[{id:'fx0',name:'FX0',duration:2},{id:'fx1',name:'FX1',duration:3}]}={}) {
  const code=html.match(/<script type="module">([\s\S]*?)<\/script>/)[1]
    .replace(/^\s*import\s+[^\n]*from\s+'[^']+';\s*$/gm,'')
    .replace(/\bimport\(/g,'__dynamicImport(');
  const location=Object.assign(new URL(pageOrigin+'/index.html'+search),ancestorOrigin&&!noAncestorOrigins?{ancestorOrigins:[ancestorOrigin]}:{});
  const listeners=new Map(),parentMessages=[];
  const parentWindow={postMessage:(msg,origin)=>parentMessages.push([msg,origin])};
  const elements=new Map();
  const element=id=>{
    if(!elements.has(id)) elements.set(id,{id,value:'',checked:false,textContent:''});
    return elements.get(id);
  };
  const guis=[];
  // Keep labels safe even for hosts using an unmodified dat.GUI 0.7.9.
  const htmlSinks=[];
  class MockController{
    constructor(object,property,args){
      this.object=object;this.property=property;this.args=args;this.value=object[property];
      htmlSinks.push(property);
      const choices=args[0]&&typeof args[0]==='object'?Object.entries(args[0]):[];
      this.optionElements=choices.map(([key,value])=>{htmlSinks.push(key);return {value,textContent:key};});
      this.domElement={style:{},querySelectorAll:selector=>selector==='option'?this.optionElements:[]};
    }
    name(n){this.label=n;htmlSinks.push(n);return this;}
    onChange(fn){this.__onChange=fn;return this;}
    listen(){this.listening=true;return this;}
    setValue(v){this.object[this.property]=v;this.value=v;this.__onChange?.(v);this.updateDisplay();}
    updateDisplay(){this.value=this.object[this.property];return this;}
  }
  class MockGUI{
    constructor(opts={}){this.options=opts;this.controllers=[];this.domElement={style:{}};guis.push(this);}
    add(obj,prop,...args){const c=new MockController(obj,prop,args);this.controllers.push(c);return c;}
  }
  const dynamicImports=[];
  const loaderCalls=[];
  const errors=[];
  const apps=[];
  const bodyClasses=new Set();
  let clock=1000;
  const advanceTime=ms=>{clock+=ms;};
  const makeFakeRuntime=app=>{
    let destroyed=false;
    return {
      app,get destroyed(){return destroyed;},
      destroy(){destroyed=true;},
      list:()=>items,
      spawn:(id,opts)=>({id,runtimeApp:app,bounds:opts?.autoFrame?bounds:null,duration:2,time:0,playing:opts?.autoPlay??true,destroyed:false,destroy(){this.destroyed=true;},plays:0,pause(){this.playing=false;},seek(t){this.time=t;},play(){this.plays++;this.playing=true;}})
    };
  };
  const sandbox={
    location,navigator:webgpuAvailable?{gpu:{requestAdapter:async()=>({})}}:{},
    performance:{now:()=>clock},advanceTime,
    URL,URLSearchParams,Promise,Number,Math,
    console:{error:(...a)=>errors.push(a.map(String).join(' ')),warn(){},log(){}},
    addEventListener(type,fn){
      if(!listeners.has(type)) listeners.set(type,[]);
      listeners.get(type).push(fn);
      // Reaches the page before its first scene is ready.
      if(type==='message'&&earlyMessage) fn({source:parentWindow,...earlyMessage});
    },
    removeEventListener(){},setInterval:()=>0,clearInterval(){},innerWidth:1280,innerHeight:720,
    GUI:MockGUI,
    document:{
      baseURI:location.href,activeElement:null,
      getElementById:element,
      createElement:tag=>({tagName:tag,value:'',textContent:'',remove(){this.removed=true;}}),
      body:{appended:[],classList:{add(c){bodyClasses.add(c);},remove(c){bodyClasses.delete(c);}},appendChild(c){this.appended.push(c);c.removed=false;}}
    },
    Application:class{
      constructor(){
        this.ticker={fns:new Set(),add(fn){this.fns.add(fn);},remove(fn){this.fns.delete(fn);}};
        this.stage={addChild(){}};this.destroyed=false;apps.push(this);
      }
      async init(opts){
        this.initOptions=opts;
        if(failWebGpuInit&&opts.preference==='webgpu') throw new Error('no webgpu adapter at init');
        this.canvas={remove(){this.removed=true;}};
        this.renderer={name:opts.preference==='webgpu'?'webgpu':'webgl'};
      }
      destroy(){this.destroyed=true;}
    },
    View3D:class{
      constructor(){this.camera={position:{set(x,y,z){Object.assign(this,{x,y,z});}},lookAt(){}};this.root={addChild(){},children:[]};this.passes=[];}
      setSize(){}
    },
    Mesh3D:class{constructor(){this.position={set(){}};this.rotation={x:0};this.visible=true;}},
    PlaneGeometry:class{},CubeGeometry:class{},Material3D:class{},FlatMaterial:class{},
    BaseMaterial3D:class{
      constructor(opts={}){this.options=opts;this.state={};this.data={};}
      destroy(){}
    },
    DirectionalLight:class{constructor(){this.position={set(){}};}},AmbientLight:class{},
    OrbitCamera:class{constructor({view}){view.orbit=this;this.autoRotate=false;this.target={x:0,y:0,z:0};this.minDistance=0;this.maxDistance=0;}update(){}},
    BloomEffect:class{},
    __dynamicImport:async specifier=>{
      dynamicImports.push(specifier);
      if(specifier.endsWith('TsubuNovaNativeMaterials.mjs'))
        return {nativeTemplate:{bindGroups:[],gpu:'',gl:{vertex:'',fragment:''}}};
      return {
        loadTsubuNovaPixi3DNative:async(app,_view,opts)=>{
          loaderCalls.push({kind:'native',opts,app});
          if(failInitialLoad) throw new Error('WASM fetch failed '+('x'.repeat(400)));
          if(failLoad(app)) throw new Error('library fetch failed');
          return makeFakeRuntime(app);
        },
        loadTsubuNovaPixi3D:async(app,_view,opts)=>{loaderCalls.push({kind:'quad',opts,app});return makeFakeRuntime(app);}
      };
    }
  };
  if(webgpuAvailable===false) delete sandbox.navigator.gpu;
  if(hostConfig) sandbox.tsubunovaPixi3D=hostConfig;
  sandbox.window=sandbox;
  sandbox.self=sandbox;
  sandbox.parent=(ancestorOrigin||noAncestorOrigins)?parentWindow:sandbox;
  sandbox.top=(ancestorOrigin||noAncestorOrigins)?parentWindow:sandbox;
  const context=vm.createContext(sandbox);
  vm.runInContext(code,context);
  for(let i=0;i<300&&!sandbox.tsubunova?.controls&&errors.length===0;i++)
    await new Promise(resolve=>setTimeout(resolve,5));
  if(errors.length||failInitialLoad) await new Promise(resolve=>setTimeout(resolve,20));
  const ctrl=prop=>guis[0]?.controllers.find(c=>c.property===prop);
  return {sandbox,dynamicImports,loaderCalls,errors,elements,apps,get gui(){return guis[0];},ctrl,htmlSinks,advanceTime,clock:()=>clock,parentMessages,bodyClasses,
    emitMessage:event=>Promise.all((listeners.get('message')??[]).map(fn=>fn(event))),
    emit:(type,event)=>{for(const fn of listeners.get(type)??[]) fn(event);}};
}

test('Demo resets around the whole effect and keeps the view and playhead across renderer switches',async()=>{
  const html=exportPackage([presets[0]],'pixi3d').files.get('index.html').toString();
  const page=await runDemoPage(html,{bounds:{center:[300,-150,75],radius:80}});
  const demo=page.sandbox.tsubunova;
  const target=()=>Object.values(demo.view.orbit.target);
  const position=()=>['x','y','z'].map(axis=>demo.view.camera.position[axis]);
  assert.deepEqual(target(),[3,.75,-1.5]);
  const start=position();
  demo.controls.seekFraction(.5);
  demo.view.camera.position.set(5,2,4);
  demo.view.orbit.target.x=4;
  await demo.controls.setMode('offscreen');
  await demo.controls.setGpu('webgl');
  assert.deepEqual(position(),[5,2,4]);
  assert.deepEqual(target(),[4,.75,-1.5]);
  assert.equal(demo.instances[0].time,1);
  assert.equal(demo.instances[0].playing,false);
  demo.controls.fitCamera();
  assert.deepEqual(position(),start);
  assert.deepEqual(target(),[3,.75,-1.5]);
  demo.controls.play();
  await demo.controls.setMode('native');
  assert.equal(demo.instances[0].playing,true);
  assert.equal(demo.instances[0].time,1);
});

test('Demo playback controls step in fixed 1/60 s increments and stop at the timeline bounds',async()=>{
  const html=exportPackage([presets[0]],'pixi3d').files.get('index.html').toString();
  const page=await runDemoPage(html);
  const {controls,instances}=page.sandbox.tsubunova;
  const click=key=>page.ctrl(key).object[key]();
  controls.setSpeed(2);
  controls.seekFraction(0);
  click('back');
  assert.equal(instances[0].time,0);
  click('toggle');
  assert.equal(instances[0].playing,true);
  click('step');
  assert.equal(instances[0].playing,false);
  assert.equal(instances[0].time,1/60);
  click('toggle');
  click('toggle');
  assert.equal(instances[0].playing,false);
  assert.equal(instances[0].time,1/60);
  controls.seekFraction(1);
  click('step');
  assert.equal(instances[0].time,instances[0].duration);
  click('back');
  assert.equal(instances[0].time,instances[0].duration-1/60);
  controls.seekFraction(.5);
  const changing=controls.setMode('offscreen');
  await Promise.all([changing,click('step')]);
  assert.equal(instances[0].time,61/60,'a step during mode loading applies to the new renderer');
  assert.equal(instances[0].playing,false);
});

test('Preview delivers playback commands in order while changing renderers',async()=>{
  const html=exportPackage([presets[0]],'pixi3d').files.get('index.html').toString();
  const origin='http://127.0.0.1:4329';
  const page=await runDemoPage(html,{search:'?embed=1',pageOrigin:'http://127.0.0.1:8080',ancestorOrigin:origin});
  const send=(command,value)=>page.emitMessage({origin,source:page.sandbox.parent,data:{type:'tsubunova-pixi3d:command',command,value}});
  send('seekFraction',.5);
  send('setMode','offscreen');
  send('stepFrame',1);
  send('setGpu','webgl');
  await send('stepFrame',1);
  const demo=page.sandbox.tsubunova;
  assert.equal(demo.backend,'WebGL 2');
  assert.equal(demo.params.mode,'offscreen');
  assert.equal(demo.instances[0].time,62/60);
  assert.equal(demo.instances[0].playing,false);
  assert.equal(page.parentMessages.at(-1)[0].time,62/60);
  assert.deepEqual(page.errors,[]);
});

test('Embed preview communicates via postMessage with strict origin, source, and value checks',async()=>{
  const html=exportPackage([presets[0]],'pixi3d').files.get('index.html').toString();
  const editorOrigin='https://editor.example';
  const page=await runDemoPage(html,{search:'?embed=1',ancestorOrigin:editorOrigin,hostConfig:{embedOrigins:[editorOrigin]}});
  const exactParent=page.sandbox.parent;

  assert.equal(page.gui,undefined,'embed mode does not build dat.GUI');
  assert.ok(page.parentMessages.length>=1,'embed mode announces itself to parent');
  for(const [msg,origin] of page.parentMessages){
    assert.equal(origin,editorOrigin,'every reply targets the exact parent origin');
    assert.ok(msg.type==='tsubunova-pixi3d:ready'||msg.type==='tsubunova-pixi3d:state');
  }
  const readyMsg=page.parentMessages.find(([m])=>m.type==='tsubunova-pixi3d:ready')[0];
  assert.deepEqual(Array.from(readyMsg.items,it=>it.id),['fx0','fx1']);

  const send=(data,{origin=editorOrigin,source=exactParent}={})=>page.emitMessage({origin,source,data});
  const cmd=(command,value)=>value===undefined?{type:'tsubunova-pixi3d:command',command}:{type:'tsubunova-pixi3d:command',command,value};
  const params=page.sandbox.tsubunova.params;

  // Wrong origin or wrong source are ignored without any state change or outbound reply.
  page.parentMessages.length=0;
  send(cmd('setSpeed',2),{origin:'https://evil.example'});
  send(cmd('setSpeed',2),{source:{different:'window'}});
  send(cmd('pause'),{source:{different:'window'}});
  send(cmd('stepFrame',1),{origin:'https://evil.example'});
  assert.equal(page.sandbox.tsubunova.instances[0].playing,true);
  send('setSpeed');
  for(const [,origin] of page.parentMessages) assert.equal(origin,editorOrigin);
  assert.equal(params.speed,1,'unauthorized messages cannot change parameters');
  const repliesAfterBad=page.parentMessages.length;
  assert.equal(repliesAfterBad,0,'unauthorized messages get no replies');

  // Valid origin + source with whitelisted commands and checked values work.
  await send(cmd('hello'));
  assert.ok(page.parentMessages.some(([m])=>m.type==='tsubunova-pixi3d:ready'));

  await send(cmd('setSpeed',99));
  assert.equal(params.speed,2,'numeric speed is clamped to max 2');
  await send(cmd('setSpeed','fast'));
  assert.equal(params.speed,2,'non-number speed is ignored');
  await send(cmd('setLoop',false));
  assert.equal(params.loop,false);
  await send(cmd('setLoop','yes'));
  assert.equal(params.loop,false,'non-boolean loop is ignored');
  await send(cmd('setMode','offscreen'));
  assert.equal(page.loaderCalls.length,2);
  assert.equal(params.mode,'offscreen');
  await send(cmd('setMode','javascript:alert(1)'));
  assert.equal(params.mode,'offscreen');
  await send(cmd('setEffect','fx1'));
  assert.equal(params.effect,'fx1');
  await send(cmd('setEffect','unknown-id'));
  assert.equal(params.effect,'fx1','effect id must exist in loaded library');
  await send(cmd('eval','alert(1)'));
  await send(cmd('__proto__',{}));
  assert.equal(params.speed,2,'unknown commands cannot mutate parameters');
});

test('Preview bridge is opt-in with ?embed=1 and refuses untrusted parent origins',async()=>{
  const html=exportPackage([presets[0]],'pixi3d').files.get('index.html').toString();
  const cmd=(command,value)=>({type:'tsubunova-pixi3d:command',command,value});

  // 1. Framed WITHOUT ?embed=1 even on loopback: normal dat.GUI page, zero bridge replies, commands ignored.
  const plain=await runDemoPage(html,{search:'',pageOrigin:'http://127.0.0.1:8080',ancestorOrigin:'http://127.0.0.1:4329'});
  assert.ok(plain.gui,'framed page without ?embed=1 shows normal dat.GUI panel');
  assert.equal(plain.bodyClasses.has('embed'),false);
  assert.equal(plain.parentMessages.length,0,'no messages are sent to a non-opted-in parent');
  plain.emitMessage({origin:'http://127.0.0.1:4329',source:plain.sandbox.parent,data:cmd('setEffect','fx1')});
  assert.equal(plain.sandbox.tsubunova.params.effect,'fx0','messages from non-opted-in bridge are ignored');

  // 2. Deployed exported ZIP framed WITH ?embed=1 by an unlisted cross-origin attacker.
  const attacked=await runDemoPage(html,{search:'?embed=1',pageOrigin:'https://demo.example',ancestorOrigin:'https://attacker.example'});
  assert.ok(attacked.gui,'untrusted parent origin still gets the normal dat.GUI page');
  assert.equal(attacked.bodyClasses.has('embed'),false);
  assert.equal(attacked.parentMessages.length,0,'untrusted parent gets no effect names or state');
  attacked.emitMessage({origin:'https://attacker.example',source:attacked.sandbox.parent,data:cmd('setEffect','fx1')});
  assert.equal(attacked.sandbox.tsubunova.params.effect,'fx0');
  assert.equal(attacked.parentMessages.length,0,'attacker messages get zero replies');

  // 3. Trusted custom origin via window.tsubunovaPixi3D.embedOrigins is accepted.
  const custom=await runDemoPage(html,{search:'?embed=1',pageOrigin:'https://demo.example',ancestorOrigin:'https://host.example',hostConfig:{embedOrigins:['https://host.example']}});
  assert.equal(custom.gui,undefined);
  assert.ok(custom.parentMessages.length>0);
  for(const [,origin] of custom.parentMessages) assert.equal(origin,'https://host.example');
});

test('Preview bridge works without ancestorOrigins by binding only a trusted parent origin',async()=>{
  const html=exportPackage([presets[0]],'pixi3d').files.get('index.html').toString();
  const cmd=(command,value)=>({type:'tsubunova-pixi3d:command',command,value});

  // Legitimate loopback editor hello when ancestorOrigins is absent: binds and replies to exact origin.
  const ok=await runDemoPage(html,{search:'?embed=1',pageOrigin:'http://127.0.0.1:8080',noAncestorOrigins:true});
  assert.equal(ok.parentMessages.length,0,'origin unknown: announces nothing before a verified parent speaks');
  ok.emitMessage({origin:'http://127.0.0.1:4329',source:ok.sandbox.parent,data:cmd('hello')});
  assert.ok(ok.parentMessages.some(([m])=>m.type==='tsubunova-pixi3d:ready'),'replies ready once trusted parent sends hello');
  for(const [,origin] of ok.parentMessages) assert.equal(origin,'http://127.0.0.1:4329','every reply targets the exact bound origin');
  const before=ok.parentMessages.length;
  ok.emitMessage({origin:'http://127.0.0.1:9999',source:ok.sandbox.parent,data:cmd('setSpeed',2)});
  ok.emitMessage({origin:'http://127.0.0.1:4329',source:{fake:true},data:cmd('setSpeed',2)});
  assert.equal(ok.sandbox.tsubunova.params.speed,1,'wrong origin or wrong source ignored after binding');
  assert.equal(ok.parentMessages.length,before,'ignored messages produce no replies');

  // Untrusted parent origin speaking first when ancestorOrigins is absent: normal page restored, bridge shut down.
  const evil=await runDemoPage(html,{search:'?embed=1',pageOrigin:'https://demo.example',noAncestorOrigins:true});
  assert.equal(evil.parentMessages.length,0,'nothing sent to unverified parent');
  evil.emitMessage({origin:'https://evil.example',source:evil.sandbox.parent,data:cmd('hello')});
  assert.ok(evil.gui,'falls back to normal dat.GUI page when first parent origin is untrusted');
  assert.equal(evil.bodyClasses.has('embed'),false);
  assert.equal(evil.parentMessages.length,0);
  evil.emitMessage({origin:'http://127.0.0.1:4329',source:evil.sandbox.parent,data:cmd('hello')});
  assert.equal(evil.parentMessages.length,0,'bridge stays disabled after untrusted takeover attempt');
});

test('Preview page forwards load errors to the trusted parent with length cap and exact target origin',async()=>{
  const html=exportPackage([presets[0]],'pixi3d').files.get('index.html').toString();

  // Initial WASM failure with known trusted ancestor origin: forwarded immediately to exact origin.
  const failed=await runDemoPage(html,{search:'?embed=1',pageOrigin:'http://127.0.0.1:8080',ancestorOrigin:'http://127.0.0.1:4329',failInitialLoad:true});
  const errMsg=failed.parentMessages.find(([m])=>m.type==='tsubunova-pixi3d:error');
  assert.ok(errMsg,'load failure forwards a tsubunova-pixi3d:error message to the dialog');
  assert.equal(errMsg[1],'http://127.0.0.1:4329','error message sent to exact parent origin');
  assert.ok(errMsg[0].message.startsWith('Load failed: WASM fetch failed'));
  assert.ok(errMsg[0].message.length<=300,'forwarded error message is length-capped');
  for(const [,origin] of failed.parentMessages) assert.equal(origin,'http://127.0.0.1:4329');

  // Initial failure when ancestorOrigins is unavailable: held until parent hello binds exact origin.
  const deferred=await runDemoPage(html,{search:'?embed=1',pageOrigin:'http://127.0.0.1:8080',noAncestorOrigins:true,failInitialLoad:true});
  assert.equal(deferred.parentMessages.filter(([m])=>m.type==='tsubunova-pixi3d:error').length,0,'never posts errors with a wildcard target');
  deferred.emitMessage({origin:'http://127.0.0.1:4329',source:deferred.sandbox.parent,data:{type:'tsubunova-pixi3d:command',command:'hello'}});
  const deferredErr=deferred.parentMessages.find(([m])=>m.type==='tsubunova-pixi3d:error');
  assert.ok(deferredErr,'pending load error is delivered once trusted origin is bound');
  assert.equal(deferredErr[1],'http://127.0.0.1:4329');
  assert.ok(deferredErr[0].message.length<=300);

  // Runtime unhandled rejection (markup-like text) is capped at 300 chars as plain data.
  const livePage=await runDemoPage(html,{search:'?embed=1',pageOrigin:'http://127.0.0.1:8080',ancestorOrigin:'http://127.0.0.1:4329'});
  livePage.parentMessages.length=0;
  livePage.emit('unhandledrejection',{reason:new Error('<img src=x onerror=alert(1)>'.repeat(50))});
  const lateErr=livePage.parentMessages.find(([m])=>m.type==='tsubunova-pixi3d:error')?.[0];
  assert.ok(lateErr);
  assert.equal(lateErr.message.length,300,'runtime error message capped to 300 characters');
});

test('Dialog preview channel validates origin/source, ready/state payloads, retries hello, and times out cleanly',()=>{
  const makeFakeTimers=()=>{
    let now=0;let nextId=1;const timers=new Map();
    const add=(fn,delay,repeat)=>{const id=nextId++;timers.set(id,{at:now+delay,delay,repeat,fn});return id;};
    const advance=ms=>{
      const target=now+ms;
      for(;;){
        let best=null;
        for(const entry of timers) if(entry[1].at<=target&&(!best||entry[1].at<best[1].at)) best=entry;
        if(!best) break;
        now=best[1].at;
        if(best[1].repeat) best[1].at=now+best[1].delay; else timers.delete(best[0]);
        best[1].fn();
      }
      now=target;
    };
    return {setTimer:(fn,ms)=>add(fn,ms,false),clearTimer:id=>timers.delete(id),
      setIntervalFn:(fn,ms)=>add(fn,ms,true),clearIntervalFn:id=>timers.delete(id),advance};
  };

  const origin='http://127.0.0.1:50123',win={name:'preview-window'};
  const timers=makeFakeTimers();
  const sent=[],readyCalls=[],states=[],errors=[];
  const channel=createPixi3dDialogChannel({origin,timeoutMessage:'preview timed out',
    send:cmd=>sent.push(cmd),onReady:items=>readyCalls.push(items),onState:s=>states.push(s),onError:e=>errors.push(e),
    ...timers,retryMs:400,timeoutMs:15000});

  channel.start(win);
  assert.deepEqual(sent,['hello'],'sends initial hello');
  timers.advance(1200);
  assert.equal(sent.length,4,'retries hello every 400ms while ready has not arrived');
  assert.equal(errors.length,0);

  const validReady={type:'tsubunova-pixi3d:ready',items:[{id:'fx0',name:'FX',duration:6}]};
  channel.handleEvent({origin:'https://evil.example',source:win,data:validReady});
  channel.handleEvent({origin,source:{fake:true},data:validReady});
  assert.equal(channel.ready,false,'wrong origin or wrong source cannot complete handshake');
  channel.handleEvent({origin,source:win,data:{type:'tsubunova-pixi3d:state',time:2,duration:6,gpu:'webgpu'}});
  assert.equal(states.length,0,'state before valid ready is ignored');
  for(const bad of ['not-array',[],[{id:'',name:'FX',duration:6}],[{id:'fx0',name:'FX',duration:0}],[{id:'a'.repeat(101),name:'FX',duration:6}],[{id:'fx0',name:'n'.repeat(201),duration:6}]])
    channel.handleEvent({origin,source:win,data:{type:'tsubunova-pixi3d:ready',items:bad}});
  assert.equal(readyCalls.length,0,'malformed ready payloads are rejected');

  channel.handleEvent({origin,source:win,data:{type:'tsubunova-pixi3d:ready',items:[
    {id:'fx0',name:'<b>FX</b>',duration:6},{id:'',name:'bad',duration:6},{id:'fx1',name:'bad dur',duration:-1}
  ]}});
  assert.equal(readyCalls.length,1);
  assert.deepEqual(readyCalls[0],[{id:'fx0',name:'<b>FX</b>',duration:6}],'only validated items reach callback; DOM sets them via textContent');
  const sentAfterReady=sent.length;
  timers.advance(30000);
  assert.equal(sent.length,sentAfterReady,'hello retries stop after valid ready');
  assert.equal(errors.length,0,'timeout timer is cancelled after ready');

  channel.handleEvent({origin,source:win,data:{type:'tsubunova-pixi3d:state',time:NaN,duration:'bad',gpu:'<img onerror=x>',fps:'x'.repeat(64),playing:'false'}});
  assert.deepEqual(states.at(-1),{time:0,duration:0,gpu:null,fps:'',playing:null},'malformed state fields fall back to safe primitives');
  channel.handleEvent({origin,source:win,data:{type:'tsubunova-pixi3d:state',time:-3,duration:4,gpu:'webgpu',fps:'60 FPS',playing:false}});
  assert.deepEqual(states.at(-1),{time:0,duration:4,gpu:'webgpu',fps:'60 FPS',playing:false});

  channel.handleEvent({origin:'https://evil.example',source:win,data:{type:'tsubunova-pixi3d:error',message:'spoofed'}});
  assert.equal(errors.length,0,'error from wrong origin ignored');
  channel.handleEvent({origin,source:win,data:{type:'tsubunova-pixi3d:error',message:{toString:1}}});
  assert.equal(errors.length,0,'non-string error payload ignored');
  channel.handleEvent({origin,source:win,data:{type:'tsubunova-pixi3d:error',message:'E'.repeat(600)}});
  assert.equal(errors.length,1);
  assert.equal(errors[0].length,300,'forwarded error text capped at 300 chars');

  channel.close();
  channel.handleEvent({origin,source:win,data:validReady});
  assert.equal(readyCalls.length,1,'closed channel ignores further messages');

  // Timeout path: reports localized timeout error once and stops retrying hello.
  const t2=makeFakeTimers(),errs2=[],sent2=[];
  const c2=createPixi3dDialogChannel({origin,timeoutMessage:'Timed out label',send:c=>sent2.push(c),
    onReady:()=>{},onState:()=>{},onError:e=>errs2.push(e),...t2,retryMs:400,timeoutMs:2000});
  c2.start(win);
  t2.advance(2000);
  assert.deepEqual(errs2,['Timed out label']);
  const sentAtTimeout=sent2.length;
  t2.advance(5000);
  assert.equal(sent2.length,sentAtTimeout,'hello retry loop stops after timeout error');
  c2.close();

  // A load error from the page says more than the timeout text and is not replaced by it.
  const t3=makeFakeTimers(),errs3=[],sent3=[];
  const c3=createPixi3dDialogChannel({origin,timeoutMessage:'Timed out label',send:c=>sent3.push(c),
    onReady:()=>{},onState:()=>{},onError:e=>errs3.push(e),...t3,retryMs:400,timeoutMs:2000});
  c3.start(win);
  c3.handleEvent({origin,source:win,data:{type:'tsubunova-pixi3d:error',message:'Load failed: WASM'}});
  t3.advance(2000);
  assert.deepEqual(errs3,['Load failed: WASM'],'timeout keeps the error the page reported');
  const sentAfterError=sent3.length;
  t3.advance(5000);
  assert.equal(sent3.length,sentAfterError,'hello retries still stop at the timeout');
  c3.close();
});

test('Preview bridge resumes playback after a seek and when Loop is turned back on',async()=>{
  const html=exportPackage([presets[0]],'pixi3d').files.get('index.html').toString();
  const editorOrigin='http://127.0.0.1:4329';
  const page=await runDemoPage(html,{search:'?embed=1',pageOrigin:'http://127.0.0.1:8080',ancestorOrigin:editorOrigin});
  const send=(command,value)=>page.emitMessage({origin:editorOrigin,source:page.sandbox.parent,data:{type:'tsubunova-pixi3d:command',command,value}});
  const inst=page.sandbox.tsubunova.instances[0];
  assert.equal(inst.playing,true);

  // Dragging the timeline pauses on the chosen frame. Releasing it continues from there.
  send('seekFraction',0.5);
  assert.equal(inst.playing,false,'seeking pauses');
  assert.equal(inst.time,1);
  send('play');
  assert.equal(inst.playing,true,'play resumes after a seek');
  assert.equal(inst.time,1,'play continues from the chosen frame');
  const plays=inst.plays;
  send('play');
  assert.equal(inst.plays,plays,'an instance that is already playing is left alone');

  for(const invalid of ['1',0,2,NaN,Infinity,null,{}]) send('stepFrame',invalid);
  assert.equal(inst.playing,true);
  assert.equal(inst.time,1);
  send('pause');
  assert.equal(inst.playing,false);
  assert.equal(page.parentMessages.at(-1)[0].playing,false);
  send('stepFrame',1);
  assert.equal(inst.time,1+1/60);
  send('stepFrame',-1);
  assert.equal(inst.time,1);
  send('setLoop',false);
  send('setLoop',true);
  assert.equal(inst.playing,false,'loop options preserve a paused frame');
  send('play');
  assert.equal(page.parentMessages.at(-1)[0].playing,true);

  // With Loop off an effect stops at its end. Turning Loop on restarts a finished effect.
  send('setLoop',false);
  inst.playing=false;
  inst.time=inst.duration;
  send('setLoop',false);
  assert.equal(inst.playing,false,'Loop off does not start playback');
  send('setLoop',true);
  assert.equal(inst.playing,true,'Loop on restarts a finished effect');
  assert.equal(inst.loop,true);
});

test('Demo page builds its panel after loading when an untrusted parent speaks before the first scene',async()=>{
  const html=exportPackage([presets[0]],'pixi3d').files.get('index.html').toString();
  const page=await runDemoPage(html,{search:'?embed=1',pageOrigin:'https://demo.example',noAncestorOrigins:true,
    earlyMessage:{origin:'https://evil.example',data:{type:'tsubunova-pixi3d:command',command:'hello'}}});
  assert.deepEqual(page.errors,[]);
  assert.ok(page.gui,'normal dat.GUI page is restored');
  assert.equal(page.bodyClasses.has('embed'),false);
  assert.equal(page.ctrl('effect').optionElements.length,2,'effect list is filled from the loaded library');
  assert.equal(page.parentMessages.length,0,'untrusted parent gets no replies');
  page.emitMessage({origin:'http://127.0.0.1:4329',source:page.sandbox.parent,data:{type:'tsubunova-pixi3d:command',command:'hello'}});
  assert.equal(page.parentMessages.length,0,'bridge stays off');
});

test('A failed backend switch removes the broken scene, falls back to WebGL 2 and can be retried',async()=>{
  const html=exportPackage([presets[0]],'pixi3d').files.get('index.html').toString();
  const broken={webgpu:true,webgl:false};
  const page=await runDemoPage(html,{search:'?gpu=webgl',failLoad:app=>broken[app.renderer.name]});
  const demo=page.sandbox.tsubunova;
  const status=()=>page.elements.get('statusInfo').textContent;
  assert.deepEqual(page.errors,[]);
  assert.equal(demo.backend,'WebGL 2');

  // The WebGPU renderer starts, then its library fails to load. The page returns to WebGL 2.
  await demo.controls.setGpu('webgpu');
  assert.equal(page.errors.length,1);
  assert.match(page.errors[0],/library fetch failed/);
  assert.equal(page.apps.length,3,'WebGL 2, failed WebGPU, WebGL 2 again');
  assert.equal(page.apps[1].initOptions.preference,'webgpu');
  assert.equal(page.apps[1].destroyed,true,'failed WebGPU Application is destroyed');
  assert.equal(page.apps[1].canvas.removed,true,'its canvas is removed');
  assert.equal(demo.app,page.apps[2]);
  assert.equal(page.apps[2].destroyed,false);
  assert.equal(demo.backend,'WebGL 2');
  assert.equal(demo.instances.length,1);
  assert.equal(demo.params.gpu,'webgl');
  assert.equal(page.ctrl('gpu').value,'webgl','selector shows the backend that is running');
  assert.match(status(),/1 instance · WebGL 2$/);

  // Both renderers fail: nothing is left behind and the error stays visible.
  broken.webgl=true;
  page.errors.length=0;
  await demo.controls.setGpu('webgpu');
  assert.equal(page.errors.length,2,'both attempts are reported');
  for(const app of page.apps) assert.equal(app.destroyed,true,'no Application is left running');
  for(const app of page.apps) assert.equal(app.canvas.removed,true,'no canvas is left on the page');
  assert.equal(demo.app,null);
  assert.equal(demo.instances.length,0);
  assert.match(status(),/^Load failed: library fetch failed/,'status line keeps the error');
  assert.equal(page.elements.get('statusFps').textContent,'-- FPS');

  // The next selection builds a scene again once loading works.
  broken.webgpu=broken.webgl=false;
  page.errors.length=0;
  await demo.controls.setGpu('webgl');
  assert.deepEqual(page.errors,[]);
  assert.equal(demo.backend,'WebGL 2');
  assert.equal(demo.instances.length,1);
  assert.equal(demo.instances[0].playing,true,'a rebuilt page plays like a freshly opened one');
  assert.match(status(),/1 instance · WebGL 2$/);
});

test('Demo URL parameters cannot load external modules, and ?library= stays on trusted origins as untrusted data',async()=>{
  const html=exportPackage([presets[0]],'pixi3d').files.get('index.html').toString();
  const bundled=[
    'https://demo.example/runtime/TsubuNovaPixi3DNative.mjs',
    'https://demo.example/runtime/TsubuNovaPixi3D.mjs',
    'https://demo.example/runtime/TsubuNovaNativeMaterials.mjs'
  ];
  const refused=/\?library= must point to a library on this site/;

  // A library on another origin is refused before any loader runs. ?runtime= is ignored.
  for(const library of ['https://evil.example/payload.mjs','//evil.example/lib.json','https://demo.example.evil.test/lib.json',
    'http://demo.example/lib.json','javascript:alert(1)','data:application/json,{"effects":[]}']) {
    const attacked=await runDemoPage(html,{search:'?runtime=https://evil.example/runtime/&gpu=webgl&library='+encodeURIComponent(library)});
    assert.equal(attacked.errors.length,1,library);
    assert.match(attacked.errors[0],refused);
    assert.equal(attacked.gui,undefined);
    assert.deepEqual(attacked.loaderCalls,[]);
    assert.deepEqual(attacked.dynamicImports,bundled);
  }

  // A library on the same site loads as untrusted JSON in both render modes.
  const local=await runDemoPage(html,{search:'?library=other/Library.json&gpu=webgl',hostConfig:{allowModuleLibrary:true}});
  assert.deepEqual(local.errors,[]);
  assert.ok(local.gui,'demo finished loading dat.GUI panel');
  assert.deepEqual(local.dynamicImports,bundled);
  assert.equal(local.loaderCalls[0].opts.libraryUrl,'https://demo.example/other/Library.json');
  assert.equal(local.loaderCalls[0].opts.untrustedLibrary,true);
  assert.equal(local.loaderCalls[0].opts.allowModuleLibrary,false,'a host flag never applies to a library chosen by URL');
  local.ctrl('mode').setValue('offscreen');
  for(let i=0;i<100&&local.loaderCalls.length<2;i++) await new Promise(resolve=>setTimeout(resolve,5));
  assert.equal(local.loaderCalls.length,2);
  assert.equal(local.loaderCalls[1].kind,'quad');
  assert.equal(local.loaderCalls[1].opts.untrustedLibrary,true);
  assert.equal(local.loaderCalls[1].opts.allowModuleLibrary,false);

  // The host page can list other origins. The match is on the exact origin and the data stays untrusted.
  const hostConfig={libraryOrigins:['https://cdn.example']};
  const listed=await runDemoPage(html,{search:'?library=https://cdn.example/fx/Library.json',hostConfig});
  assert.deepEqual(listed.errors,[]);
  assert.equal(listed.loaderCalls[0].opts.libraryUrl,'https://cdn.example/fx/Library.json');
  assert.equal(listed.loaderCalls[0].opts.untrustedLibrary,true);
  const unlisted=await runDemoPage(html,{search:'?library=https://cdn.example.evil.test/fx/Library.json',hostConfig});
  assert.match(unlisted.errors[0],refused);
  assert.deepEqual(unlisted.loaderCalls,[]);

  // Trusted host configuration (not the URL) can explicitly select an external runtime and library.
  const trusted=await runDemoPage(html,{hostConfig:{runtimeBaseUrl:'https://cdn.example/trusted-rt',libraryUrl:'https://cdn.example/fx/Library.mjs',allowModuleLibrary:true}});
  assert.deepEqual(trusted.errors,[]);
  assert.deepEqual(trusted.dynamicImports,[
    'https://cdn.example/trusted-rt/TsubuNovaPixi3DNative.mjs',
    'https://cdn.example/trusted-rt/TsubuNovaPixi3D.mjs',
    'https://cdn.example/trusted-rt/TsubuNovaNativeMaterials.mjs'
  ]);
  assert.equal(trusted.loaderCalls[0].opts.libraryUrl,'https://cdn.example/fx/Library.mjs');
  assert.equal(trusted.loaderCalls[0].opts.allowModuleLibrary,true);
  assert.equal(trusted.loaderCalls[0].opts.untrustedLibrary,false);
});

test('Demo sets effect names as plain text and gives dat.GUI fixed labels only',async()=>{
  const html=exportPackage([presets[0]],'pixi3d').files.get('index.html').toString();
  const items=[
    {id:'"><svg onload=alert(1)>',name:'<img src onerror=alert(1)>',duration:2},
    {id:'fx1',name:'Salt & <b>Pepper</b>',duration:3},
    {id:'fx2',name:'Salt & <b>Pepper</b>',duration:3}
  ];
  const page=await runDemoPage(html,{items});
  assert.deepEqual(page.errors,[]);
  assert.ok(page.gui,'demo finished loading dat.GUI panel');
  // Nothing dat.GUI writes as HTML carries markup, quotes or library text.
  for(const text of page.htmlSinks) assert.match(text,/^[A-Za-z0-9 +\/-]+$/,'unexpected HTML sink text: '+text);
  const options=page.ctrl('effect').optionElements;
  assert.deepEqual(options.map(o=>o.textContent),
    ['<img src onerror=alert(1)> (2.0s)','Salt & <b>Pepper</b> (3.0s)','Salt & <b>Pepper</b> (3.0s)']);
  assert.deepEqual(options.map(o=>o.value),items.map(it=>it.id));
  assert.equal(page.sandbox.tsubunova.params.effect,items[0].id);
});

// Local vendored modules and licenses are pinned by fixed SHA-384 digests in pixi3d/vendor-manifest.json.
// scripts/check-pixi3d-vendor.mjs also checks the upstream bytes and reproduces the dat.GUI change.
test('Demo import map and vendor files match fixed release manifest digests',()=>{
  const html=exportPackage([presets[0]],'pixi3d').files.get('index.html').toString();
  const zip=exportPackage([presets[0]],'pixi3d').files;
  const map=JSON.parse(html.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]);
  const manifest=JSON.parse(readFileSync(new URL('../pixi3d/vendor-manifest.json',import.meta.url),'utf8'));
  const moduleEntries=manifest.files.filter(f=>f.path.endsWith('.mjs'));
  const urls=Object.values(map.imports);
  assert.equal(urls.length,4);
  for(const url of urls) assert.match(url,/^\.\/runtime\/vendor\/[A-Za-z0-9.-]+\.mjs$/,'import map uses local bundled module: '+url);

  for(const entry of manifest.files) {
    if(entry.path==='pixi3d/vendor/dat.gui.module.mjs') {
      assert.equal(entry.upstreamSha384,'sha384-9rDrmgDjyoKnOhDjhcNGXuWIKL5cBKJgIot0G/0LAqRgmrtTl6oljcxaBWVJkcZC');
      assert.notEqual(entry.sha384,entry.upstreamSha384);
    }
    assert.ok(entry.package&&entry.version&&entry.tarballPath&&entry.path,'manifest entry has package, version, tarballPath, path');
    assert.ok(entry.tarballPath.startsWith('package/')&&!entry.tarballPath.includes('..'),'tarball path is inside package root');
    const local=readFileSync(new URL('../'+entry.path,import.meta.url));
    const localSri='sha384-'+createHash('sha384').update(local).digest('base64');
    assert.equal(localSri,entry.sha384,'local file digest matches fixed manifest SHA-384 for '+entry.path);
    if(entry.runtimePath) {
      assert.equal(map.integrity[entry.runtimePath],entry.sha384,'import map integrity matches fixed manifest digest for '+entry.runtimePath);
      assert.ok(zip.get('runtime/vendor/'+entry.path.split('/').pop())?.equals(local),'ZIP ships exact vendored module bytes');
    } else {
      const shipped=zip.get('runtime/vendor/'+entry.path.split('/').pop());
      assert.ok(shipped?.equals(local),'ZIP ships exact license file '+entry.path);
      assert.equal(entry.tarballPath,'package/LICENSE');
    }
  }
  // Exact package set in the release manifest is pinned.
  const packages=Object.fromEntries(manifest.packages.map(p=>[p.name,p.version]));
  assert.deepEqual(packages,{'pixi.js':'8.24.0','@pixi/3d':'0.2.1','dat.gui':'0.7.9'});

  const expectedKeys=moduleEntries.map(e=>e.runtimePath).sort();
  assert.deepEqual(Object.keys(map.integrity).sort(),expectedKeys,'import map has no unpinned modules');
  assert.deepEqual(expectedKeys,[...urls,...['webgl','webgpu','meshopt'].map(n=>`./runtime/vendor/pixijs-3d-${n}.min.mjs`)].sort());

  // Separate copyright holders: pixi.js vs @pixi/3d licenses must both be correct and distinct.
  const pixiLic=zip.get('runtime/vendor/PIXIJS-LICENSE.txt').toString('utf8');
  const pixi3dLic=zip.get('runtime/vendor/PIXI3D-LICENSE.txt').toString('utf8');
  assert.match(pixiLic,/Copyright \(c\) 2013-2023 Mathew Groves, Chad Engler/);
  assert.match(pixi3dLic,/Copyright \(c\) 2026 PixiJS/);
  assert.notEqual(pixiLic,pixi3dLic);
});

test('Demo uses dat.GUI, defaults to WebGPU when supported, switches live, and displays FPS',async()=>{
  const html=exportPackage([presets[0]],'pixi3d').files.get('index.html').toString();
  const importMapJson=JSON.parse(html.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]);
  assert.deepEqual(Object.values(importMapJson.imports).map(v=>v.startsWith('./runtime/vendor/')),[true,true,true,true],'all import map entries point to bundled local files');
  assert.doesNotMatch(html,/https?:\/\/cdn\.jsdelivr\.net/,'demo HTML loads no scripts from online CDNs');
  assert.match(html,/import\s+\{\s*GUI\s*\}\s+from\s+'dat\.gui'/);
  assert.doesNotMatch(html,/<select id="gpu"|<button id="spawn"/,'controls are rendered by dat.GUI, not hand-built HTML form markup');

  // WebGPU available: defaults to WebGPU, live switch to WebGL 2 and back, preserving effect and state.
  const page=await runDemoPage(html);
  assert.deepEqual(page.errors,[]);
  assert.ok(page.gui,'dat.GUI instance created');
  assert.equal(page.apps[0].initOptions.preference,'webgpu');
  const params=page.sandbox.tsubunova.params;
  assert.equal(params.gpu,'webgpu');
  assert.equal(page.ctrl('gpu').value,'webgpu');
  assert.equal(page.sandbox.tsubunova.instances.length,1);
  assert.equal(page.sandbox.tsubunova.instances[0].playing,true,'demo starts playing by default');
  assert.equal(page.ctrl('fps'),undefined,'FPS is shown in bottom-left status area, not dat.GUI');
  for(const key of ['gpu','mode','effect','loop','rotate','grid','speed','scrub'])
    assert.ok(page.ctrl(key),`dat.GUI controller present for ${key}`);
  assert.equal(params.grid,true);
  page.ctrl('grid').setValue(false);
  assert.equal(params.grid,false,'ground grid toggle updates model');

  // Run ticker frames over 300 ms at a simulated 20 ms frame interval -> ~50 FPS.
  const tickFns=[...page.apps[0].ticker.fns];
  for(let i=0;i<15;i++){page.advanceTime(20);for(const fn of tickFns)fn({deltaMS:20});}
  assert.match(params.fps,/^\d+ FPS$/);
  assert.equal(page.elements.get('statusFps').textContent,params.fps,'bottom-left status area FPS readout updated');
  const fpsValue=Number(params.fps.split(' ')[0]);
  assert.ok(fpsValue>=40&&fpsValue<=60,`expected ~50 FPS, got ${params.fps}`);

  // Select a different effect through dat.GUI.
  page.ctrl('effect').setValue('fx1');
  for(let i=0;i<100&&page.sandbox.tsubunova.instances[0]?.id!=='fx1';i++) await new Promise(resolve=>setTimeout(resolve,5));

  // Switch to WebGL 2 via dat.GUI dropdown without reloading.
  page.ctrl('gpu').setValue('webgl');
  for(let i=0;i<100&&(page.apps.length<2||page.sandbox.tsubunova.backend!=='WebGL 2'||page.sandbox.tsubunova.instances.length!==1);i++)
    await new Promise(resolve=>setTimeout(resolve,5));
  assert.deepEqual(page.errors,[]);
  assert.equal(page.apps.length,2);
  assert.equal(page.apps[0].destroyed,true,'old WebGPU Application is destroyed');
  assert.equal(page.sandbox.tsubunova.app,page.apps[1]);
  assert.equal(params.gpu,'webgl');
  assert.equal(page.ctrl('gpu').value,'webgl');
  assert.equal(page.sandbox.tsubunova.backend,'WebGL 2');
  assert.equal(page.sandbox.tsubunova.instances.length,1);
  assert.equal(page.sandbox.tsubunova.instances[0].id,'fx1','selected effect survives GPU switch');

  // Switch back to WebGPU.
  page.ctrl('gpu').setValue('webgpu');
  for(let i=0;i<100&&(page.apps.length<3||page.sandbox.tsubunova.backend!=='WebGPU'||page.sandbox.tsubunova.instances.length!==1);i++)
    await new Promise(resolve=>setTimeout(resolve,5));
  assert.deepEqual(page.errors,[]);
  assert.equal(page.apps[1].destroyed,true,'WebGL Application cleaned up when switching back');
  assert.equal(page.sandbox.tsubunova.backend,'WebGPU');

  // ?gpu=webgl still preselects WebGL 2 initially.
  const forcedGl=await runDemoPage(html,{search:'?gpu=webgl'});
  assert.equal(forcedGl.apps[0].initOptions.preference,'webgl');
  assert.equal(forcedGl.ctrl('gpu').value,'webgl');

  // No WebGPU adapter: defaults to WebGL 2.
  const noAdapter=await runDemoPage(html,{webgpuAvailable:false});
  assert.equal(noAdapter.apps[0].initOptions.preference,'webgl');
  assert.equal(noAdapter.ctrl('gpu').value,'webgl');
  assert.equal(noAdapter.sandbox.tsubunova.backend,'WebGL 2');

  // WebGPU adapter reported, but Application.init rejects for WebGPU: automatic WebGL 2 fallback.
  const initFail=await runDemoPage(html,{failWebGpuInit:true});
  assert.equal(initFail.apps[0].destroyed,true,'failed WebGPU app cleaned up');
  assert.equal(initFail.apps[1].initOptions.preference,'webgl');
  assert.equal(initFail.ctrl('gpu').value,'webgl');
  assert.equal(initFail.sandbox.tsubunova.backend,'WebGL 2');
});

test('Embed mode skips dat.GUI and exposes preview controls for the editor modal',async()=>{
  const html=exportPackage([presets[0]],'pixi3d').files.get('index.html').toString();
  const page=await runDemoPage(html,{search:'?embed=1&gpu=webgl',pageOrigin:'http://127.0.0.1:8081',ancestorOrigin:'http://127.0.0.1:4329'});
  assert.deepEqual(page.errors,[]);
  assert.equal(page.gui,undefined,'dat.GUI is not instantiated in embed mode');
  assert.equal(page.sandbox.tsubunova.gui,undefined);
  const ctrl=api=>page.sandbox.tsubunova.controls[api];
  assert.equal(typeof ctrl('setMode'),'function');
  assert.equal(typeof ctrl('fitCamera'),'function');
  await ctrl('setMode')('offscreen');
  for(let i=0;i<100&&page.loaderCalls.length<2;i++) await new Promise(resolve=>setTimeout(resolve,5));
  assert.equal(page.loaderCalls.at(-1).kind,'quad');
  assert.equal(page.sandbox.tsubunova.instances[0].playing,true);
});

test('Both loaders resolve documented npm example URLs and default to package-root JSON and runtime/web WASM',async t=>{
  const {dir,files,nativeMod,quadMod,track}=await extractedPixi3D(t);
  const {app,view}=mockAppView();

  // 1. Documented npm example (read from the shipped README.txt) with an absolute document.baseURI.
  const readme=files.get('README.txt').toString();
  const docExample=readme.match(/libraryUrl:\s*'([^']+)',\s*wasmBaseUrl:\s*'([^']+)'/);
  assert.ok(docExample,'documented npm example has libraryUrl and wasmBaseUrl');
  const documented={libraryUrl:docExample[1],wasmBaseUrl:docExample[2]};
  const savedDoc=globalThis.document;
  globalThis.document={baseURI:'https://game.example/effects/index.html'};
  const docMock=stubFetch(t,url=>{
    const prefix='https://game.example/effects/';
    return url.startsWith(prefix)?fileResponse(dir,url.slice(prefix.length)):null;
  });
  const {requests}=docMock;
  try {
    const nativeRt=track(await nativeMod.loadTsubuNovaPixi3DNative(app,view,documented));
    const quadRt=track(await quadMod.loadTsubuNovaPixi3D(app,view,documented));
    assert.equal(nativeRt.list().length,1);
    assert.equal(quadRt.list().length,1);
    assert.equal(nativeRt.libraryUrl,'https://game.example/effects/TsubuNovaLibrary.json');
    assert.ok(requests.includes('https://game.example/effects/TsubuNovaLibrary.json'));
    assert.ok(requests.includes('https://game.example/effects/runtime/web/tsubunova.wasm'));
    assert.ok(requests.includes('https://game.example/effects/runtime/web/tsubunova-hd.wasm'));

    // Relative paths and a wasmBaseUrl without trailing slash also resolve cleanly.
    const relative=await nativeMod.loadTsubuNovaPixi3DNative(app,view,{
      libraryUrl:'TsubuNovaLibrary.json',wasmBaseUrl:'runtime/web'
    });
    track(relative);
    assert.equal(relative.libraryUrl,'https://game.example/effects/TsubuNovaLibrary.json');
  } finally {
    docMock.restore();
    if(savedDoc===undefined) delete globalThis.document; else globalThis.document=savedDoc;
  }

  // 2. Default options against the unmodified extracted runtime/ folder (file URLs via fetch mock).
  const realDir=realpathSync(dir);
  const fileMock=stubFetch(t,url=>{
    if(!url.startsWith('file:')) return null;
    const file=fileURLToPath(url);
    const rel=relative(realDir,file);
    if(!rel||rel.startsWith('..')||isAbsolute(rel)) return new Response('outside temp dir',{status:403});
    return fileResponse(realDir,rel);
  });
  const {requests:fileRequests}=fileMock;
  const defaultNative=track(await nativeMod.loadTsubuNovaPixi3DNative(app,view));
  const defaultQuad=track(await quadMod.loadTsubuNovaPixi3D(app,view));
  assert.equal(defaultNative.list().length,1);
  assert.equal(defaultQuad.list().length,1);
  const rootHref=pathToFileURL(realDir).href+'/';
  assert.ok(fileRequests.includes(rootHref+'TsubuNovaLibrary.json'),'default library JSON comes from ZIP root');
  assert.ok(fileRequests.includes(rootHref+'runtime/web/tsubunova.wasm'),'default WASM comes from runtime/web');
  assert.ok(!fileRequests.includes(rootHref+'runtime/TsubuNovaLibrary.json'));

  // Pure URL helper checks.
  const pure=resolvePixi3DLoaderUrls({wasmBaseUrl:'/a/web'},'https://x.test/runtime/mod.mjs');
  assert.equal(pure.wasmBaseUrl,'https://x.test/a/web/');
  assert.equal(pure.libraryUrl,'https://x.test/TsubuNovaLibrary.json');
});

test('Native quad batches grow on demand, upload after resizing, reuse buffers and report hard limits',async t=>{
  const frost=factoryProject('frost-mirror');
  const {dir,nativeMod,track}=await extractedPixi3D(t,[frost]);
  stubFetch(t,url=>{
    const prefix='https://fx.example/';
    return url.startsWith(prefix)?fileResponse(dir,url.slice(prefix.length)):null;
  });
  const {app,view}=mockAppView();
  const rt=track(await nativeMod.loadTsubuNovaPixi3DNative(app,view,{
    libraryUrl:'https://fx.example/TsubuNovaLibrary.json',wasmBaseUrl:'https://fx.example/runtime/web/'
  }));

  // Frost Mirror has batches well above the old 16,384 cap; default hard limit must not drop them.
  const inst=rt.spawn(rt.list()[0].id,{initialQuads:1024,soundAutoplay:false});
  const largest=Math.max(inst.solid._active,inst.under._active,inst.over._active);
  assert.ok(largest>16384,`expected more than 16384 quads in a batch, got ${largest}`);
  assert.equal(inst.droppedQuads,0);
  const activeBatch=[inst.solid,inst.under,inst.over].find(b=>b._active===largest);
  const grownCapacity=activeBatch.capacity;
  const reusedBuffer=activeBatch.buffer;
  const reusedGeometry=activeBatch.geometry;
  const updatesBefore=reusedBuffer.updates;
  inst.renderFrame();
  assert.equal(activeBatch.buffer,reusedBuffer,'rendering the same frame again reuses the GPU buffer');
  assert.equal(activeBatch.geometry,reusedGeometry,'geometry is not rebuilt when capacity suffices');
  assert.equal(activeBatch.capacity,grownCapacity);
  assert.ok(reusedBuffer.updates>updatesBefore);

  // Unit-level check: upload count must be computed after growth, not from stale capacity.
  const limitReports=[];
  const warnings=[];
  const batch=new nativeMod.NativeQuadBatch({destroy(){}},{
    initialQuads:16,maxQuads:150,label:'unit',onLimit:info=>limitReports.push(info)
  });
  const out=new Float32Array(200*40).fill(2);
  const origWarn=console.warn;
  console.warn=(...args)=>warnings.push(args);
  try {
    assert.equal(batch.upload(out,0,100,0.01),100);
    assert.equal(batch.capacity,100);
    const b100=batch.buffer;
    assert.equal(batch.upload(out,0,100,0.01),100);
    assert.equal(batch.buffer,b100,'same frame count reuses batch buffer');
    // Grow from capacity 100 toward 200 but hit the hard limit of 150: must upload 150, not stale 100.
    assert.equal(batch.upload(out,0,200,0.01),150);
    assert.equal(batch.capacity,150);
    assert.equal(batch._active,150);
    assert.ok(Math.abs(batch.data[149*40]-0.02)<1e-6,'quads between old and new capacity are uploaded');
    assert.equal(batch.lastDropped,50);
    assert.equal(batch.upload(out,0,200,0.01),150);
  } finally {
    console.warn=origWarn;
    batch.destroy();
  }
  assert.equal(warnings.length,1,'hard limit is reported once to console instead of flooding every frame');
  assert.deepEqual(limitReports.map(r=>[r.requested,r.uploaded,r.dropped]),[[200,150,50],[200,150,50]]);
  assert.equal(limitReports[0].maxQuads,150);
});

test('Completion callbacks can destroy or restart instances and onCue fires time-zero markers once per start',async t=>{
  const {dir,nativeMod,quadMod,track}=await extractedPixi3D(t);
  stubFetch(t,url=>{
    const prefix='https://fx.example/';
    return url.startsWith(prefix)?fileResponse(dir,url.slice(prefix.length)):null;
  });
  const {app,view}=mockAppView();
  const savedDoc=globalThis.document;
  globalThis.document={
    createElement:()=>({width:0,height:0,getContext:()=>({globalCompositeOperation:'',drawImage(){}})})
  };
  try {
    for(const [mode,loader] of [['native',nativeMod.loadTsubuNovaPixi3DNative],['quad',quadMod.loadTsubuNovaPixi3D]]) {
      const rt=track(await loader(app,view,{
        libraryUrl:'https://fx.example/TsubuNovaLibrary.json',wasmBaseUrl:'https://fx.example/runtime/web/'
      }));
      const renderTimes=[];
      rt._renderInstance=inst=>{renderTimes.push(inst.time);};
      const makeInst=()=>{
        const inst=rt.spawn(rt.list()[0].id,{autoPlay:false,soundAutoplay:false});
        inst.project={...inst.project,duration:1,markers:[{time:0,name:'zero'},{time:0.4,name:'mid'}]};
        inst.duration=1;
        inst.loop=false;
        inst.speed=1;
        return inst;
      };

      // destroy() inside onComplete must not render or touch destroyed state afterwards.
      const doomed=makeInst();
      const completedAt=[];
      doomed.onComplete(()=>{completedAt.push([doomed.time,renderTimes.at(-1)]);doomed.destroy();});
      doomed.play(true);
      rt.update(2);
      assert.deepEqual(completedAt,[[1,1]],`${mode}: final frame rendered at duration before onComplete`);
      assert.equal(doomed.time,1);
      assert.ok(!rt._instances.has(doomed));
      rt.update(0.5);
      doomed.update(0.5);
      doomed.destroy();

      // play(true) inside onComplete restarts at 0 without repeated completion events.
      const restarter=makeInst();
      let completions=0;
      restarter.onComplete(()=>{completions++;restarter.play(true);});
      restarter.play(true);
      rt.update(2);
      assert.equal(completions,1,`${mode}: one completion for the finished run`);
      assert.equal(restarter.time,0,`${mode}: restart position is not overwritten by old frame end`);
      assert.equal(restarter.playing,true);
      rt.update(0.5);
      assert.equal(completions,1,`${mode}: no repeated completion right after restart`);
      assert.ok(Math.abs(restarter.time-0.5)<1e-6);
      rt.update(2);
      assert.equal(completions,2,`${mode}: next completion only after another full run`);
      restarter.destroy();

      // One listener restarting playback does not starve other listeners; destroy stops delivery.
      const multi=makeInst();
      const order=[];
      multi.onComplete(()=>{order.push('restart');multi.play(true);});
      multi.onComplete(()=>order.push('second'));
      multi.play(true);
      rt.update(2);
      assert.deepEqual(order,['restart','second']);
      multi.destroy();
      const multiDestroy=makeInst();
      const afterDestroy=[];
      multiDestroy.onComplete(()=>{afterDestroy.push(1);multiDestroy.destroy();});
      multiDestroy.onComplete(()=>afterDestroy.push(2));
      multiDestroy.play(true);
      rt.update(2);
      assert.deepEqual(afterDestroy,[1]);

      // Time-zero cues fire once on initial playback and once per restart.
      const cued=makeInst();
      const cues=[];
      cued.onCue(info=>cues.push(info.time));
      cued.play(true);
      rt.update(0.1);
      rt.update(0.1);
      assert.deepEqual(cues,[0],`${mode}: time-zero cue fires once on initial playback`);
      rt.update(0.25);
      assert.deepEqual(cues,[0,0.4]);
      cued.play(true);
      rt.update(0.1);
      assert.deepEqual(cues,[0,0.4,0],`${mode}: restart fires time-zero cue once`);
      rt.update(0.1);
      assert.deepEqual(cues,[0,0.4,0]);
      cued.destroy();

      // Markers can be stored out of order. Equal times keep author order.
      const looping=makeInst(),seen=[];
      looping.loop=true;
      looping.project.markers=[
        {name:'early',time:0.04},{name:'zero',time:0},{name:'end',time:1},
        {name:'first',time:0.92},{name:'second',time:0.92},{name:'previous',time:0.9}
      ];
      const authored=structuredClone(looping.project.markers);
      looping.onCue(({id})=>seen.push(id));
      looping.seek(0.9).play();
      looping.update(0.15);
      assert.deepEqual(seen,['first','second','end','zero','early'],mode+' wraps in timeline order');
      assert.deepEqual(looping.project.markers,authored,mode+' does not reorder the project');
      seen.length=0;
      looping.seek(0).play();
      looping.update(0.95);
      assert.deepEqual(seen,['zero','early','previous','first','second']);
      seen.length=0;
      looping.update(0.05);
      assert.deepEqual(seen,['end','zero'],mode+' includes both sides of an exact wrap');
      looping.update(0);
      assert.equal(seen.length,2);
      seen.length=0;
      looping.seek(0.9).play();
      looping.update(12.15);
      assert.deepEqual(seen,['first','second','end','zero','early','previous'],mode+' reports each marker at most once per update');
      looping.destroy();

      const restartOnCue=makeInst(),events=[];
      restartOnCue.onCue(({name})=>{
        events.push(name);
        if(name==='mid') restartOnCue.play(true);
      });
      restartOnCue.onComplete(()=>events.push('stale completion'));
      restartOnCue.play(true);
      restartOnCue.update(1);
      assert.deepEqual(events,['zero','mid'],mode+' ignores completion from a replaced run');
      assert.equal(restartOnCue.playing,true);
      assert.equal(restartOnCue.time,0);
      restartOnCue.update(0.01);
      assert.deepEqual(events,['zero','mid','zero']);
      restartOnCue.destroy();
    }
  } finally {
    if(savedDoc===undefined) delete globalThis.document; else globalThis.document=savedDoc;
  }
});

test('Both modes pass camera distance in meters to LOD and offscreen uses a valid MAG filter',async t=>{
  const project={...structuredClone(presets[0]),lod:{start:4,end:12}};
  const {dir,nativeMod,quadMod,track}=await extractedPixi3D(t,[project]);
  stubFetch(t,url=>{
    const prefix='https://fx.example/';
    return url.startsWith(prefix)?fileResponse(dir,url.slice(prefix.length)):null;
  });

  const savedDoc=globalThis.document;
  globalThis.document={
    createElement:()=>({width:0,height:0,getContext:()=>({globalCompositeOperation:'',drawImage(){}})})
  };
  try {
    const nearCam=mockAppView([0,0.6,2]).view;
    const farCam=mockAppView([0,3,14]).view;
    const {app}=mockAppView();
    const native=track(await nativeMod.loadTsubuNovaPixi3DNative(app,nearCam,{
      libraryUrl:'https://fx.example/TsubuNovaLibrary.json',wasmBaseUrl:'https://fx.example/runtime/web/'
    }));
    const inst=native.spawn(native.list()[0].id,{soundAutoplay:false});
    inst.project={...project,lod:{start:4,end:12}};
    native.view=nearCam;
    const simNear=native._simulate(inst);
    native.view=farCam;
    const simFar=native._simulate(inst);
    assert.ok(simNear.cam.distance>1&&simNear.cam.distance<4,`near LOD distance in meters: ${simNear.cam.distance}`);
    assert.ok(simFar.cam.distance>12&&simFar.cam.distance<18,`far LOD distance in meters: ${simFar.cam.distance}`);
    assert.ok(simNear.kernel.lodCount(simNear.cam.distance)>simFar.kernel.lodCount(simFar.cam.distance),'near camera gets higher LOD budget than far camera');

    // Quad mode passes meters distance into its offscreen render call.
    const quadApp=mockAppView().app;
    const quad=track(await quadMod.loadTsubuNovaPixi3D(quadApp,nearCam,{
      libraryUrl:'https://fx.example/TsubuNovaLibrary.json',wasmBaseUrl:'https://fx.example/runtime/web/'
    }));
    const views=[];
    quad._pipelineFor=()=>({offscreen:{render(_p,_t,viewArg){views.push(viewArg);return {canvas:{width:64,height:64},aspect:1};}}});
    const quadInst=quad.spawn(quad.list()[0].id,{soundAutoplay:false});
    views.length=0;
    quad._renderInstance(quadInst);
    quad.view=farCam;
    quad._renderInstance(quadInst);
    assert.ok(views[0].distance>1&&views[0].distance<4,`quad near distance in meters: ${views[0].distance}`);
    assert.ok(views[1].distance>12&&views[1].distance<18,`quad far distance in meters: ${views[1].distance}`);
  } finally {
    if(savedDoc===undefined) delete globalThis.document; else globalThis.document=savedDoc;
  }

  const offscreenSrc=readFileSync(new URL('../pixi3d/offscreen.mjs',import.meta.url),'utf8');
  assert.match(offscreenSrc,/TEXTURE_MAG_FILTER,\s*gl\.LINEAR\)/);
  assert.doesNotMatch(offscreenSrc,/TEXTURE_MAG_FILTER,\s*gl\.LINEAR_MIPMAP/);
  assert.match(offscreenSrc,/cam\.distance\s*=\s*view\.distance/);
});
