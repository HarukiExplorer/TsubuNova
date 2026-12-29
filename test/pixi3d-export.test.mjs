import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {once} from 'node:events';
import {posix} from 'node:path';
import {inflateRawSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {exportPackage,planExport} from '../lib/export.mjs';
import {workspace} from '../lib/workspace.mjs';
import {presets} from '../web/presets.mjs';
import {server} from '../server.mjs';
import {connect,temp} from './mcp-client.mjs';

function withCustomShader(src,name) {
  const project=structuredClone(presets[0]);
  project.name=name;
  const base=project.layers[0];
  const shaderLayer={...base,name:'Custom surface',motion:'shader',count:1,trail:0,shader:src};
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

test('Pixi3D plan and export package are self-contained for native and offscreen runtimes',async()=>{
  const clips=[presets[0],withCustomShader('float f=exp(-6*r); return vec4(f, x, t, 0.5);','Custom A')];
  const plan=planExport(clips,'pixi3d');
  assert.equal(plan.engine,'pixi3d');
  assert.match(plan.compatibility.target,/PixiJS 3D/);
  assert.equal(plan.compatibility.checks.length,1);
  assert.equal(plan.gameAudio,undefined);

  const {files,manifest,summary}=exportPackage(clips,'pixi3d');
  assert.equal(manifest.engine,'pixi3d');
  assert.equal(manifest.effects.length,2);
  assert.equal(summary.changesOnly,false);
  for(const file of [
    'TsubuNovaPixi3DNative.mjs','TsubuNovaNativeMaterials.mjs',
    'TsubuNovaPixi3D.mjs','TsubuNovaPixi3DMaterial.mjs',
    'TsubuNovaLibrary.mjs','index.html','README.txt','LICENSE.txt',
    'runtime/lib/pixi3d-shader.mjs','runtime/web/renderer.mjs','runtime/web/volume.mjs',
    'runtime/web/light-filter.mjs','runtime/web/tsubunova.wasm','runtime/web/tsubunova-hd.wasm',
    'Projects/0.tsubunova.json','Projects/1.tsubunova.json'
  ]) assert.ok(files.has(file),'Missing exported file '+file);

  for(const wasm of ['runtime/web/tsubunova.wasm','runtime/web/tsubunova-hd.wasm'])
    assert.ok(WebAssembly.validate(files.get(wasm)),wasm+' must be a valid Wasm module');

  for(const [name,bytes] of files) {
    if(!name.endsWith('.mjs')) continue;
    const src=bytes.toString();
    for(const m of src.matchAll(/(?:from|import)\s*\(?\s*['"](\.[^'"]+)['"]/g)) {
      const target=posix.normalize(posix.join(posix.dirname(name),m[1]));
      assert.ok(files.has(target),name+' imports missing '+target);
    }
    if(manifest.files[name]!==undefined)
      assert.equal(manifest.files[name],createHash('sha256').update(bytes).digest('hex'),'Manifest hash for '+name);
  }

  const lib=await import('data:text/javascript;base64,'+files.get('TsubuNovaLibrary.mjs').toString('base64'));
  assert.equal(lib.effects.length,2);
  assert.equal(lib.surfaceShaders.length,lib.effects.length);
  for(const entry of lib.effects) {
    assert.ok(manifest.effects.some(row=>row.effectId===entry.effectId),'Library effectId in manifest');
    assert.ok(entry.surface<lib.surfaceShaders.length);
  }
  for(const surface of lib.surfaceShaders) {
    assert.match(surface.glsl,/fxSurface/);
    assert.match(surface.wgsl,/fn tnParticleColor/);
    assert.doesNotMatch(surface.wgsl,/\bvec[234]\(/,'GLSL vec constructors must be translated to WGSL');
  }
});

test('Pixi3D deduplicates shared surface shaders without aliasing distinct ones',async()=>{
  const a=withCustomShader('float f=exp(-6*r); return vec4(f, x, t, 0.5);','Same');
  const b=structuredClone(a);b.name='Same again';
  const c=withCustomShader('float d=x*r+2.; return vec4(d, y, r, 1.0);','Different');
  const {files}=exportPackage([a,b,c],'pixi3d');
  const lib=await import('data:text/javascript;base64,'+files.get('TsubuNovaLibrary.mjs').toString('base64'));
  assert.equal(lib.effects[0].surface,lib.effects[1].surface,'Identical shaders share a precompiled surface');
  assert.notEqual(lib.effects[0].surface,lib.effects[2].surface,'Distinct shaders must not alias one surface');
  assert.equal(lib.surfaceShaders.length,2);
});

test('Pixi3D export and inspection reject patch, quality-level and audio options',()=>{
  assert.throws(()=>exportPackage([presets[0]],'pixi3d',undefined,{changesOnly:true}),/Pixi3D/);
  assert.throws(()=>exportPackage([presets[0]],'pixi3d',undefined,{allLevels:true}),/Pixi3D/);
  assert.throws(()=>exportPackage([presets[0]],'pixi3d',undefined,{previous:{}}),/Pixi3D/);
  const store=workspace(temp());
  assert.throws(()=>store.inspectExport(['solar-vortex'],'pixi3d',{gameAudio:{mode:'stereo'}}),/Pixi3D/);
});

test('HTTP /api/export accepts pixi3d and returns a complete archive',async t=>{
  const app=server({},{}).listen(0,'127.0.0.1');
  await once(app,'listening');t.after(()=>app.close());
  const origin='http://127.0.0.1:'+app.address().port;
  const response=await fetch(origin+'/api/export',{method:'POST',headers:{origin,'content-type':'application/json'},
    body:JSON.stringify({project:presets[0],engine:'pixi3d'})});
  assert.equal(response.status,200);
  const zipBytes=Buffer.from(await response.arrayBuffer());
  assert.equal(zipBytes.readUInt32LE(0),0x04034b50);
  const unzipped=readZip(zipBytes);
  assert.ok(unzipped.get('TsubuNovaPixi3DNative.mjs')?.length>1000);
  assert.deepEqual(unzipped.get('TsubuNova.manifest.json'),exportPackage([presets[0]],'pixi3d').files.get('TsubuNova.manifest.json'));
});

test('MCP export_pixi3d and plan_export write and inspect compressed Pixi3D packages',async t=>{
  const dir=temp();
  const {call}=await connect(t,dir);
  const planned=await call('plan_export',{engine:'pixi3d',ids:['solar-vortex']});
  assert.equal(planned.engine,'pixi3d');
  const result=await call('export_pixi3d',{ids:['solar-vortex']});
  assert.match(result.path,/TsubuNova-Pixi3D-[a-f0-9]{20}\.zip$/);
  assert.equal(result.effects.length,1);
  const zip=readZip(readFileSync(result.path));
  assert.match(zip.get('TsubuNovaLibrary.mjs').toString(),/tsubunova\.pixi3d\/1/);
  assert.ok(WebAssembly.validate(zip.get('runtime/web/tsubunova.wasm')));
  // Raw projects from workspace are also included for playback without library bundling.
  assert.ok(zip.get('Projects/0.tsubunova.json').length>100);
});
