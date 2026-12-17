import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildShot} from '../web/action.mjs';
import {unpackBank,recordings} from '../web/foley.mjs';
import {gestures,layouts,score,styles} from '../web/score.mjs';
import {mixSound,waveFile,loudness} from '../web/mix.mjs';
import {generationSchema,requestText,validate} from '../web/project.mjs';
import {mergeEdit} from '../web/editing.mjs';

const bank=unpackBank(readFileSync(new URL('../web/foley.wav',import.meta.url)));
const cast=element=>buildShot({element}).project;
const peak=x=>x.reduce((a,b)=>Math.max(a,Math.abs(b)),0);

test('All automatic and explicit sounds use indexed recordings with bounded pitch and timing',()=>{
  let next=0;
  const used=new Set();
  for(const choices of Object.values(gestures)) for(const [options] of choices) {
    for(const name of options.split(' ')) {
      assert.ok(Object.hasOwn(bank,name));
      used.add(name);
    }
  }
  assert.equal(used.size,42);
  for(const [key,[start,length]] of Object.entries(recordings)) {
    assert.equal(start,next);
    assert.equal(length,bank[key].length);
    assert.ok(peak(bank[key])>.01);
    next+=length;
  }
  const projects=['flame','storm','frost'].map(cast);
  for(const index of [0,2,9]) {
    const first=projects.map(p=>score(p).find(e=>e.index===index).name);
    assert.equal(new Set(first).size,3);
  }
  for(const project of projects) {
    const mix=mixSound(project,bank);
    assert.ok(Math.abs(-21-mix.level)<.5);
    const events=score(project);
    const attack=events.find(e=>e.index===9);
    assert.ok(Math.abs(attack.start-buildShot().shot.end)<1e-5);
    for(const e of events) {
      assert.ok(e.start>=0&&e.end>e.start&&e.end<=project.duration);
      assert.ok(e.rate>0&&e.rate<10&&Number.isFinite(e.gain));
    }
  }
  const storm=score(projects[1]).find(e=>e.name==='thunder');
  assert.ok(storm.end-storm.start>1);
});

test('Seeded scheduling repeats exactly and styles remain comparable at a fixed listening angle',()=>{
  const p=cast('storm');
  const original=waveFile(mixSound(p,bank));
  assert.deepEqual(waveFile(mixSound(p,bank)),original);
  for(const [i,opt] of [{mix:{take:3}},{yaw:Math.PI},{solo:0}].entries())
    assert.ok(!Buffer.from(waveFile(mixSound(p,bank,opt))).equals(original),String(i));
  for(const style of styles) {
    const preview=mixSound(p,bank,{mix:{style}});
    assert.ok(Math.abs(preview.level+21)<1);
    assert.ok(preview.channels.every(x=>peak(x)>.01&&peak(x)<.759));
  }
  assert.throws(()=>mixSound(p,bank,{layout:'atmos'}));
  assert.throws(()=>mixSound(p,bank,{yaw:NaN}));
  assert.throws(()=>mixSound({...p,duration:31},bank));
});

test('Solo can expose a quiet duplicate, obeys muted layers and can bypass matching',()=>{
  const p=cast('storm');
  const first=p.layers[9];
  first.trigger=-1;
  p.layers=[first,structuredClone(first)];
  validate(p);
  assert.ok(score(p).every(e=>e.index===0));
  const isolated=mixSound(p,bank,{solo:1});
  assert.equal(isolated.events,3);
  assert.ok(isolated.level>-24);
  p.audio={match:false};
  p.layers[1].sfx={gain:-20};
  const quiet=mixSound(validate(p),bank,{solo:1});
  assert.ok(quiet.level<isolated.level-12);
  p.layers[1].enabled=false;
  assert.equal(mixSound(p,bank,{solo:1}).events,0);
  assert.throws(()=>validate({...p,audio:{match:1}}));
});

test('PCM WAV uses little-endian 24-bit samples and channels in mask order',()=>{
  const p=cast('frost');
  for(const [i,layout] of layouts.entries()) {
    const mix=mixSound(p,bank,{layout});
    const file=Buffer.from(waveFile(mix)),count=[2,6,12][i],offset=i?68:44;
    assert.equal(file.readUInt32LE(4),file.length-8);
    assert.equal(file.readUInt32LE(16),offset-28);
    assert.equal(file.readUInt16LE(20),i?65534:1);
    assert.equal(file.readUInt16LE(22),count);
    assert.equal(file.readUInt32LE(24),48000);
    assert.equal(file.readUInt16LE(34),24);
    if(i) assert.equal(file.readUInt32LE(40),i===1?0x3f:0x2d63f);
    assert.equal(file.readUInt32LE(offset-4),Math.round(p.duration*48000)*3*count);
    assert.equal(file.length,file.readUInt32LE(offset-4)+offset);
    for(const [ch,signal] of mix.channels.entries()) {
      assert.equal(Math.abs(signal.at(-1)),0);
      assert.ok(peak(signal)>.0001&&peak(signal)<.759);
      for(let j=113;j<signal.length;j+=4513) {
        assert.ok(Math.abs(file.readIntLE(offset+(j*count+ch)*3,3)/8388607-signal[j])<1/8388607);
      }
    }
  }
});

test('Gating preserves silence, excludes the LFE, and agrees with a 1 kHz reference tone',()=>{
  const tone=Float32Array.from({length:48000},(_,i)=>Math.sin(Math.PI*i/24)*.1);
  const empty=new Float32Array(tone.length);
  assert.equal(loudness([empty,empty,empty,tone,empty,empty]),-Infinity);
  assert.ok(Math.abs(loudness([tone,tone])+20)<.1);
  const p=cast('flame');
  for(const l of p.layers) l.sfx={voice:'silent'};
  const muted=mixSound(p,bank);
  assert.equal(muted.events,0);
  assert.equal(muted.level,-Infinity);
  assert.ok(muted.channels.every(x=>peak(x)===0));
});

test('Audio controls survive visual edits and stay outside AI generation requests',()=>{
  const p=cast('flame');
  p.audio={style:'game',take:5,attack:2,space:0};
  p.layers[0].sfx={voice:'steel',pitch:-12,gain:4.5,delay:.03,pan:-1};
  validate(p);
  const result=mergeEdit(p,cast('flame'));
  assert.deepEqual(result.layers[0].sfx,p.layers[0].sfx);
  assert.deepEqual(result.audio,p.audio);
  assert.doesNotMatch(requestText('blue glow',p),/"(?:sfx|audio)"/);
  assert.ok(!generationSchema.properties.audio&&!generationSchema.properties.layers.items.properties.sfx);
  for(const audio of [{take:8},{style:'other'},{space:3},{detail:-1},{path:'bad'}])
    assert.throws(()=>validate({...p,audio}));
  for(const sfx of [{voice:'__proto__'},{voice:'../file'},{pitch:20},{gain:7},{delay:-1},{pan:NaN}]) {
    p.layers[0].sfx=sfx;
    assert.throws(()=>validate(p));
  }
});
