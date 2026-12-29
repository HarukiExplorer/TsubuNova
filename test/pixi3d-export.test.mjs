import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {once} from 'node:events';
import http from 'node:http';
import {posix} from 'node:path';
import {inflateRawSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {exportPackage,planExport} from '../lib/export.mjs';
import {pixi3dRuntimeFiles} from '../scripts/pixi3d-runtime.mjs';
import {loadPixi3DLibrary,normalizePixi3DLibrary} from '../pixi3d/library.mjs';
import {workspace} from '../lib/workspace.mjs';
import {presets} from '../web/presets.mjs';
import {server} from '../server.mjs';
import {connect,temp} from './mcp-client.mjs';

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

const dataNames=files=>[...files.keys()].sort();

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
  assert.throws(()=>exportPackage([presets[0]],'pixi3d',undefined,{changesOnly:true}),/Pixi3D/);
  assert.throws(()=>exportPackage([presets[0]],'pixi3d',undefined,{allLevels:true}),/Pixi3D/);
  assert.throws(()=>exportPackage([presets[0]],'pixi3d',undefined,{previous:{}}),/Pixi3D/);
  const store=workspace(temp());
  assert.throws(()=>store.inspectExport(['solar-vortex'],'pixi3d',{gameAudio:{mode:'stereo'}}),/Pixi3D/);
});

test('HTTP /api/export returns a self-contained Pixi3D archive with index.html and runtime/',async t=>{
  const app=server({},{}).listen(0,'127.0.0.1');
  await once(app,'listening');t.after(()=>app.close());
  const origin='http://127.0.0.1:'+app.address().port;
  const response=await fetch(origin+'/api/export',{method:'POST',headers:{origin,'content-type':'application/json'},
    body:JSON.stringify({project:presets[0],engine:'pixi3d'})});
  assert.equal(response.status,200);
  const unzipped=readZip(Buffer.from(await response.arrayBuffer()));
  assert.ok(unzipped.has('index.html')&&unzipped.has('TsubuNovaLibrary.json')&&unzipped.has('runtime/TsubuNovaPixi3DNative.mjs'));
  for(const k of unzipped.keys()) assert.ok(!k.includes('/')||k.startsWith('runtime/'),'Unexpected root subfolder: '+k);
  assert.deepEqual(unzipped.get('TsubuNova.manifest.json'),exportPackage([presets[0]],'pixi3d').files.get('TsubuNova.manifest.json'));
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
});
