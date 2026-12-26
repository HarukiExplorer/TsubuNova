import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync,readFileSync} from 'node:fs';
import {movieEncoder} from '../lib/movie-encoder.mjs';
import {prepareMovie,moviePcm,moviePixels} from '../lib/movie-frames.mjs';
import {skillSample} from '../web/skill-samples.mjs';
import {shotAudio} from '../web/shot-audio.mjs';
import {shotInput,shotMoment} from '../web/shot-record.mjs';
import {movieSound} from '../web/movie.mjs';
import {mixSound} from '../web/mix.mjs';
import {soundBank} from '../lib/game-audio.mjs';
import {connect,temp} from './mcp-client.mjs';

const input=()=>shotInput({hold:.69,branch:'guard',aim:[132,0,22]});

test('movie defaults to a silent CPU render and stops between frames',async()=>{
  const p=skillSample('thunder-lance');
  const movie=prepareMovie(p,null,{end:.5});
  const {width,height,fps,frames}=movie.plan;
  assert.deepEqual([width,height,fps,frames],[640,360,24,12]);
  assert.equal(moviePcm(movie),null);
  const cancel=new AbortController();
  const pixels=moviePixels(movie,cancel.signal);
  const result=await pixels.next();
  assert.equal(result.value.length,width*height*4);
  assert.equal(result.value[3],255);
  cancel.abort();
  await assert.rejects(pixels.next(),{name:'AbortError'});
});

test('the movie uses only the chosen branch and the editor sample clock, including slow motion',async()=>{
  const p=skillSample('thunder-lance');
  const movie=prepareMovie(p,input(),{
    ratio:'vertical',orbit:-125,rate:.5,fps:30,sound:true,start:1.7,end:2.6
  });
  const {plan,shot}=movie;
  assert.deepEqual([plan.width,plan.height,plan.frames],[360,640,27]);
  assert.deepEqual(shot.plan.parts.map(s=>s.signal),['charge','release','guard']);
  const mix=mixSound(p,soundBank(),{yaw:shotMoment(shot,0).view.yaw});
  const expected=movieSound(plan,shotAudio(shot,mix.channels));
  const pcm=moviePcm(movie);
  assert.equal(pcm.length,27*(48000/30)*2*4);
  assert.ok(expected.data.some(x=>x>.001));
  for(let i=0;i<expected.frames;i+=13) for(let ch=0;ch<2;ch++)
    assert.equal(pcm.readFloatLE(i*8+ch*4),expected.data[i+ch*expected.frames]);
  const frame=await moviePixels(movie,new AbortController().signal).next();
  assert.equal(frame.value.length,360*640*4);
  assert.ok(frame.value.some((x,i)=>i%4!==3&&x>50));
});

test('reject invalid timing, linked recordings and unknown options before any encoding',()=>{
  const p=skillSample('thunder-lance');
  for(const args of [{fps:23},{size:1600},{quality:'very fine'},{start:.3,end:.33},
    {end:12},{orbit:361},{sound:1},{ratio:'2:1'},{rate:.75}])
    assert.throws(()=>prepareMovie(p,input(),args));
  assert.throws(()=>prepareMovie(p,null,{rate:.25}),/replayId/);
  assert.throws(()=>prepareMovie(p,{...input(),hold:13},{rate:.25}),/30 seconds/);
  p.layers[0].sfx={voice:'sample'};
  assert.throws(()=>prepareMovie(p,input(),{sound:true}),/Relink/);
  assert.ok(prepareMovie(p,input(),{sound:false}));
});

test('MCP declines movie work without a dedicated local encoder and never accepts a path',async t=>{
  assert.equal(movieEncoder({}),null);
  assert.equal(movieEncoder({FFMPEG_PATH:process.execPath}),null);
  for(const v of ['ffmpeg','./ffmpeg',temp(),process.execPath+'.missing'])
    assert.equal(movieEncoder({TSUBUNOVA_MCP_FFMPEG:v}),null);
  const dir=temp(),{call,raw}=await connect(t,dir,'2025-06-18',{TSUBUNOVA_MCP_FFMPEG:''});
  assert.equal((await call('capabilities')).local.movie,false);
  const id='solar-vortex';
  const res=await raw('export_movie',{id});
  assert.ok(res.isError);
  assert.match(res.content[0].text,/TSUBUNOVA_MCP_FFMPEG/);
  for(const bad of [{path:'out.mp4'},{exe:'ffmpeg'},{end:31},{replayId:'../file'},
      {id:'../project'},{size:1280},{sound:'yes'},{fps:0}]) {
    const rejected=await raw('export_movie',{id,...bad});
    assert.ok(rejected.isError);
    assert.doesNotMatch(rejected.content[0].text,/Movie export is off/);
  }
  assert.deepEqual(readdirSync(dir),[]);
});

const exe=process.env.TSUBUNOVA_TEST_FFMPEG;
test('optional real MP4 through MCP with AAC and a stored shot',{skip:!exe},async t=>{
  const dir=temp(),{call}=await connect(t,dir,'2025-06-18',{TSUBUNOVA_MCP_FFMPEG:exe});
  const {id}=await call('skill',{sample:'thunder-lance'});
  const {replayId}=await call('replay',{id,branch:'guard',hold:.69,size:256});
  const result=await call('export_movie',{id,replayId,fps:30,start:.85,end:.95,sound:true});
  assert.equal(result.frames,3);
  assert.equal(result.duration,.1);
  assert.ok(result.path.endsWith('TsubuNova-Movie-'+result.sha256.slice(0,20)+'.mp4'));
  const file=readFileSync(result.path);
  assert.equal(file.length,result.bytes);
  assert.ok(file.indexOf('moov')>0&&file.indexOf('moov')<file.indexOf('mdat'));
  assert.ok(file.includes('avc1')&&file.includes('mp4a'));
  assert.ok(!file.includes(dir));
});
