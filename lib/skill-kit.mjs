import {signals} from '../web/skill.mjs';
import {gameCues} from '../web/timeline-range.mjs';
import {gameFrames} from '../web/game-sound.mjs';

// Index order comes from planUpdate, including all five quality levels.
// Only numeric constants enter source code. The game never follows a path
// or interprets an expression from an editable manifest.
export function playbackTable(projects,metadata) {
  if(metadata&&(![1,2].includes(metadata.channels)||metadata.sampleRate!==48000||
    metadata.bits!==16||metadata.clips.length!==projects.length)) throw Error('Invalid skill mix.');
  const rows=projects.map((p,i)=>{
    const sound=metadata?.clips[i];
    const frames=gameFrames(p.duration);
    let track=-1;
    if(metadata&&!sound) throw Error('Invalid skill mix.');
    if(sound) {
      track=sound.file==='Audio/Clip0.wav'?0:i;
      if(sound.index!==i||sound.frames!==frames||sound.file!=='Audio/Clip'+track+'.wav')
        throw Error('Invalid skill mix index.');
    }
    if(!p.skill) return {track:-1,frames,seconds:0,spans:Array(12).fill(0)};
    const cues=gameCues(p);
    const spans=signals.flatMap(key=>{
      const id=p.skill.routes[key],cue=cues.find(c=>c.id===id);
      const start=gameFrames(cue.start),end=gameFrames(cue.end);
      if(start<0||end<=start||end>frames) throw Error('Invalid skill range.');
      if(sound) {
        const slice=sound.events.named?.find(c=>c.id===id);
        if(sound.events.skill?.routes[key]!==id||!slice||slice.loop!==cue.loop||
          start!==slice.startSample||end!==slice.endSample) throw Error('Invalid skill mix range.');
      }
      return [start,end];
    });
    return {track,frames,seconds:p.skill.seconds,spans};
  });
  const first=rows.findIndex(row=>row.seconds>0);
  const channels=first<0?0:metadata?.channels??0;
  const near=channels===1?metadata.spatial.nearMeters:1;
  const far=channels===1?metadata.spatial.farMeters:30;
  if(!Number.isFinite(near)||!Number.isFinite(far)||near<.1||far>1000||near>=far)
    throw Error('Invalid skill distances.');
  return {first,channels,near,far,rows};
}

const float=v=>Number.isInteger(v)?v+'.0f':v+'f';

export function cppCueMap(table) {
  const {first,channels,near,far,rows}=table;
  return [
    '#pragma once',
    'namespace TsubuNovaKit {',
    'inline constexpr int Count = '+rows.length+', First = '+first+', Channels = '+channels+';',
    'inline constexpr float NearMeters = '+float(near)+', FarMeters = '+float(far)+';',
    'struct FRow { int Track, Frames; float Seconds; int Cues[12]; };',
    'inline constexpr FRow Rows[] = {',
    ...rows.map(({track,frames,seconds,spans})=>
      '    {'+track+', '+frames+', '+float(seconds)+', {'+spans.join(', ')+'}},'),
    '};','}',''
  ].join('\n');
}

export function managedCueMap(table) {
  const {first,channels,near,far,rows}=table;
  return [
    'namespace TsubuNova {',
    '    internal static class CueMap {',
    '        internal static readonly int First = '+first+', Channels = '+channels+';',
    '        internal static readonly float NearMeters = '+float(near)+', FarMeters = '+float(far)+';',
    '        internal static readonly SkillRow[] Rows = {',
    ...rows.map(({track,frames,seconds,spans})=>
      '            new SkillRow('+track+', '+frames+', '+float(seconds)+', '+spans.join(', ')+'),'),
    '        };','    }','}',''
  ].join('\n');
}
