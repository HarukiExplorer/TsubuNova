import assert from 'node:assert/strict';
import test from 'node:test';
import {colors,flatTone,voiceProcessor} from '../web/tone.mjs';
import {mixSound,auditionGains,waveFile,loudness} from '../web/mix.mjs';
import {score} from '../web/score.mjs';
import {presets} from '../web/presets.mjs';
import {validate} from '../web/project.mjs';

const rate=48000;
const sine=(hz,amp)=>Float32Array.from({length:rate},(_,i)=>amp*Math.sin(2*Math.PI*hz*i/rate));
function delta(tone,hz) {
  const p=voiceProcessor(tone),source=sine(hz,.1);
  let a=0,b=0;
  for(let i=0;i<source.length;i++) {
    const x=source[i];
    p.process(x,x);
    if(i<4800) continue;
    a+=x*x;b+=p.x*p.x;
    assert.equal(p.x,p.y);
  }
  return 10*Math.log10(b/a);
}

test('shelves meet their gain and midpoint without coloring the opposite end',()=>{
  assert.equal(voiceProcessor(flatTone),null);
  assert.ok(Math.abs(delta({bass:6},30)-6)<.05);
  assert.ok(Math.abs(delta({bass:6},150)-3)<.01);
  assert.ok(Math.abs(delta({bass:6},4000))<.01);
  assert.ok(Math.abs(delta({treble:-6},15000)+6)<.05);
  assert.ok(Math.abs(delta({treble:-6},4500)+3)<.01);
  assert.ok(Math.abs(delta({treble:-6},250))<.01);
});

test('a single envelope preserves stereo balance, attack and release',()=>{
  const p=voiceProcessor({ratio:4});
  p.process(1,-.25);
  assert.ok(p.x>.99);
  for(let i=0;i<rate/4;i++) p.process(1,-.25);
  assert.ok(Math.abs(20*Math.log10(p.x)+13.5)<.01);
  assert.equal(p.x,-4*p.y);
  for(let i=0;i<rate;i++) p.process(.01,0);
  assert.ok(Math.abs(p.x-.01)<.00001);
  assert.equal(p.y,0);
});

test('preview normalization compares levels, caps gain and does not edit sources',()=>{
  for(const amp of [.05,.2,.8]) {
    const x=sine(900,amp),before=x.slice(),a=auditionGains([x]);
    const y=x.map(v=>v*a.matched);
    assert.ok(Math.abs(loudness([y,y])+23)<.01);
    assert.equal(a.raw,.7);
    assert.deepEqual(x,before);
  }
  const quiet=sine(250,.0008),loud=sine(440,2);
  assert.ok(auditionGains([quiet]).matched<=4);
  const {matched,raw}=auditionGains([loud]);
  assert.ok(matched<=.4&&raw<=.4);
  assert.equal(auditionGains([new Float32Array(1024)]).matched,.7);
});

test('per-voice EQ and send are opt-in and the default mix stays byte identical',()=>{
  const p=structuredClone(presets[0]),id='b'.repeat(64);
  p.duration=1;p.layers=[{...p.layers[0],sfx:{voice:'sample',sample:id}}];
  const s=p.layers[0].sfx,samples=new Map([[id,[sine(75,.25)]]]);
  const audio=()=>waveFile(mixSound(validate(p),{},{match:false,samples}));
  const dry=audio();s.tone=flatTone;
  assert.deepEqual(audio(),dry);
  const room=score(p)[0].room;
  s.tone=colors.weight;
  assert.equal(score(p)[0].room,room*.65);
  assert.notDeepEqual(audio(),dry);
  s.tone={send:0};
  assert.equal(score(p)[0].room,0);
  assert.notDeepEqual(audio(),dry);
  for(const invalid of [{bass:13},{treble:-13},{ratio:.5},{send:2.5},{delay:2},{bass:NaN}]) {
    s.tone=invalid;assert.throws(()=>validate(p));
  }
});
