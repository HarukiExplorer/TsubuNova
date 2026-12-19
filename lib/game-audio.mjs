import {readFileSync} from 'node:fs';
import {formats} from '../web/formats.mjs';
import {sampleRate,unpackBank} from '../web/foley.mjs';
import {gameBytes,gameFrames,gamePcm,gameSettings,maxGameAudio} from '../web/game-sound.mjs';
import {tr} from '../web/i18n.mjs';
import {castRig,castImpact} from '../web/live.mjs';
import {mixSound,waveBuffer} from '../web/mix.mjs';
import {cueSheet} from '../web/score.mjs';
import {timeline} from '../web/timing.mjs';

let bank;
export function soundBank() {
  return bank??=unpackBank(readFileSync(new URL('../web/foley.wav',import.meta.url)));
}

function trackInfo(p,file) {
  const frames=gameFrames(p.duration);
  const cues=cueSheet(p).map(({index,start,end,kind,loop})=>({
    layer:index,kind,loop,startSample:gameFrames(start),endSample:gameFrames(end)
  }));
  const core=castRig(p)?timeline(p.layers)[2]:null;
  // Match the runtime's float32 EventTime comparison, including out-of-range
  // hits. A launch or hit is a seek target. The end of a cue is exclusive.
  function at(hit) {
    if(!core||hit&&!castImpact(p)) return null;
    const t=Math.fround(Math.fround(core.delay)+(hit?Math.fround(core.life):0));
    return t>=0&&t<Math.fround(p.duration)?Math.min(frames-1,gameFrames(t)):null;
  }
  const events={launchSample:at(false),hitSample:at(true),
    tailSample:cues.length?Math.max(...cues.map(c=>c.endSample)):null};
  return {file,frames,loop:p.loop,events,cues};
}

// Resolve the plan before generating fields, meshes or any PCM. Detail
// variants can drop visual layers, but always play the same original score.
export function audioPlan(inputs,plan,settings) {
  if(settings===undefined) return;
  const {mode,channels,spatial}=gameSettings(settings);
  const sources=plan.levels?[inputs[0]]:plan.projects;
  const wavBytes=sources.reduce((n,p)=>n+gameBytes(p.duration,channels),0);
  if(wavBytes>maxGameAudio) throw Error(tr('gameAudio.limit'));
  const tracks=sources.map((p,i)=>trackInfo(p,'Audio/Clip'+i+'.wav'));
  if(tracks.some(t=>t.cues.some(c=>c.kind==='sample'))) throw Error(tr('gameAudio.recording'));
  const clips=plan.effects.map(({index,effectId})=>({
    index,effectId,...tracks[plan.levels?0:index]
  }));
  const metadata={...formats.gameSound,mode,sampleRate,bits:16,channels,spatial,clips};
  return {sources,metadata,summary:{mode,channels,sampleRate,bits:16,files:sources.length,wavBytes}};
}

export function addGameSound(data,{sources,metadata}) {
  const {channels,clips,spatial}=metadata;
  for(const [i,p] of sources.entries()) {
    const wav=waveBuffer(channels,clips[i].frames,16);
    wav.set(gamePcm(mixSound(p,soundBank()),channels),44);
    data.set(clips[i].file,Buffer.from(wav.buffer));
  }
  data.set('TsubuNova.audio.json',Buffer.from(JSON.stringify(metadata,null,2)+'\n'));
  data.set('Audio/CREDITS.txt',readFileSync(new URL('../web/SOUND-CREDITS.md',import.meta.url)));
  const guide=[
    '', 'Optional sound effects (manual hookup)',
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
    'These are separate assets. The supplied visual component does not start audio.',
    'Keep Audio/CREDITS.txt and the supplied license with distributions.', ''
  ].join('\n');
  data.set('README.txt',Buffer.concat([data.get('README.txt'),Buffer.from(guide)]));
}
