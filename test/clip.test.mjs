import assert from 'node:assert/strict';
import test from 'node:test';
import {clipOverview,trimmedSource} from '../web/clip.mjs';
import {cueSheet,score} from '../web/score.mjs';
import {mixSound} from '../web/mix.mjs';
import {presets} from '../web/presets.mjs';
import {validate} from '../web/project.mjs';

const rate=48000,id='a'.repeat(64);
const blank=()=>new Float32Array(rate);
const signal=()=>Float32Array.from({length:rate},(_,i)=>i<8640||i>=12000?0:.2*Math.cos(i*.13));
function project(sfx={}) {
  const p=structuredClone(presets[0]);
  p.layers=[{...p.layers[0],delay:0,sfx:{voice:'sample',sample:id,...sfx}}];
  return p;
}
const mix=(p,clip)=>mixSound(validate(p),{},{mix:{space:0},samples:new Map([[id,[clip]]])}).channels[0];
const first=xs=>xs.findIndex(x=>Math.abs(x)>.0001);

test('the waveform sees a right-only transient and leaves silence alone',()=>{
  const x=signal(),source=[blank(),x],before=x.slice();
  const {peaks,seconds,hit,tail}=clipOverview(source);
  assert.equal(seconds,1);
  assert.equal(peaks.length,640);
  assert.equal(Math.max(...peaks),1);
  assert.equal(hit,.18);
  assert.equal(tail,.29);
  assert.equal(clipOverview([blank()]).hit,undefined);
  assert.equal(clipOverview([blank().fill(.000001)]).hit,undefined);
  const range=trimmedSource(source,{start:hit,end:tail});
  assert.equal(range[1].length,5280);
  assert.equal(range[1].buffer,x.buffer);
  assert.deepEqual(x,before);
});

test('trim, pitch and pre-roll advance playback without altering the original',()=>{
  const clip=signal(),before=clip.slice(),a=project(),b=project({trim:{start:.1785,end:.25}});
  assert.equal(first(mix(a,clip)),8640);
  assert.equal(first(mix(b,clip)),72);
  assert.equal(first(mix(project({...b.layers[0].sfx,repeat:true}),clip)),72);
  b.layers[0].delay=.5;
  assert.equal(first(mix(b,clip)),24072);
  b.layers[0].sfx.pitch=12;
  assert.equal(first(mix(b,clip)),24036);
  const early=project({delay:-.16});
  assert.equal(cueSheet(early)[0].start,0);
  assert.equal(score(early)[0].skip,.16);
  assert.equal(first(mix(early,clip)),960);
  assert.equal(first(mix(project({trim:{start:.1,end:.15}}),clip)),-1);
  assert.deepEqual(clip,before);
});

test('short negative-offset loops stay inside their selected samples at high pitch',()=>{
  const clip=signal(),trim={start:.2,end:.21};
  const p=project({trim,delay:-.5,pitch:12,repeat:true});
  const out=mix(p,clip);
  assert.ok(out.every(Number.isFinite));
  assert.ok(out.subarray(4800,5000).some(v=>Math.abs(v)>.001));
  p.layers[0].sfx.repeat=false;
  assert.equal(first(mix(p,clip)),-1);
});

test('reject invalid clip windows before mixing and never wrap a cut past the file',()=>{
  for(const trim of [{},{start:0},{end:1},{start:-1,end:1},{start:0,end:.0099},
    {start:0,end:31},{start:.2,end:.2},{start:1,end:.8},{start:0,end:1,path:'file'}])
    assert.throws(()=>validate(project({trim})));
  const p=project({trim:{start:.99,end:1.1}});
  assert.throws(()=>mix(p,signal()),/sound.badTrim/);
  p.layers[0].sfx={voice:'auto',trim:{start:0,end:.5}};
  assert.throws(()=>validate(p));
});
