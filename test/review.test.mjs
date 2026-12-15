import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {generate} from '../lib/ai.mjs';
import {server} from '../server.mjs';
import {metrics,tune,inspect,sampleTimes} from '../lib/quality.mjs';
import {total} from '../web/project.mjs';
import {presets} from '../web/presets.mjs';
import {referenceSheet} from '../web/review.mjs';
const sample=presets[1];
const out={diagnosis:'発光を抑えました',finish:false,project:structuredClone(sample)};
out.project.layers[0].glow=.5;
const text=JSON.stringify(out);
const models={
  openai:['gpt-6.3-astra','sk-review-fake',{output_text:text}],
  claude:['claude-sonnet-5-5','sk-ant-review-fake',{content:[{type:'text',text}]}],
  gemini:['gemini-4-neon','AIza-review-fake',{steps:[{type:'model_output',content:[{type:'text',text}]}]}]
};
test('Reference previews require a local image or video blob before touching the DOM',async()=>{
  for(const source of ['https://example.invalid/ref.png',{type:'image/png'},new Blob([],{type:'text/plain'}),new Blob([],{type:'image/svg+xml'}),new Blob([],{type:'video/unknown'}),new Blob([],{type:'application/json'})])
    await assert.rejects(referenceSheet(source),/Could not read the reference/);
});
test('Local reference decoding centers an image and packs nine video frames independently of the quality report',async t=>{
  const previous=Object.getOwnPropertyDescriptor(globalThis,'document');
  t.after(()=>{if(previous) Object.defineProperty(globalThis,'document',previous);else delete globalThis.document;});
  const positions=[],seeks=[];
  const canvas={
    getContext:()=>({fillRect(){},drawImage:(_, ...args)=>positions.push(args)}),
    toDataURL:()=> 'data:image/jpeg;base64,/9j/AA=='
  };
  class Media extends EventTarget {
    naturalWidth=512;naturalHeight=512;videoWidth=1280;videoHeight=720;duration=9;
    constructor(tag) {super();this.tag=tag;}
    set src(url) {
      assert.ok(this.tag==='video'||this.tag==='img');
      assert.ok(url.startsWith('blob:'));
      this.dispatchEvent(new Event(this.tag==='video'?'loadeddata':'load'));
    }
    set currentTime(t) {seeks.push(t);this.dispatchEvent(new Event('seeked'));}
    removeAttribute() {}
    load() {}
  }
  globalThis.document={createElement:tag=>tag==='canvas'?canvas:new Media(tag)};
  assert.equal(await referenceSheet(new Blob([],{type:'image/png'})),'/9j/AA==');
  assert.deepEqual([canvas.width,canvas.height],[1024,768]);
  assert.deepEqual(positions.splice(0),[[128,0,768,768]]);
  await referenceSheet(new Blob([],{type:'video/mp4'}));
  assert.deepEqual([canvas.width,canvas.height],[1440,810]);
  assert.deepEqual(seeks,Array.from({length:9},(_,i)=>i+.5));
  assert.deepEqual(positions,Array.from({length:9},(_,i)=>[i%3*480,Math.floor(i/3)*270,480,270]));
});
for(const [id,[model,key,response]] of Object.entries(models)) {
  test(id+' review submits a local PNG, optional reference and metrics and validates the proposal',async()=>{
    const input={prompt:'締まりのある光',project:sample,reference:'/9j/AA=='};
    const review={image:Buffer.from('local'),meta:{frames:[{time:1.42}]}};
    const result=await generate(input,key,async(url,opts)=>{
      assert.ok(!opts.body.includes(key));
      const body=JSON.parse(opts.body);
      const blocks=id==='claude'?body.messages[0].content:id==='openai'?body.input[0].content:body.input;
      assert.equal(blocks.length,3);
      const images=blocks.filter(x=>x.type.endsWith('image'));
      assert.equal(images.length,2);
      assert.match(JSON.stringify(images[0]),/image\/png/);
      assert.match(JSON.stringify(images[0]),/bG9jYWw=/);
      assert.match(JSON.stringify(images[1]),/image\/jpeg/);
      assert.match(JSON.stringify(blocks),/1\.42/);
      const schema=body.text?.format.schema??body.output_config?.format.schema??body.response_format.schema;
      assert.ok(schema.properties.project.properties.layers.items.required.includes('keys'));
      return Response.json(response);
    },id,model,review);
    assert.deepEqual(result,out);
    await assert.rejects(generate({...input,reference:'https://example.invalid/'},key,()=>assert.fail(),id,model,review),/reference image/);
  });
}
test('Local review flags empty clips, cut tails and clipping. Optimization respects budgets',async()=>{
  const rgb=new Uint8Array(80*40*4).fill(255),white=metrics(rgb,80,40);
  assert.equal(white.white,1);assert.equal(white.coverage,1);
  const p=structuredClone(sample);p.layers.forEach(l=>l.delay=p.duration);
  const {meta}=await inspect(p,{width:160});
  assert.deepEqual(meta.frames.map(f=>f.coverage),Array(12).fill(0));
  assert.ok(meta.warnings.some(w=>w.code==='late'));
  assert.ok(meta.warnings.some(w=>w.code==='empty'));
  assert.ok(total(tune(p,meta,30))<=30);
  assert.ok(sampleTimes(p).every(t=>t<=p.duration));
});
test('Inspection is local, one explicit refine call sends locally recomputed evidence, invalid remote results are rejected',async t=>{
  let n=0;
  const api=server({},{
    async run(input,review) {
      n++;
      assert.ok(review.image.subarray(1,4).toString()==='PNG');
      assert.equal(review.meta.frames.length,12);
      return n===1?out:{...out,project:{...out.project,layers:[]}};
    }
  });
  api.listen(0,'127.0.0.1');await once(api,'listening');t.after(()=>api.close());
  const origin='http://127.0.0.1:'+api.address().port;
  const post=(name,args={})=>fetch(origin+'/api/'+name,{method:'POST',headers:{origin,'content-type':'application/json'},
    body:JSON.stringify({project:sample,prompt:'炎',...args})});
  const check=await fetch(origin+'/api/check-angles',{method:'POST',headers:{origin,'content-type':'application/json'},
    body:JSON.stringify(sample)});
  assert.equal(check.status,200);
  const local=await check.json();
  assert.ok(local.retention>.12&&local.retention<=1);
  assert.ok(!('image' in local));
  assert.equal((await post('inspect')).status,200);
  const pinned=await (await post('inspect',{time:.311})).json();
  assert.ok(pinned.report.frames.slice(6).every(f=>f.time===.311));
  assert.equal((await post('inspect',{time:3})).status,400);
  assert.equal((await post('inspect',{tune:true,maxParticles:-1})).status,400);
  assert.equal(n,0);
  const r=await post('refine',{image:'ignore me'});
  assert.equal(r.status,200);assert.equal((await r.json()).diagnosis,out.diagnosis);
  assert.equal((await post('refine')).status,400);
  assert.equal(n,2);
});
