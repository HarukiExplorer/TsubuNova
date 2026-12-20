import test from 'node:test';
import assert from 'node:assert/strict';
import {entries,archive} from '../lib/export.mjs';
import {presets} from '../web/presets.mjs';
import {server} from '../server.mjs';
import {once} from 'node:events';
import {spatialFixture} from './fixtures.mjs';
import {rockStarter} from '../web/shader.mjs';

const read=(map,file)=>map.get('Assets/TsubuNova/Resources/TsubuNova/'+file).toString();

test('Unity bundles one matching pass, with the same project shaders, sprites and runtime library',()=>{
  const p=spatialFixture();
  p.layers.find(l=>l.motion==='rock').shader=rockStarter;
  p.duration=.6;p.look.quality='low';p.lod={start:6,end:18};
  const clips=[p,presets[0]];
  const original=entries(clips,'unity');
  assert.deepEqual(entries(clips,'unity',{pipeline:'builtin'}),original);
  const component='Assets/TsubuNova/TsubuNovaEffect.cs';
  const player=original.get(component).toString();
  assert.match(player,/^namespace TsubuNova\s*\{/m);
  assert.match(player,/class TsubuNovaEffect : MonoBehaviour/);
  assert.match(read(original,'TsubuNovaParticle.shader'),/GrabPass/);
  for(const pipeline of ['urp','hdrp']) {
    const data=entries(clips,'unity',{pipeline});
    const shader=read(data,'TsubuNovaParticle.shader');
    assert.doesNotMatch(shader,/GrabPass|UnityCG|{{|tex2Dlod/);
    assert.match(shader,/TransformObjectToHClip/);
    assert.match(shader,/Blend One OneMinusSrcAlpha/);
    if(pipeline==='urp') {
      assert.match(shader,/UniversalPipeline[\s\S]+UniversalForwardOnly[\s\S]+SampleSceneColor/);
      assert.doesNotMatch(shader,/HDRenderPipeline|high-definition/);
    } else {
      assert.match(shader,/HDRenderPipeline[\s\S]+ForwardOnly[\s\S]+GetCurrentExposureMultiplier[\s\S]+SampleCameraColor/);
      assert.doesNotMatch(shader,/UniversalPipeline|pipelines\.universal/);
    }
    assert.match(read(data,'TsubuNovaSlice.cginc'),/SAMPLE_TEXTURE2D_LOD/);
    assert.doesNotMatch(read(data,'TsubuNovaSlice.cginc'),/tex2Dlod|sampler2D/);
    assert.match(data.get('README.txt').toString(),new RegExp(pipeline.toUpperCase()));
    assert.equal(data.get(component).toString(),'#define TSUBUNOVA_SRP\n'+player);
    for(const file of ['TsubuNovaOptics.cginc','TsubuNovaSprite.cginc'])
      assert.equal(read(data,file),read(original,file));
    const volume='Assets/TsubuNova/Resources/TsubuNova/Volume0.bytes';
    assert.ok(data.get(volume)?.length>16);
    for(const file of [volume,'Assets/TsubuNova/TsubuNovaLibrary.cs','Projects/0.tsubunova.json'])
      assert.deepEqual(data.get(file),original.get(file));
  }
});

test('editor ZIP matches the library export and rejects malformed pipeline options',async t=>{
  const app=server({},{}).listen(0,'127.0.0.1');
  await once(app,'listening');t.after(()=>app.close());
  const origin='http://127.0.0.1:'+app.address().port;
  const request=options=>fetch(origin+'/api/export',{method:'POST',headers:{origin,'content-type':'application/json'},
    body:JSON.stringify({project:presets[0],engine:'unity',options})});
  for(const pipeline of ['builtin','urp','hdrp']) {
    const response=await request({pipeline});
    assert.equal(response.status,200);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()),archive([presets[0]],'unity',{pipeline}));
  }
  for(const invalid of [{pipeline:'auto'},{pipeline:'__proto__'},{extra:'file'},null,[],{pipeline:12}])
    assert.throws(()=>entries([presets[0]],'unity',invalid));
  assert.equal((await request({pipeline:'unsupported'})).status,400);
});
