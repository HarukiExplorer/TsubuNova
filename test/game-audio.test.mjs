import test from 'node:test';
import assert from 'node:assert/strict';
import {exportPackage,planExport} from '../lib/export.mjs';
import {soundBank} from '../lib/game-audio.mjs';
import {gameSettings,gameBytes,gamePcm} from '../web/game-sound.mjs';
import {editProject} from '../web/edit-commands.mjs';
import {skillSample} from '../web/skill-samples.mjs';
import {buildShot} from '../web/action.mjs';
import {mixSound,waveBuffer} from '../web/mix.mjs';
import {presets} from '../web/presets.mjs';
import {cueSheet} from '../web/score.mjs';

const spatial={mode:'spatial',nearMeters:2,farMeters:40},stereo={mode:'stereo'};
const render=(projects,mode,engine='unreal',update)=>exportPackage(projects,engine,undefined,update,{gameAudio:mode});
const sheet=out=>JSON.parse(out.files.get('TsubuNova.audio.json'));
const tiny=()=>({...structuredClone(presets[0]),duration:.5});
const frames=t=>Math.round(t*48000);

test('Game PCM is deterministic, signed, interleaved and exactly silent between events',()=>{
  const mix={channels:[Float32Array.of(1,-1,0,.5,0),Float32Array.of(-1,1,0,.25,0)],rate:48000};
  const raw=gamePcm(mix,2);
  assert.deepEqual(raw,gamePcm(mix,2));
  const bytes=Buffer.from(raw);
  assert.ok(bytes.readInt16LE(0)>=32766);
  assert.ok(bytes.readInt16LE(2)<=-32767);
  assert.equal(bytes.readInt32LE(8),0);
  assert.ok(Math.abs(bytes.readInt16LE(12)-16384)<=1);
  assert.ok(Math.abs(bytes.readInt16LE(14)-8192)<=1);
  const mono=Buffer.from(gamePcm(mix,1));
  assert.equal(mono.readInt32LE(0),0);
  assert.ok(Math.abs(mono.readInt16LE(6)-12288)<=1);
  assert.equal(mono.readInt16LE(8),0);
  assert.throws(()=>gamePcm(mix,6));
  assert.throws(()=>gamePcm({...mix,rate:44100},1));
  for(const args of [[1,0,16],[2,1.5,16],[1,100,24],[2,10,32],[6,10,16],[2,1440001,24]])
    assert.throws(()=>waveBuffer(...args));
});

test('Spatial game assets match the mixed soundtrack, Cast event offsets and manifest across targets',()=>{
  const {project:original,shot}=buildShot({element:'storm'});
  const project=editProject(original,{remove:[1]});
  project.layers[3].travel.toZ+=1;
  project.markers=[{name:'hold',time:.1,cue:{id:'charge',end:.4,loop:true}}];
  const pcm=gamePcm(mixSound(project,soundBank()),1);
  for(const target of ['unreal','unity','godot']) {
    const off=render([project],undefined,target);
    assert.ok(!off.files.has('TsubuNova.audio.json')&&!off.summary.gameAudio);
    const out=render([project],spatial,target);
    const info=sheet(out),clip=info.clips[0],wav=out.files.get(clip.file);
    assert.equal(info.format,'tsubunova.audio');assert.equal(info.version,1);
    assert.equal(clip.effectId,out.manifest.effects[0].effectId);
    assert.equal(clip.file,'Audio/Clip0.wav');
    assert.deepEqual(info.spatial,{nearMeters:2,farMeters:40,rolloff:'linear'});
    assert.equal(clip.events.launchSample,frames(shot.launch));
    assert.equal(clip.events.hitSample,frames(shot.end));
    assert.deepEqual(clip.events.named,[{id:'charge',startSample:4800,endSample:19200,loop:true}]);
    assert.equal(clip.events.tailSample,Math.max(...cueSheet(project).map(c=>frames(c.end))));
    assert.equal(clip.frames,frames(project.duration));
    assert.ok(out.files.get('Audio/CREDITS.txt').includes('CC0'));
    assert.ok(out.files.get('README.txt').includes('TsubuNova.audio.json'));
    assert.equal(wav.toString('ascii',0,4),'RIFF');
    assert.equal(wav.readUInt32LE(4),wav.length-8);
    assert.equal(wav.readUInt16LE(20),1);assert.equal(wav.readUInt16LE(22),1);
    assert.equal(wav.readUInt32LE(24),48000);
    assert.equal(wav.readUInt16LE(34),16);assert.equal(wav.readUInt32LE(40),clip.frames*2);
    assert.deepEqual(wav.subarray(44),Buffer.from(pcm));
    assert.ok(wav.subarray(44).some(n=>n));
    assert.equal(wav.length,out.summary.gameAudio.wavBytes);
    assert.ok(out.manifest.files[clip.file]);
    for(const [key,value] of off.files)
      if(!['TsubuNova.manifest.json','README.txt','Framing.cs'].includes(key)) assert.deepEqual(out.files.get(key),value);
  }
});

test('skill bindings select the same named 48 kHz segment across game packages',()=>{
  const p=skillSample('thunder-lance');
  p.skill.routes.guard='ground';
  for(const engine of ['unreal','unity','godot']) {
    const out=render([p],spatial,engine);
    const {events}=sheet(out).clips[0];
    assert.deepEqual(events.skill,p.skill);
    const ground=events.named.find(c=>c.id===events.skill.routes.guard);
    assert.equal(ground.startSample,frames(p.markers[4].time));
    assert.equal(ground.endSample,frames(p.markers[4].cue.end));
    assert.match(out.files.get('README.txt').toString(),/TriggerSkill\("guard"\) -> ground/);
  }
});

test('No phantom hit on misses, no out-of-range events or private names in a muted sheet',()=>{
  const miss=buildShot({lateral:90}).project;
  const p=tiny();
  p.markers=[{time:.1,name:'private'}];
  for(const l of p.layers) l.sfx={voice:'silent'};
  const short=buildShot({charge:.75}).project;short.duration=.5;
  const out=render([miss,p,short],stereo);
  const info=sheet(out),[a,b,c]=info.clips;
  assert.equal(info.spatial,null);
  assert.equal(a.events.hitSample,null);
  assert.ok(a.events.launchSample>0);
  assert.deepEqual(b.events,{launchSample:null,hitSample:null,tailSample:null});
  assert.equal(c.events.launchSample,null);assert.equal(c.events.hitSample,null);
  assert.ok(!JSON.stringify(info).includes('private'));
  const wav=out.files.get(b.file);
  assert.equal(wav.readUInt16LE(22),2);
  assert.equal(wav.length,gameBytes(.5,2));
  assert.ok(wav.subarray(44).every(n=>n===0));
});

test('One mix for all detail levels, stable order and explicit retirement for patches',()=>{
  const one=tiny(),two={...tiny(),name:'Second',seed:900};
  const levels=render([one],stereo,'unity',{allLevels:true});
  assert.equal(levels.summary.gameAudio.files,1);
  assert.equal(sheet(levels).clips.length,5);
  assert.ok(sheet(levels).clips.every(c=>c.file==='Audio/Clip0.wav'));
  assert.deepEqual(levels.files.get('Audio/Clip0.wav'),render([one],stereo).files.get('Audio/Clip0.wav'));
  const full=render([one,two],spatial),update={previous:full.manifest,changesOnly:true};
  const patch=(mode,opts=update)=>render([two,one],mode,'unreal',opts);
  assert.deepEqual(patch(spatial).summary.changed,[]);
  const tune=patch({...spatial,farMeters:15});
  assert.ok(tune.summary.changed.includes('TsubuNova.audio.json'));
  assert.ok(!tune.summary.changed.some(name=>name.endsWith('.wav')));
  assert.deepEqual(sheet(tune).clips.map(c=>c.effectId),sheet(full).clips.map(c=>c.effectId));
  assert.deepEqual(patch().summary.retired.sort(),['Audio/CREDITS.txt','Audio/Clip0.wav','Audio/Clip1.wav','TsubuNova.audio.json']);
  for(const name of ['Audio/Other.wav','Audio/Clip2.wav','Audio/Clip00.wav','Audio/Clip0.wav.bak']) {
    const bad=structuredClone(update);bad.previous.files[name]='a'.repeat(64);
    assert.throws(()=>patch(undefined,bad));
  }
});

test('Check settings, linked sources and WAV budgets before rendering any assets',()=>{
  for(const bad of [null,'stereo',[],{}, {...stereo,nearMeters:1},{...spatial,nearMeters:.01},
    {...spatial,farMeters:2},{...spatial,farMeters:2.000000001},{...spatial,farMeters:1001},{...spatial,nearMeters:NaN},{...spatial,file:'sound.wav'}])
    assert.throws(()=>gameSettings(bad));
  const plan=(items,mode)=>planExport(items,'godot',undefined,undefined,{gameAudio:mode});
  const p=tiny();
  assert.equal(plan([p],stereo).gameAudio.wavBytes,44+24000*4);
  p.layers[0].sfx={voice:'sample',sample:'a'.repeat(64)};
  assert.throws(()=>plan([p],spatial),/WAV/);
  assert.throws(()=>render([p],stereo),/WAV/);
  assert.equal(plan([p]).gameAudio,undefined);
  const many=Array.from({length:12},(_,i)=>({...tiny(),duration:30,name:'Effect '+i}));
  assert.throws(()=>plan(many,stereo),/64 MiB/);
  assert.equal(plan(many,spatial).gameAudio.files,12);
});
