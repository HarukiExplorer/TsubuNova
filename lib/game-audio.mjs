import {readFileSync} from 'node:fs';
import {formats} from '../web/formats.mjs';
import {sampleRate,unpackBank} from '../web/foley.mjs';
import {gameBytes,gameFrames,gamePcm,gameSettings,maxGameAudio} from '../web/game-sound.mjs';
import {tr} from '../web/i18n.mjs';
import {gameCues} from '../web/timeline-range.mjs';
import {castEventTime} from '../web/cast.mjs';
import {mixSound,waveBuffer} from '../web/mix.mjs';
import {cueSheet} from '../web/score.mjs';

let bank;
export function soundBank() {
  return bank??=unpackBank(readFileSync(new URL('../web/foley.wav',import.meta.url)));
}

function recordingPcm(tracks,mix,channels) {
  const linked=tracks.some(t=>t.cues.some(c=>c.kind==='sample'));
  if(!linked) {
    if(mix!==undefined) throw Error(tr('gameAudio.invalidMix'));
    return;
  }
  if(mix===undefined) throw Error(tr('gameAudio.recording'));
  if(!mix||mix.consent!==true) throw Error(tr('gameAudio.permission'));
  const length=tracks[0].frames*channels*2;
  if(tracks.length!==1||Object.keys(mix).length!==2||
     typeof mix.pcm!=='string'||mix.pcm.length!==Math.ceil(length/3)*4)
    throw Error(tr('gameAudio.invalidMix'));
  const pcm=Buffer.from(mix.pcm,'base64');
  if(pcm.length!==length||pcm.toString('base64')!==mix.pcm) throw Error(tr('gameAudio.invalidMix'));
  return pcm;
}

function trackInfo(p,file) {
  const frames=gameFrames(p.duration);
  const cues=cueSheet(p).map(({index,start,end,kind,loop})=>({
    layer:index,kind,loop,startSample:gameFrames(start),endSample:gameFrames(end)
  }));
  function at(hit) {
    const t=castEventTime(p,hit);
    return t===null?null:Math.min(frames-1,gameFrames(t));
  }
  const events={launchSample:at(false),hitSample:at(true),
    tailSample:cues.length?Math.max(...cues.map(c=>c.endSample)):null};
  const named=gameCues(p);
  if(named.length) events.named=named.map(({id,start,end,loop})=>({
    id,startSample:gameFrames(start),endSample:gameFrames(end),loop
  }));
  if(p.skill) events.skill=structuredClone(p.skill);
  return {file,frames,loop:p.loop,events,cues};
}

// Resolve the plan before generating fields, meshes or any PCM. Detail
// variants can drop visual layers, but always play the same original score.
export function audioPlan(inputs,plan,settings,recordingMix) {
  if(recordingMix!==undefined&&settings===undefined) throw Error(tr('gameAudio.invalidMix'));
  if(settings===undefined) return;
  const {mode,channels,spatial}=gameSettings(settings);
  const sources=plan.levels?[inputs[0]]:plan.projects;
  const wavBytes=sources.reduce((n,p)=>n+gameBytes(p.duration,channels),0);
  if(wavBytes>maxGameAudio) throw Error(tr('gameAudio.limit'));
  const tracks=sources.map((p,i)=>trackInfo(p,'Audio/Clip'+i+'.wav'));
  const pcm=recordingPcm(tracks,recordingMix,channels);
  const clips=plan.effects.map(({index,effectId})=>({
    index,effectId,...tracks[plan.levels?0:index]
  }));
  const metadata={...formats.gameSound,mode,sampleRate,bits:16,channels,spatial,clips};
  return {sources,metadata,pcm,summary:{mode,channels,sampleRate,bits:16,files:sources.length,wavBytes}};
}

export function addGameSound(data,{sources,metadata,pcm}) {
  const {channels,clips,spatial}=metadata;
  for(const [i,p] of sources.entries()) {
    const wav=waveBuffer(channels,clips[i].frames,16);
    wav.set(pcm??gamePcm(mixSound(p,soundBank()),channels),44);
    data.set(clips[i].file,Buffer.from(wav.buffer));
  }
  data.set('TsubuNova.audio.json',Buffer.from(JSON.stringify(metadata,null,2)+'\n'));
  data.set('Audio/CREDITS.txt',readFileSync(new URL('../web/SOUND-CREDITS.md',import.meta.url)));
  const guide=[
    '', 'Optional sound effects',
    'Import Audio/*.wav, then use TsubuNova.audio.json to match effectId or index.',
    'Start the sound with the visual at time 0. When jumping to launch or impact,',
    'seek to launchSample or hitSample divided by 48000 seconds. Skip null events.',
    'Cue endSample and tailSample are exclusive. The latter ends the last cue,',
    'not necessarily the room decay. A value of frames is the end of the clip.',
    'Respect loop and stop or seek audio alongside the visual. Do not start an',
    'additional sound per cue. Five quality levels share the original score.',
    spatial?'Use one mono source at the effect. Full level to '+spatial.nearMeters+
      ' m, linear falloff to zero at '+spatial.farMeters+' m.':
      'Play the stereo mix without additional spatial panning.',
    ...(data.has('project.godot')?['In the included Godot preview, press S to audition or mute. Live Link mutes the preview mix.']:[]),
    ...(data.has('TsubuNova/TsubuNova.uplugin')?[
      'For playable skills, the optional Blueprint skill pool performs these',
      'steps when sound is enabled. See Blueprint skill pool above.'
    ]:[]),
    ...(data.has('SkillArena.tscn')||data.has('Assets/TsubuNova/TsubuNovaSkillPool.cs')?[
      'The skill pool handles cue selection and volume for you. Follow the',
      'optional skill example above to install WAVs and enable sound.'
    ]:[]),
    'The standalone visual component does not start audio.',
    ...(pcm?['The mix uses external audio. Keep any additional permissions and credits.']:[]),
    'Keep Audio/CREDITS.txt and the supplied license with distributions.', ''
  ].join('\n');
  data.set('README.txt',Buffer.concat([data.get('README.txt'),Buffer.from(guide)]));
}
