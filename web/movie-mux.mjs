// Small finite movie containers for the editor's WebCodecs output. Use
// one video stream, optional 48 kHz stereo, known length and no B frames.
// Never copy project metadata, recording names, files or paths to a movie.
const ascii=text=>new TextEncoder().encode(text);
const bytes=(...values)=>new Uint8Array(values);
const zero=n=>new Uint8Array(n);
const u16=n=>bytes(n>>>8,n);
const u32=n=>bytes(n>>>24,n>>>16,n>>>8,n);
const length=pieces=>pieces.reduce((sum,p)=>sum+p.length,0);
function join(...pieces) {
  const buffer=zero(length(pieces));
  let at=0;
  for(const piece of pieces) {buffer.set(piece,at);at+=piece.length;}
  return buffer;
}
function check(ok) {if(!ok) throw Error('movie.encode');}
export const maxMovieBytes=128*1024*1024;
const rate=48000;

function box(name,...chunks) {return join(u32(length(chunks)+8),ascii(name),...chunks);}
const full=(name,flags,...chunks)=>box(name,u32(flags),...chunks);
const matrix=join(u32(65536),zero(12),u32(65536),zero(12),u32(1<<30));

function avcEntry({width,height},config) {
  check(config?.length>6&&config[0]===1);
  return box('avc1',zero(6),u16(1),zero(16),u16(width),u16(height),u32(72<<16),u32(72<<16),
    zero(4),u16(1),zero(32),u16(24),u16(65535),box('avcC',config));
}
function aacEntry(config) {
  check(config?.length>=2&&config.length<=64);
  const desc=(tag,...data)=>join(bytes(tag,length(data)),...data);
  const codec=desc(4,bytes(0x40,0x15),zero(3),u32(192000),u32(192000),desc(5,config));
  const es=desc(3,u16(2),bytes(0),codec,desc(6,bytes(2)));
  return box('mp4a',zero(6),u16(1),zero(8),u16(2),u16(16),zero(4),u32(rate<<16),full('esds',0,es));
}
function track({width,height,fps},audio,duration,entry,samples,offsets) {
  const id=audio?2:1,ticks=audio?1024:rate/fps;
  const n=samples.length;
  const header=full('tkhd',7,zero(8),u32(id),zero(4),u32(duration),zero(12),u16(audio?256:0),zero(2),
    matrix,u32(audio?0:width<<16),u32(audio?0:height<<16));
  const delay=audio?Math.max(0,Math.round(-samples[0].time*rate/1e6)):0;
  const edit=box('edts',full('elst',0,u32(1),u32(duration),u32(delay),u16(1),u16(0)));
  const media=full('mdhd',0,zero(8),u32(rate),u32(n*ticks),u16(0x55c4),zero(2));
  const handler=full('hdlr',0,zero(4),ascii(audio?'soun':'vide'),zero(12),ascii(audio?'Sound':'Video'),zero(1));
  const keys=audio?[]:samples.flatMap((s,i)=>s.key?[u32(i+1)]:[]);
  const table=box('stbl',full('stsd',0,u32(1),entry),
    full('stts',0,u32(1),u32(n),u32(ticks)),
    audio?zero(0):full('stss',0,u32(keys.length),...keys),
    full('stsc',0,u32(1),u32(1),u32(1),u32(1)),
    full('stsz',0,u32(0),u32(n),...samples.map(s=>u32(s.bytes.length))),
    full('stco',0,u32(n),...offsets.map(u32)));
  const data=box('dinf',full('dref',0,u32(1),full('url ',1)));
  const info=box('minf',audio?full('smhd',0,zero(4)):full('vmhd',1,zero(8)),data,table);
  return box('trak',header,edit,box('mdia',media,handler,info));
}

// Precompute the final chunk offsets so the movie opens from the front.
function mp4(plan,video,audio,meta) {
  const duration=plan.frames*rate/plan.fps;
  const file=box('ftyp',ascii('isom'),u32(512),ascii('isomiso2avc1mp41'));
  const movie=full('mvhd',0,zero(8),u32(rate),u32(duration),u32(65536),u16(256),zero(10),matrix,zero(24),u32(audio.length?3:2));
  const videoEntry=avcEntry(plan,meta.video);
  const audioEntry=audio.length?aacEntry(meta.audio):null;
  const offsets=[video.map(()=>0),audio.map(()=>0)];
  const header=()=>box('moov',movie,
    track(plan,false,duration,videoEntry,video,offsets[0]),
    audioEntry?track(plan,true,duration,audioEntry,audio,offsets[1]):zero(0));
  const start=file.length+header().length+8;
  let at=start;
  const frames=[];
  for(const {index,stream,data} of interleave(video,audio)) {
    offsets[stream][index]=at;at+=data.bytes.length;frames.push(data.bytes);
  }
  return new Blob([file,header(),u32(at-start+8),ascii('mdat'),...frames],{type:'video/mp4'});
}

function interleave(video,audio) {
  return [video,audio].flatMap((row,stream)=>row.map((data,index)=>({index,data,stream})))
    .sort((a,b)=>a.data.time-b.data.time||a.stream-b.stream);
}

// EBML integer and length encoding. These exports fit a four-byte VINT.
function uint(n) {
  check(Number.isInteger(n)&&n>=0&&n<=0xffffffff);
  return n<256?bytes(n):n<65536?u16(n):n<16777216?u32(n).subarray(1):u32(n);
}
function size(n) {
  check(n>=0&&n<0xfffffff);
  if(n<127) return bytes(128|n);
  if(n<16383) return u16(0x4000|n);
  if(n<2097151) return u32(0x200000|n).subarray(1);
  return u32(0x10000000|n);
}
function float(n) {
  const buffer=zero(8);
  new DataView(buffer.buffer).setFloat64(0,n);
  return buffer;
}
const eb=(id,...parts)=>join(uint(id),size(length(parts)),...parts);
const tag=(id,n)=>eb(id,uint(n));

function webm(plan,video,audio,meta) {
  const header=eb(0x1a45dfa3,tag(0x4286,1),tag(0x42f7,1),tag(0x42f2,4),tag(0x42f3,8),
    eb(0x4282,ascii('webm')),tag(0x4287,4),tag(0x4285,2));
  const app=ascii('TsubuNova');
  const info=eb(0x1549a966,tag(0x2ad7b1,1000000),eb(0x4d80,app),eb(0x5741,app),
    eb(0x4489,float(1000*plan.frames/plan.fps)));
  const visual=eb(0xae,tag(0xd7,1),tag(0x73c5,1),tag(0x83,1),tag(0x9c,0),
    eb(0x86,ascii(meta.vp8?'V_VP8':'V_VP9')),tag(0x23e383,Math.round(1e9/plan.fps)),
    eb(0xe0,tag(0xb0,plan.width),tag(0xba,plan.height)));
  let sound=zero(0),trim=0;
  if(audio.length) {
    const head=meta.audio;
    check(head?.length===19&&new TextDecoder().decode(head.subarray(0,8))==='OpusHead'&&head[9]===2);
    const skip=head[10]+256*head[11];
    const spare=960*audio.length-skip-plan.frames*rate/plan.fps;
    trim=Math.max(0,Math.round(1e9*spare/rate));
    sound=eb(0xae,tag(0xd7,2),tag(0x73c5,2),tag(0x83,2),tag(0x9c,0),
      eb(0x86,ascii('A_OPUS')),eb(0x63a2,head),
      tag(0x56aa,Math.round(1e9*skip/rate)),tag(0x56bb,80000000),
      eb(0xe1,eb(0xb5,float(rate)),tag(0x9f,2)));
  }
  const tracks=eb(0x1654ae6b,visual,sound);
  const locate=(id,pos)=>eb(0x4dbb,eb(0x53ab,uint(id)),eb(0x53ac,u32(pos)));
  const seek=(start,end)=>eb(0x114d9b74,locate(0x1549a966,start),locate(0x1654ae6b,start+info.length),locate(0x1c53bb6b,end));
  const start=seek(0,0).length;
  let at=start+tracks.length+info.length,base=0,blocks=[];
  const clusters=[],cues=[];
  const flush=()=>{
    if(!blocks.length) return;
    const time=tag(0xe7,base);
    const prefix=join(uint(0x1f43b675),size(time.length+length(blocks)),time);
    clusters.push(prefix,...blocks);
    at+=prefix.length+length(blocks);blocks=[];
  };
  for(const {index,stream,data} of interleave(video,audio)) {
    const t=stream?20*index:Math.round(index*1000/plan.fps);
    if(!stream&&data.key) {
      flush();base=t;
      cues.push(eb(0xbb,tag(0xb3,t),eb(0xb7,tag(0xf7,1),tag(0xf1,at))));
    }
    const last=stream&&index===audio.length-1&&trim>0;
    const descriptor=join(bytes(0x81+stream),u16(t-base),bytes(!last&&(stream||data.key)?0x80:0));
    if(last) {
      blocks.push(eb(0xa0,eb(0xa1,descriptor,data.bytes),eb(0x75a2,u32(trim))));
    } else {
      blocks.push(join(bytes(0xa3),size(4+data.bytes.length),descriptor),data.bytes);
    }
  }
  flush();
  const index=eb(0x1c53bb6b,...cues);
  const segment=join(uint(0x18538067),size(at+index.length),seek(start,at),info,tracks);
  return new Blob([header,segment,...clusters,index],{type:'video/webm'});
}

export function muxMovie(plan,video,audio,meta) {
  const {width,height,frames,fps,format}=plan;
  check([width,height].every(n=>Number.isInteger(n)&&n>=2&&n<=1920));
  check(['webm','mp4'].includes(format)&&[24,30,60].includes(fps));
  check(Number.isInteger(frames)&&frames>=1&&frames<=1800&&frames<=fps*30);
  check(video.length===frames&&video[0].key&&Boolean(audio.length)===plan.sound);
  const packet=format==='mp4'?1024:960;
  if(audio.length) check(Math.abs(audio[0].time)<=50000&&Math.abs(audio.length-frames*rate/(fps*packet))<=2);
  let total=0;
  for(const [stream,row] of [video,audio].entries()) for(const [i,s] of row.entries()) {
    const time=stream?audio[0].time+1e6*packet*i/rate:1e6*i/fps;
    check(s.bytes instanceof Uint8Array&&s.bytes.length>0&&Number.isFinite(s.time)&&Math.abs(time-s.time)<100);
    total+=s.bytes.length;
  }
  if(total>maxMovieBytes) throw Error('movie.size');
  return (format==='mp4'?mp4:webm)(plan,video,audio,meta);
}
