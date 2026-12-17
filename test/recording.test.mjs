import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {decodeRecording,clipRack,fileBudget} from '../web/recording.mjs';
import {mixSound,waveFile} from '../web/mix.mjs';
import {score} from '../web/score.mjs';
import {presets} from '../web/presets.mjs';
import {mergeEdit} from '../web/editing.mjs';
import {requestText,validate,parseProject,serializeProject} from '../web/project.mjs';

function tone({rate=48000,frames=Math.floor(rate*.25),channels=1,bits=16,kind=1,hz=440}={}) {
  const stride=bits*channels/8;
  const data=Buffer.alloc(44+frames*stride);
  data.write('RIFF');data.writeUInt32LE(data.length-8,4);
  data.write('WAVEfmt ',8);data.writeUInt32LE(16,16);
  data.writeUInt16LE(kind,20);data.writeUInt16LE(channels,22);
  data.writeUInt32LE(rate,24);data.writeUInt32LE(rate*stride,28);
  data.writeUInt16LE(stride,32);data.writeUInt16LE(bits,34);
  data.write('data',36);data.writeUInt32LE(data.length-44,40);
  for(let i=0;i<frames;i++) for(let c=0;c<channels;c++) {
    const x=Math.sin(2*Math.PI*hz*i/rate)*(c?.22:.38),p=44+i*stride+c*bits/8;
    if(kind===3) data.writeFloatLE(x,p);
    else if(bits===8) data[p]=128+Math.round(x*128);
    else data.writeIntLE(Math.round(x*2**(bits-1)),p,bits/8);
  }
  return data;
}
const max=signal=>signal.reduce((a,b)=>Math.max(a,Math.abs(b)),0);

test('Import signed PCM, unsigned 8-bit, float, and the editor’s own stereo WAV',()=>{
  for(const opts of [{bits:8},{bits:16},{bits:24},{bits:32},{bits:32,kind:3}]) {
    const data=decodeRecording(tone({...opts,channels:2}));
    assert.equal(data.length,2);
    assert.ok(Math.abs(max(data[1])-.22)<.005);
    assert.ok(Math.abs(max(data[0])-.38)<.005);
    const copy=decodeRecording(waveFile({channels:data,layout:'stereo'}));
    for(const i of [0,1]) assert.ok(copy[i].every((v,j)=>Math.abs(v-data[i][j])<.000001));
  }
});

test('Resampling keeps timing and rejects out-of-band energy',()=>{
  for(const rate of [8000,22050,44100,48000,96000]) {
    const [x]=decodeRecording(tone({rate}));
    assert.equal(x.length,Math.round(Math.floor(rate/4)*48000/rate));
    assert.ok(Math.abs(max(x)-.38)<.015);
    assert.ok(Math.abs(x[798]-Math.sin(2*Math.PI*440*798/48000)*.38)<.002);
  }
  const [hi]=decodeRecording(tone({rate:96000,hz:33000}));
  assert.ok(max(hi.subarray(100,-100))<.002);
});

test('Unsafe sizes, broken header fields, very long files, non-finite samples and disguised codecs fail',()=>{
  const wave=tone();
  for(const [p,n] of [[0,0],[4,4294967295],[16,2147483647],[20,6],[22,8],[24,120000],[28,6],[32,4],[34,18],[36,0],[40,4294967294]]) {
    const bad=Buffer.from(wave);
    bad.writeUInt32LE(n,p);
    assert.throws(()=>decodeRecording(bad));
  }
  const invalid=tone({kind:3,bits:32});invalid.writeFloatLE(NaN,56);
  const padded=Buffer.concat([wave,wave.subarray(36)]);
  padded.writeUInt32LE(padded.length-8,4);
  for(const b of [new Uint8Array(),new Uint8Array(fileBudget+1),invalid,padded,tone({rate:8000,frames:240001}),tone({frames:11})])
    assert.throws(()=>decodeRecording(b));
  const annotated=Buffer.concat([wave.subarray(0,36),Buffer.from('JUNK\x03\0\0\0abc\0'),wave.subarray(36)]);
  annotated.writeUInt32LE(annotated.length-8,4);
  assert.deepEqual(decodeRecording(annotated),decodeRecording(wave));
});

test('Recordings are content-addressed, bounded and recoverable without a path or uploader',async()=>{
  const rack=clipRack(),bytes=tone(),clip=await rack.link(bytes);
  assert.equal(clip.id,createHash('sha256').update(bytes).digest('hex'));
  assert.deepEqual(await rack.link(bytes,clip.id),clip);
  await assert.rejects(rack.link(tone({hz:900}),clip.id),/sound.other/);
  assert.deepEqual(rack.list(),[clip]);
  for(let i=0;i<23;i++) await rack.link(tone({hz:500+i,frames:600}));
  await assert.rejects(rack.link(tone({hz:1000})),/sound.full/);
  rack.forget(clip.id);
  assert.ok(!rack.samples.has(clip.id));
  assert.deepEqual(await rack.link(bytes),clip);
});

test('Linked audio survives edits without sending samples or fingerprints in AI prompts',async()=>{
  const rack=clipRack(),clip=await rack.link(tone({channels:2}));
  const p=structuredClone(presets[0]);
  p.layers=p.layers.slice(0,1);p.audio={space:0,match:false};
  const layer=p.layers[0];
  layer.sfx={voice:'sample',sample:clip.id,delay:.12,pan:.1};
  const saved=serializeProject(validate(p));
  assert.ok(!requestText('glow',p).includes(clip.id));
  assert.deepEqual(mergeEdit(p,parseProject(saved)).layers[0].sfx,layer.sfx);
  assert.throws(()=>mixSound(p,{}),/missing-sample/);
  const mix=()=>mixSound(p,{},{samples:rack.samples});
  assert.equal(score(p)[0].rate,1);
  const isolated=mix().channels[0];
  assert.equal(max(isolated.subarray(0,5500)),0);
  assert.ok(max(isolated)>.02);
  assert.equal(max(isolated.subarray(20000)),0);
  layer.sfx.repeat=true;
  assert.ok(score(p)[0].loop);
  assert.ok(max(mix().channels[0].subarray(20000))>.02);
  rack.forget(clip.id);
  assert.throws(mix,/missing-sample/);
  for(const sfx of [{voice:'sample'},{sample:clip.id},{voice:'auto',repeat:true},{voice:'sample',sample:'https://example.org/clip.wav'},{voice:'sample',sample:'../foo'},{voice:'sample',sample:'A'.repeat(64)}]) {
    layer.sfx=sfx;
    assert.throws(()=>validate(p));
  }
});
