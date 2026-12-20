import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {readFileSync} from 'node:fs';
import {inflateSync} from 'node:zlib';
import {generate} from '../lib/ai.mjs';
import {server} from '../server.mjs';
import {metrics,tune,inspect,inspectSweep,directions,sampleTimes} from '../lib/quality.mjs';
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
const validPNG=()=>new Blob([Uint8Array.of(137,80,78,71,13,10,26,10)],{type:'image/png'});
const validMovie=()=>new Blob([Uint8Array.of(0,0,0,24),'ftypisom'],{type:'video/mp4'});
test('File signatures must agree with supported image and video types',async()=>{
  for(const type of ['image/png','image/jpeg','image/webp','video/mp4','video/webm','video/quicktime']) {
    await assert.rejects(referenceSheet(new Blob(['Not media'],{type})),/Could not read the reference/);
  }
  await assert.rejects(referenceSheet(new Blob([validPNG()],{type:'video/mp4'})),/Could not read the reference/);
});

test('Local images decode without a URL, videos seek nine times and both release resources',async t=>{
  for(const key of ['document','createImageBitmap']) {
    const previous=Object.getOwnPropertyDescriptor(globalThis,key);
    t.after(()=>{if(previous) Object.defineProperty(globalThis,key,previous);else delete globalThis[key];});
  }
  const positions=[],seeks=[];
  const canvas={
    getContext:()=>({fillRect(){},drawImage:(_, ...args)=>positions.push(args)}),
    toDataURL:()=> 'data:image/jpeg;base64,/9j/AA=='
  };
  let closed=0,reset=0;
  class Video extends EventTarget {
    videoWidth=1280;videoHeight=720;duration=9;
    set src(url) {
      assert.ok(url.startsWith('blob:'));
      this.dispatchEvent(new Event('loadeddata'));
    }
    set currentTime(t) {seeks.push(t);this.dispatchEvent(new Event('seeked'));}
    removeAttribute(key) {assert.equal(key,'src');}
    load() {reset++;}
  }
  globalThis.document={createElement:tag=>{
    if(tag==='canvas') return canvas;
    assert.equal(tag,'video');
    return new Video();
  }};
  globalThis.createImageBitmap=async blob=>{
    assert.equal(blob.type,'image/png');
    return {width:512,height:512,close(){closed++;}};
  };
  const make=t.mock.method(URL,'createObjectURL');
  const revoke=t.mock.method(URL,'revokeObjectURL');
  assert.equal(await referenceSheet(validPNG()),'/9j/AA==');
  assert.equal(closed,1);
  assert.equal(make.mock.callCount(),0);
  assert.deepEqual([canvas.width,canvas.height],[1024,768]);
  assert.deepEqual(positions.splice(0),[[128,0,768,768]]);
  await referenceSheet(validMovie());
  assert.equal(reset,1);
  assert.equal(revoke.mock.calls[0].arguments[0],make.mock.calls[0].result);
  assert.deepEqual([canvas.width,canvas.height],[1440,810]);
  assert.deepEqual(seeks,Array.from({length:9},(_,i)=>i+.5));
  assert.deepEqual(positions,Array.from({length:9},(_,i)=>[i%3*480,Math.floor(i/3)*270,480,270]));
  make.mock.mockImplementation(()=>'blob:https://unrelated.invalid/ref');
  await assert.rejects(referenceSheet(validMovie()),/Could not read the reference/);
  assert.equal(revoke.mock.callCount(),2);
  assert.equal(seeks.length,9);
});
for(const [id,[model,key,response]] of Object.entries(models)) {
  test(id+' review submits a local PNG, optional reference and metrics and validates the proposal',async()=>{
    const input={prompt:'締まりのある光',project:sample,reference:'/9j/AA=='};
    const review={image:Buffer.from('local'),meta:{frames:[{time:1.42}]}};
    const result=await generate(input,key,async(_url,opts)=>{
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
// An intentionally small spatial reference. Mean RGB per region tolerates
// individual pixel differences but detects missing cores or a flipped camera.
function regions(image,layout,row,column) {
  const rgb=inflateSync(image.subarray(41,41+image.readUInt32BE(33)));
  const {width,tileWidth:w,tileHeight:h,gutter}=layout;
  const x0=column*(w+gutter),y0=row*(h+gutter),out=[];
  for(let v=0;v<3;v++) for(let u=0;u<4;u++) {
    const sums=[0,0,0];
    for(let y=v*h/3;y<(v+1)*h/3;y++) for(let x=u*w/4;x<(u+1)*w/4;x++) {
      const i=(y0+y)*(width*3+1)+1+(x0+x)*3;
      for(let c=0;c<3;c++) sums[c]+=rgb[i+c];
    }
    out.push(...sums.map(count=>Math.round(count*12/(w*h))));
  }
  return out;
}
test('Detailed review checks all 36 views, including the dimmer left side of Crystal Vein near the end',async()=>{
  const p=JSON.parse(readFileSync(new URL('../examples/Stone.tsubunova.json',import.meta.url)));
  const {image,meta}=await inspectSweep(p);
  const {layout,frames,rows,lowest}=meta;
  assert.equal(frames.length,36);
  assert.equal(layout.rows,6);
  assert.equal(layout.columns,6);
  assert.deepEqual(rows.map(r=>r.time),sampleTimes(p));
  for(const [i,row] of rows.entries()) {
    const group=frames.slice(i*6,i*6+6);
    assert.equal(Math.max(...group.map(f=>f.relative)),1);
    assert.equal(Math.min(...group.map(f=>f.relative)),row.retention);
    assert.deepEqual(group.map(f=>f.direction),directions.map(d=>d.direction));
    assert.ok(group.every(f=>f.time===row.time));
  }
  assert.equal(lowest.time,3.6);
  assert.equal(lowest.direction,'left');
  assert.ok(Math.abs(lowest.retention-.357)<.01);
  const cases=[
    [1,0,[7,8,10,14,30,40,14,27,34,7,8,10,8,9,11,16,37,49,17,41,54,8,9,11,7,8,10,14,24,31,14,25,32,7,8,10]],
    [5,2,[7,8,10,20,26,36,20,26,39,7,8,10,8,9,11,38,52,80,26,35,55,8,9,11,7,8,11,26,36,58,18,24,37,7,8,10]],
    [5,3,[7,8,9,16,20,30,16,21,31,7,8,9,8,9,10,16,20,31,16,20,31,8,9,10,7,8,9,16,21,33,14,17,25,7,8,9]]
  ];
  for(const [row,col,reference] of cases) {
    const actual=regions(image,layout,row,col);
    assert.ok(actual.every((n,i)=>Math.abs(n-reference[i])<=3),'Inspect Crystal Vein row '+row+' column '+col);
  }
});
test('Sweep skips empty times in the minimum and supports cancellation and bounded input',async()=>{
  const p=structuredClone(sample);
  p.layers.forEach(l=>l.enabled=false);
  const {meta}=await inspectSweep(p,{width:128,directional:true});
  assert.equal(meta.lowest,null);
  assert.ok(meta.frames.every(f=>f.relative===null&&f.flags.includes('empty')));
  for(const options of [{width:512},{width:0},{directional:1}]) await assert.rejects(inspectSweep(p,options));
  const abort=new AbortController();
  const pending=inspectSweep(p,{signal:abort.signal});
  abort.abort();
  await assert.rejects(pending,{name:'AbortError'});
});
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
    async run(_input,review) {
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
  const detail=await (await post('inspect',{detailed:true})).json();
  assert.equal(detail.report.frames.length,36);
  assert.ok(detail.image.length);
  for(const args of [{time:1},{tune:true},{directional:'yes'}])
    assert.equal((await post('inspect',{detailed:true,...args})).status,400);
  const pinned=await (await post('inspect',{time:.311})).json();
  assert.ok(pinned.report.frames.slice(6).every(f=>f.time===.311));
  assert.ok(pinned.report.performance.screens>0);
  assert.equal((await post('inspect',{tune:true,profile:'unknown'})).status,400);
  const trial=await (await post('inspect',{tune:true,profile:'mobile',time:.311})).json();
  assert.equal(trial.report.views.time,.311);
  assert.equal((await post('inspect',{time:3})).status,400);
  assert.equal((await post('inspect',{tune:true,maxParticles:-1})).status,400);
  assert.equal(n,0);
  const r=await post('refine',{image:'ignore me'});
  assert.equal(r.status,200);assert.equal((await r.json()).diagnosis,out.diagnosis);
  assert.equal((await post('refine')).status,400);
  assert.equal(n,2);
});
