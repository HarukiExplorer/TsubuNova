import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {importModel,modelBytes} from '../web/model-import.mjs';
import {packMesh,readMesh} from '../web/geometry.mjs';
import {checkAngles} from '../lib/quality.mjs';
import {modelFixtures,spatialFixture} from './fixtures.mjs';
import {kernel} from '../web/renderer.mjs';
import {rockOBJ} from '../web/mesh.mjs';
import {entries} from '../lib/export.mjs';
import {parseProject,quadCount,requestText,serializeProject,validate} from '../web/project.mjs';
import {mergeEdit} from '../web/editing.mjs';

const bytes=text=>new TextEncoder().encode(text).buffer;
const wasm=readFileSync(new URL('../web/tsubunova.wasm',import.meta.url));
const obj=bytes('mtllib ignored.mtl\nv 0 1 0\nv 1 0 0\nv 0 0 1\nv 0 0 0\nf 1/1 2/2 3/3\nf -4 -2 -1');
const one=importModel(obj,'obj');
const points=[[0,1,0],[1,0,0],[0,0,1],[0,0,0]];
function glb(change=()=>{}) {
  const data=Buffer.alloc(76);
  points.forEach((p,i)=>p.forEach((x,j)=>data.writeFloatLE(x,16*i+4+4*j)));
  [0,1,2,0,2,3].forEach((x,i)=>data.writeUInt16LE(x,64+i*2));
  const doc={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{children:[1]},{mesh:0}],
    meshes:[{primitives:[{attributes:{POSITION:0},indices:1}]}],
    buffers:[{byteLength:data.length}],
    bufferViews:[{buffer:0,byteLength:64,byteStride:16},{buffer:0,byteOffset:64,byteLength:12}],
    accessors:[{bufferView:0,byteOffset:4,count:4,componentType:5126,type:'VEC3'},
      {bufferView:1,count:6,componentType:5123,type:'SCALAR'}]};
  change(doc,data);
  const raw=JSON.stringify(doc);
  const json=Buffer.from(raw.padEnd(Math.ceil(raw.length/4)*4));
  const file=Buffer.alloc(28+json.length+data.length);
  [0x46546c67,2,file.length,json.length,0x4e4f534a].forEach((n,i)=>file.writeUInt32LE(n,i*4));
  json.copy(file,20);file.writeUInt32LE(data.length,20+json.length);
  file.writeUInt32LE(0x004e4942,24+json.length);
  data.copy(file,28+json.length);
  return file.buffer.slice(file.byteOffset,file.byteOffset+file.length);
}
test('Embedded GLB positions, indexed OBJ, axis conversion and scene transforms agree',()=>{
  const ids=[0,1,2,0,2,3];
  assert.equal(one,packMesh(points,ids));
  assert.equal(importModel(glb(),'glb',false),one);
  assert.equal(importModel(glb(),'glb'),importModel(obj,'obj',true));
  assert.notEqual(importModel(glb(),'glb'),one);
  const turned=glb(d=>{
    d.nodes[0].translation=[4,2,1];
    d.nodes[0].rotation=[0,0,1,0];
    d.nodes[1].scale=[-2,1,1];
  });
  assert.equal(importModel(turned,'glb',false),packMesh(points.map(([x,y,z])=>[2*x,-y,z]),[0,2,1,0,3,2]));
  const direct=glb(d=>{
    delete d.meshes[0].primitives[0].indices;
    d.accessors[0].count=3;
  });
  assert.equal(readMesh(importModel(direct,'glb')).faces,1);
  assert.equal(readMesh(importModel(bytes('v 0 0 0\nv 1 0 0\nv 1 0 1\nv 0 0 1\nf 1 2 3 4'),'obj')).faces,2);
});
test('Reject bad geometry, unsupported resources and unbounded scene work before applying',()=>{
  for(const edit of [
    d=>d.nodes[0].children.push(0),d=>d.nodes[0].children.push(1),
    d=>d.nodes[1].mesh=99,d=>d.buffers[0].uri='external.bin',
    d=>d.skins=[{}],d=>d.meshes[0].primitives[0].mode=5,d=>d.asset.version='1.0',
    d=>d.accessors[0].sparse={},d=>d.accessors[0].count=1e9,d=>d.accessors[0].count=5,
    d=>d.accessors[1].byteOffset=1,d=>d.bufferViews[0].byteStride=10,d=>d.bufferViews[1].byteLength=13,
    (_d,data)=>data.writeFloatLE(NaN,4),(_d,data)=>data.writeUInt16LE(9,64)
  ]) assert.throws(()=>importModel(glb(edit),'glb'));
  for(const bad of [new ArrayBuffer(modelBytes+1),bytes('f 1 2 3'),bytes('v 0 0 0\n'.repeat(2049)),bytes('v NaN 0 0\nv 1 0 0\nv 0 0 0\nf 1 2 3')])
    assert.throws(()=>importModel(bad,'obj'));
  assert.throws(()=>importModel(obj,'gltf'));
  assert.throws(()=>packMesh(points,[0,1,1]));
  for(const bad of ['',one.slice(0,-4),one+'=',one.replace(/^./,'!'),'AAAA'.repeat(12000)]) assert.throws(()=>readMesh(bad));
  const unsafe=Buffer.from(one,'base64');
  unsafe.writeUInt16LE(65535,unsafe.length-2);
  const p=spatialFixture();
  p.layers[1].mesh=unsafe.toString('base64');
  assert.throws(()=>validate(p));
  delete p.layers[1].mesh;p.layers[0].mesh=one;
  assert.throws(()=>validate(p));
});
test('Projects keep geometry locally across edits and currentProject prompts omit the bytes',()=>{
  const p=spatialFixture(),candidate=structuredClone(p);
  p.layers[1].mesh=one;
  assert.deepEqual(parseProject(serializeProject(p)),p);
  assert.ok(!requestText('light',p).includes(one));
  assert.equal(mergeEdit(p,candidate).layers[1].mesh,one);
  assert.equal(quadCount(p.layers[1]),2);
});
test('An entire generated rock can be reimported and exported without degenerate companion triangles',async()=>{
  const p=spatialFixture(),core=await kernel(wasm);
  const original=rockOBJ(core,p,1);
  const mesh=importModel(bytes(original),'obj');
  assert.equal(readMesh(mesh).points,1538);
  p.layers[1].mesh=mesh;
  validate(p);
  assert.equal(quadCount(p.layers[1]),3072);
  const roundTrip=rockOBJ(core,p,1);
  assert.equal(roundTrip.split('\n').filter(x=>x.startsWith('f ')).length,3072);
  assert.equal(readMesh(importModel(bytes(roundTrip),'obj')).faces,3072);
  const big=structuredClone(p);
  big.layers.push({...p.layers[1]});
  assert.throws(()=>validate(big));
  assert.equal(rockOBJ(core,spatialFixture(),1),original);
});
test('All three exports carry a native mesh, an editable project and the same OBJ surface',async()=>{
  const p=spatialFixture();delete p.look;
  p.layers[1].mesh=one;
  const surface=rockOBJ(await kernel(wasm),p,1);
  assert.equal(surface.split('\n').filter(x=>x.startsWith('f ')).length,2);
  for(const engine of ['unreal','unity','godot']) {
    const files=entries([p],engine);
    assert.equal(files.get('Meshes/0-Rock-1.obj').toString(),surface);
    assert.ok([...files].some(([k,b])=>k.endsWith('.json')&&b.toString().includes(one)));
    const lib=[...files].find(([k])=>/TsubuNovaLibrary\.(cs|h)$/.test(k))[1].toString();
    assert.match(lib,engine==='unreal'?/Mesh0_1XYZ/:/meshPoints: new float/);
    assert.ok(!lib.includes(one));
  }
});

test('Each starting material keeps an imported solid visible from all six principal directions',async()=>{
  for(const project of modelFixtures()) {
    const result=await checkAngles(project);
    assert.deepEqual(result.warnings,[],project.name);
    assert.ok(result.retention>=.18,project.name);
  }
});
