import test from 'node:test';
import assert from 'node:assert/strict';
import {crc32,inflateSync} from 'node:zlib';
import {once} from 'node:events';
import {readFileSync} from 'node:fs';
import {server} from '../server.mjs';
import {renderCard} from '../lib/card.mjs';
import {maxCardBytes,parseCard} from '../web/card.mjs';
import {serializeProject,parseProject} from '../web/project.mjs';
import {preview} from '../mcp/preview.mjs';
import {presets} from '../web/presets.mjs';

const project=parseProject(readFileSync(new URL('../examples/AstralBloom.tsubunova.json',import.meta.url),'utf8'));
const view={time:1.12,yaw:Math.PI/4,pitch:0,zoom:.9,ortho:false};
const image=await renderCard(project,view);
const start=33;
function readPixels(bytes) {
  const offset=start+8;
  return inflateSync(bytes.subarray(offset,offset+bytes.readUInt32BE(start)));
}
function changePayload(bytes,fn) {
  const pos=start+12+bytes.readUInt32BE(start);
  const json=JSON.parse(bytes.toString('utf8',pos+8,pos+8+bytes.readUInt32BE(pos)));
  const encoded=Buffer.from(fn(json));
  const payload=Buffer.alloc(12+encoded.length);
  payload.writeUInt32BE(encoded.length);payload.write('tnPJ',4);
  encoded.copy(payload,8);
  payload.writeUInt32BE(crc32(payload.subarray(4,-4)),payload.length-4);
  return Buffer.concat([bytes.subarray(0,pos),payload,bytes.subarray(-12)]);
}

test('a 720p card preserves pixels, all layers and one camera mark',async()=>{
  assert.equal(image.readUInt32BE(16),1280);
  assert.equal(image.readUInt32BE(20),720);
  const plain=await preview(project,{size:720,...view,yaw:view.yaw*180/Math.PI,pitch:view.pitch*180/Math.PI});
  const pixels=readPixels(image);
  assert.equal(pixels.length,720*(1280*3+1));
  assert.ok(pixels.some(v=>v>100));
  assert.deepEqual(pixels,readPixels(plain.image));
  assert.throws(()=>parseCard(plain.image));
  const larger=Buffer.concat([Buffer.alloc(9),image]);
  const card=parseCard(larger.subarray(9));
  assert.deepEqual(card,{project,view});
  assert.equal(serializeProject(card.project),serializeProject(project));
  assert.deepEqual(await renderCard(card.project,card.view),image);
  assert.ok(image.length<maxCardBytes);
});

test('card metadata excludes unrelated state and display-only settings',async()=>{
  const p=structuredClone(presets[0]);
  p.name='夜光 · 빛';p.layers[1].enabled=false;p.layers[2].locked=true;
  p.lod={start:2,end:10};
  const slot={...view,ortho:true},privateText='not-part-of-the-project';
  const bytes=await renderCard(p,{...slot,settings:privateText,distance:30,savedViews:[view],history:[privateText]});
  assert.equal(bytes.includes(privateText),false);
  assert.deepEqual(parseCard(bytes),{project:p,view:slot});
  for(const input of [null,{...view,zoom:0},{...view,time:31},{...view,time:-2},{...view,pitch:NaN}])
    await assert.rejects(renderCard(project,input));
  await assert.rejects(renderCard({...p,settings:privateText},view));
});

test('card import checks size, structure, checksums, schema and shaders before changing a project',()=>{
  for(const bytes of [new Uint8Array(),new Uint8Array(maxCardBytes+1),image.subarray(0,-1),
    Buffer.concat([image,Buffer.alloc(1)]),Buffer.concat([image.subarray(0,-12),image.subarray(33)])])
    assert.throws(()=>parseCard(bytes));
  for(const i of [0,10,33,42,image.length-1,image.length-18]) {
    const bad=Buffer.from(image);bad[i]^=1;
    assert.throws(()=>parseCard(bad));
  }
  for(const change of [
    ()=>'{',()=>Buffer.from([255]),()=>Buffer.alloc(66*1024+1),
    p=>JSON.stringify({...p,version:2}),
    p=>JSON.stringify({...p,unrelated:'value'}),
    p=>JSON.stringify({...p,view:{...view,time:99}}),
    p=>{p.project.layers[0].count=20000;return JSON.stringify(p);},
    p=>{p.project.layers.find(l=>l.motion==='shader').shader='not a program';return JSON.stringify(p);}
  ]) assert.throws(()=>parseCard(changePayload(image,change)));
});

test('the local export worker returns image/png for cards and rejects bad times',async t=>{
  const app=server({},{}).listen(0,'127.0.0.1');
  t.after(()=>app.close());await once(app,'listening');
  const origin='http://127.0.0.1:'+app.address().port;
  const request=options=>fetch(origin+'/api/export',{method:'POST',headers:{origin,'content-type':'application/json'},
    body:JSON.stringify({project,engine:'card',options})});
  const response=await request(view);
  assert.equal(response.status,200);
  assert.equal(response.headers.get('content-type'),'image/png');
  assert.deepEqual(Buffer.from(await response.arrayBuffer()),image);
  assert.equal((await request({...view,time:42})).status,400);
});
