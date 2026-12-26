import {createHash} from 'node:crypto';
import {recordingInfo,decodeRecording} from '../web/recording.mjs';
import {withTake} from '../web/sound-events.mjs';
import {checkCuts,recordingIds} from '../web/portable-zip.mjs';
import {makeBundle} from '../web/bundle.mjs';
import {validate} from '../web/project.mjs';
import {gameCues} from '../web/timeline-range.mjs';
import {startView} from '../web/shot-record.mjs';
import {renderCard} from './card.mjs';

export function generatedMix(store,project) {
  // Only resolve the fixed names of MCP-generated WAVs, checking the full
  // fingerprint and the decoded duration before allocating a sample bank.
  const waves=new Map();
  let duration=0,total=0;
  for(const id of recordingIds(project)) {
    const data=store.readTake(id);
    const {frames,rate}=recordingInfo(data);
    duration+=frames/rate;
    total+=data.length;
    if(duration>30+1e-6||total>24*44+30*96000*6) throw Error('Use at most 30 seconds of generated audio.');
    checkCuts(project,id,data);
    waves.set(id,data);
  }
  return new Map([...waves].map(([id,data])=>[id,decodeRecording(data)]));
}

export async function soundBundle(base,branch,events,waves) {
  const project=structuredClone(base);
  const files=new Map();
  for(const [i,{index,...event}] of events.entries()) {
    const data=waves[i];
    const id=createHash('sha256').update(data).digest('hex');
    withTake(project.layers[index],id,event);
    files.set(id,data);
  }
  validate(project);
  const cue=gameCues(project).find(c=>c.id===project.skill.routes[branch]);
  const time=cue.start+Math.min(.12,(cue.end-cue.start)*.4);
  const card=await renderCard(project,{...startView(),time});
  const blob=await makeBundle(project,card,null,id=>files.get(id));
  return {project,bytes:Buffer.from(await blob.arrayBuffer())};
}
