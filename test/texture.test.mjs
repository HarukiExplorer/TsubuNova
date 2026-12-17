import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {textureFixture} from './fixtures.mjs';
import {textureLength,storePixels,readTexture} from '../web/texture.mjs';
import {imageHeader} from '../web/image-import.mjs';
import {glazes} from '../web/model-panel.mjs';
import {shaderPlan} from '../web/shader.mjs';
import {camera,kernel,referenceFrame} from '../web/renderer.mjs';
import {entries} from '../lib/export.mjs';
import {mergeEdit} from '../web/editing.mjs';
import {requestText,quadCount,parseProject,serializeProject,validate} from '../web/project.mjs';
const wasm=readFileSync(new URL('../web/tsubunova.wasm',import.meta.url));

test('RGB and alpha masks are premultiplied and have a fixed canonical layout',()=>{
  const pixels=new Uint8ClampedArray(textureLength);
  assert.throws(()=>storePixels(pixels));
  pixels.set([50,80,100,255,16,205,240,128,80,50,255,0]);
  assert.deepEqual(Array.from(readTexture(storePixels(pixels)).slice(0,9)),[50,80,100,8,103,120,0,0,0]);
  assert.deepEqual(Array.from(readTexture(storePixels(pixels,true)).slice(0,9)),[255,255,255,128,128,128,0,0,0]);
  for(const input of [null,'A'.repeat(textureLength-4),'a'.repeat(textureLength-1)+'=',
    'a'.repeat(textureLength-1)+'\n','a'.repeat(textureLength-1)+'}']) assert.throws(()=>readTexture(input));
});

test('Read the real raster dimensions and reject cards as images, animations and oversized files',()=>{
  const png=Buffer.from('89504e470d0a1a0a0000000d494844520000000100000001080600000000000000000000014944415400000000000000000049454e4400000000','hex');
  assert.deepEqual(imageHeader(png,'png'),{size:[1,1],card:false});
  const chunk=Buffer.from('00000000746e504a00000000','hex');
  const card=Buffer.concat([png.subarray(0,-12),chunk,png.subarray(-12)]);
  assert.ok(imageHeader(card,'png').card);
  card.write('acTL',card.length-20);
  assert.throws(()=>imageHeader(card,'png'));
  png.writeUInt32BE(4097,20);
  assert.throws(()=>imageHeader(png,'png'));
  const web=Buffer.from('5249464616000000574542505650384c0a0000002f000000000000000000','hex');
  assert.deepEqual(imageHeader(web,'webp').size,[1,1]);
  assert.throws(()=>imageHeader(web.subarray(0,-1),'webp'));
  web.writeUInt32LE(4096,21);
  assert.throws(()=>imageHeader(web,'webp'));
  web.write('ANIM',12);
  assert.throws(()=>imageHeader(web,'webp'));
  assert.throws(()=>imageHeader(web,'png'));
});

test('Project files and edits retain the image but API prompts omit it',()=>{
  const p=textureFixture();
  const copy=parseProject(serializeProject(p));
  const [l]=copy.layers;
  const prompt=JSON.parse(requestText('edit',p));
  assert.ok(!('texture' in prompt.currentProject.layers[0]));
  assert.deepEqual(mergeEdit(p,prompt.currentProject),p);
  assert.deepEqual(copy,p);
  l.motion='rock';
  assert.throws(()=>validate(copy));
  l.motion='shader';
  copy.layers.push(l,l);
  assert.doesNotThrow(()=>validate(copy));
  copy.layers.push(l);
  assert.throws(()=>validate(copy));
  const other=structuredClone(l);delete other.texture;
  assert.equal(shaderPlan([{layers:[other,l]}]).programs.length,2);
});

test('Engine libraries carry numeric image data and need no separate file',()=>{
  const p=textureFixture();
  for(const engine of ['unreal','unity','godot']) {
    const files=entries([p],engine);
    const lib=[...files].find(([k])=>/TsubuNovaLibrary\.(cs|h)$/.test(k))[1].toString();
    assert.match(lib,engine==='unreal'?/unsigned char Image0_0/:/texture: new byte/);
    assert.ok(!lib.includes(p.layers[0].texture));
    assert.ok([...files].some(([k,b])=>k.endsWith('.json')&&b.toString().includes(p.layers[0].texture)));
  }
});

test('Every drawing material and surface has matching frame counts and nonzero colours',async()=>{
  const core=await kernel(wasm);
  for(const [i,surface] of ['shell','plane','petals'].entries()) {
    const p=textureFixture(surface);
    const layer=Object.assign(p.layers[0],Object.values(glazes)[i]);
    core.set(validate(p));
    const view=camera({yaw:.4,pitch:.17,zoom:1},p,72,72);
    const data=core.frame(p.seed,.55,view);
    assert.equal(data.length,quadCount(layer)*40);
    const pixels=referenceFrame(data,view,72,72,core);
    assert.ok(pixels.some(v=>v>50));
    assert.ok(core.frame(p.seed,3,view).every(v=>v===0));
    layer.enabled=false;
    core.set(validate(p));
    assert.equal(core.frame(p.seed,0,view).length,0);
  }
});
