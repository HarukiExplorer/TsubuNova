import test from 'node:test';
import assert from 'node:assert/strict';
import {movieAt,moviePlan,movieSound,movieView} from '../web/movie.mjs';
import {muxMovie} from '../web/movie-mux.mjs';
import {mixSound} from '../web/mix.mjs';
import {buildShot} from '../web/action.mjs';
import {unpackBank} from '../web/foley.mjs';
import {readFileSync} from 'node:fs';

const eye={yaw:0,pitch:.18,zoom:1.3,ortho:false,time:0};
const plan=(options,views)=>moviePlan(6,eye,views,options);

test('Movie crops keep the frame and sample clocks in step on each pass',()=>{
  for(const fps of [24,30,60]) {
    const p=plan({ratio:'vertical',mode:'orbit',fps,size:1080,start:1.2,end:3.103,loops:3,sound:true});
    assert.deepEqual([p.width,p.height,p.frames],[1080,1920,3*Math.round(1.903*fps)]);
    assert.equal(movieAt(p,0).time,1.2);
    assert.equal(movieAt(p,p.count).yaw,0);
    assert.ok(Math.abs(movieView(p,p.start+p.count/fps*.5).yaw-Math.PI)<1e-9);
    const a=new Float32Array(6*48000),b=a.slice();a[72000]=.8;b[72000]=.2;
    const {frames,data}=movieSound(p,[a,b]);
    assert.equal(frames,p.frames*48000/fps);
    for(let j=0;j<3;j++) {
      const pos=14400+j*frames/3;
      assert.equal(data[pos],a[72000]);
      assert.equal(data[pos+frames],b[72000]);
    }
  }
});

test('Saved camera marks are sorted, use the shortest arc and cannot mutate the shot',()=>{
  const first={...eye,time:1,yaw:3},last={...eye,time:3,yaw:-3};
  const p=plan({mode:'move',ratio:'square'},[last,null,first]);
  assert.equal(p.start,1);assert.equal(p.end,3);
  assert.equal(p.width,p.height);
  last.yaw=0;
  assert.equal(movieAt(p,0).yaw,3);
  assert.ok(Math.abs(Math.abs(movieAt(p,30).yaw)-Math.PI)<1e-8);
  assert.equal(movieAt(p,60).yaw,3);
  assert.throws(()=>plan({mode:'move'},[first]));
  assert.throws(()=>plan({mode:'move'},[first,{...last,ortho:true}]));
  for(const options of [{size:8192},{fps:120},{format:'mov'},{start:1,end:1},{sound:1},{end:7},{orbit:Infinity},
    {quality:'lossless'},{loops:5},{loops:1.5},{start:NaN}]) assert.throws(()=>plan(options));
  assert.throws(()=>moviePlan(30,eye,[],{loops:2}));
  assert.throws(()=>moviePlan(30,eye,[],{end:15.001,loops:2}));
  assert.throws(()=>movieSound(plan({sound:true}),[Float32Array.of(1),Float32Array.of(1)]));
  assert.throws(()=>moviePlan(1,{...eye,pitch:NaN}));
});

test('Panning follows the camera path when mixing a movie offline',()=>{
  const p=buildShot({element:'frost'}).project;
  const bank=unpackBank(readFileSync(new URL('../web/foley.wav',import.meta.url)));
  const still=mixSound(p,bank,{move:plan({})}),moving=mixSound(p,bank,{move:plan({mode:'orbit',end:2})});
  assert.ok(moving.channels[0].some((v,i)=>Math.abs(v-still.channels[0][i])>.08));
});

test('Movie files carry a seek index, offsets and the requested audio track only',async()=>{
  for(const format of ['mp4','webm']) for(const sound of [true,false]) {
    const p=plan({format,sound,end:1});
    const video=Array.from({length:30},(_,i)=>({bytes:Uint8Array.of(10,i,65),key:i===0,time:Math.round(1e6*i/30)}));
    const packet=format==='mp4'?1024:960;
    const audio=sound?Array.from({length:format==='mp4'?47:51},(_,i)=>({
      bytes:Uint8Array.of(i,27,34),key:true,time:Math.round(1e6*packet*i/48000)})):[];
    const meta={video:Uint8Array.of(1,66,0,42,255,225,0),
      audio:format==='mp4'?Uint8Array.of(17,144):Buffer.from('4f707573486561640102380180bb0000000000','hex')};
    const file=muxMovie(p,video,audio,meta),bytes=Buffer.from(await file.arrayBuffer());
    assert.equal(file.type,'video/'+format);
    if(format==='mp4') {
      assert.equal(bytes.toString('ascii',4,8),'ftyp');
      assert.ok(bytes.indexOf('moov')<bytes.indexOf('mdat'));
      assert.equal(bytes.includes('mp4a'),sound);
      const table=bytes.indexOf('stco');
      assert.equal(bytes.readUInt32BE(table+8),30);
      for(let i=0;i<30;i++) {
        const at=bytes.readUInt32BE(table+12+4*i);
        assert.ok(bytes.subarray(at,at+3).equals(video[i].bytes));
      }
    } else {
      assert.equal(bytes.readUInt32BE(0),0x1a45dfa3);
      assert.ok(bytes.includes('V_VP9'));
      assert.equal(bytes.includes('A_OPUS'),sound);
      assert.ok(bytes.lastIndexOf(Buffer.from('1c53bb6b','hex'))>bytes.indexOf(Buffer.from('1f43b675','hex')));
    }
    assert.throws(()=>muxMovie(p,video.slice(1),audio,meta));
    if(sound) assert.throws(()=>muxMovie(p,video,[{...audio[0],time:-56000},...audio.slice(1)],meta));
    video[2].time=0;
    assert.throws(()=>muxMovie(p,video,audio,meta));
  }
});
