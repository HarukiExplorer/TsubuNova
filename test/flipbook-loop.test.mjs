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
