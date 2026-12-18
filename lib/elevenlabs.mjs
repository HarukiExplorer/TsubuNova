import {tr} from '../web/i18n.mjs';
import {recordingInfo,decodeRecording} from '../web/recording.mjs';
import {soundModel} from './settings.mjs';

const endpoint='https://api.elevenlabs.io/v1/sound-generation?output_format=wav_48000';
const invalid=()=>Error(tr('sfx.cloudAudio'));

// Copy only PCM samples, with a standard WAV header. Keep provider-specific
// metadata and streamed length placeholders out of saved or linked files.
export function soundWave(bytes,seconds) {
  try {
    const {kind,channels,rate,stride,bits,offset,size}=recordingInfo(bytes,true);
    const secondsOut=size/stride/rate;
    if(rate!==48000||Math.abs(secondsOut-seconds)>.25) throw invalid();
    const wav=Buffer.alloc(44+size+(size&1));
    wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);
    wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);
    wav.writeUInt16LE(kind,20);wav.writeUInt16LE(channels,22);
    wav.writeUInt32LE(rate,24);wav.writeUInt32LE(rate*stride,28);
    wav.writeUInt16LE(stride,32);wav.writeUInt16LE(bits,34);
    wav.write('data',36);wav.writeUInt32LE(size,40);
    wav.set(bytes.subarray(offset,offset+size),44);
    if(!decodeRecording(wav).some(x=>x.some(v=>Math.abs(v)>.000001))) throw invalid();
    return wav;
  } catch {throw invalid();}
}

function reason(status) {
  if(status===401) return 'sfx.auth';
  if(status===402||status===403) return 'sfx.access';
  if(status===429) return 'sfx.rate';
  if(status===400||status===422) return 'sfx.rejected';
  return 'sfx.remote';
}

export async function elevenLabs(input,key,signal,{send,timeout}) {
  signal.throwIfAborted();
  const deadline=AbortSignal.timeout(Math.min(120000,timeout));
  const guard=AbortSignal.any([signal,deadline]);
  // Allow two 32-bit channels and a small container overhead. Enforce
  // the limit on decoded HTTP bytes even without a Content-Length.
  const limit=Math.ceil(48000*(input.seconds+.25))*8+65536;
  let response,reader,problem='sfx.network';
  const abort=()=>reader?.cancel().catch(()=>{});
  try {
    response=await send(endpoint,{method:'POST',redirect:'error',signal:guard,
      headers:{'Content-Type':'application/json','xi-api-key':key},
      body:JSON.stringify({text:input.prompt,duration_seconds:input.seconds,
        prompt_influence:input.influence,model_id:soundModel})});
    if(!response.ok) {problem=reason(response.status);throw Error();}
    problem='sfx.cloudAudio';
    if(!response.body||Number(response.headers.get('content-length'))>limit) throw invalid();
    const bytes=Buffer.alloc(limit);
    let size=0;
    reader=response.body.getReader();
    guard.addEventListener('abort',abort,{once:true});
    for(;;) {
      guard.throwIfAborted();
      const {done,value}=await reader.read();
      if(done) break;
      if(size+value.length>limit) throw invalid();
      bytes.set(value,size);size+=value.length;
    }
    guard.throwIfAborted();
    return soundWave(bytes.subarray(0,size),input.seconds);
  } catch {
    // Do not retry a billed operation, echo the provider's error or log
    // the request. Cancel unread bodies, including rejected HTTP statuses.
    const stream=reader??response?.body;
    stream?.cancel().catch(()=>{});
    signal.throwIfAborted();
    throw Error(tr(deadline.aborted?'sfx.cloudTimeout':problem));
  } finally {guard.removeEventListener('abort',abort);}
}
