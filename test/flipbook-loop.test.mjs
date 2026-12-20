import test from 'node:test';
import assert from 'node:assert/strict';
import {presets} from '../web/presets.mjs';
import {flipbookFiles} from '../lib/flipbook.mjs';

test('only a complete looping project produces a looping atlas',async()=>{
  const {duration}=presets[0];
  for(const [loop,range,expected] of [
    [true,{},true],[true,{start:0,end:duration},true],[false,{},false],
    [true,{start:duration/2},false],[true,{end:duration/2},false]
  ]) {
    const {data,manifest}=await flipbookFiles({...presets[0],loop},{frames:16,tile:128,...range});
    assert.equal(manifest.loop,expected);
    assert.equal(JSON.parse(data.get('Atlas.json')).loop,expected);
    assert.equal(JSON.parse(data.get('Project.tsubunova.json')).loop,loop);
  }
});

test('trim shares a symmetric crop across the clip and preserves every visible RGBA byte',async()=>{
  const opts={frames:16,tile:128,zoom:.25};
  const full=await flipbookFiles(presets[0],opts);
  const trimmed=await flipbookFiles(presets[0],{...opts,trim:true});
  const {manifest:m,pixels,data}=trimmed;
  const {inset,originalTile}=m.trim;
  assert.equal(originalTile,128);
  assert.equal(m.tile+2*inset,128);
  assert.ok(inset>0&&m.tile%4===0);
  assert.equal(m.width,m.tile*4);
  assert.equal(m.width,m.height);
  assert.equal(data.get('Atlas.png').readUInt32BE(16),m.width);
  assert.deepEqual(JSON.parse(data.get('Atlas.json')),m);
  const stride=4*m.width+1,fullStride=4*full.manifest.width+1;
  const reconstructed=Buffer.alloc(full.pixels.length);
  for(const c of m.cells) {
    const prior=full.manifest.cells[c.index];
    assert.equal(c.time,prior.time);
    assert.deepEqual(c.uv,[c.x/m.width,c.y/m.height,(c.x+c.width)/m.width,(c.y+c.height)/m.height]);
    assert.equal(c.width,m.tile-4);
    for(let row=-2;row<c.height+2;row++) {
      const at=(c.y+row)*stride+1+4*c.x;
      const to=(prior.y+inset+row)*fullStride+1+4*(prior.x+inset);
      pixels.copy(reconstructed,to-8,at-8,at+4*c.width+8);
    }
  }
  assert.deepEqual(reconstructed,full.pixels);
  await assert.rejects(flipbookFiles(presets[0],{...opts,trim:'on'}));
  const empty=structuredClone(presets[0]);
  for(const l of empty.layers) l.enabled=false;
  const blank=await flipbookFiles(empty,{...opts,trim:true});
  assert.equal(blank.manifest.tile,128);
  assert.equal(blank.manifest.trim.inset,0);
});
