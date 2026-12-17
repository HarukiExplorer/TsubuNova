// Frame offsets, frame counts and loop flags for the edited recordings.
// See SOUND-CREDITS.md for the full inventory and source hashes.
export const sampleRate=48000;
export const recordings={
  splinter:[0,39360],
  fracture:[39360,53760],
  chip:[93120,41760],
  shatter:[134880,51840],
  hail:[186720,58080],
  clap:[244800,36000],
  crack:[280800,42240],
  thunder:[323040,183360],
  current:[506400,98400,true],
  rock:[604800,59040],
  rubble:[663840,76800],
  hammer:[740640,44160],
  wood:[784800,30720],
  blade:[815520,52320],
  anvil:[867840,91680],
  whip:[959520,27360],
  pass:[986880,49920],
  gust:[1036800,48480],
  flow:[1085280,138720,true],
  forest:[1224000,150240,true],
  leaves:[1374240,49920],
  rustle:[1424160,43680],
  splash:[1467840,63360],
  plunge:[1531200,83040],
  drops:[1614240,37920],
  river:[1652160,137760,true],
  rain:[1789920,149760,true],
  spark:[1939680,35520],
  glint:[1975200,46560],
  chimes:[2021760,89280],
  halo:[2111040,115680,true],
  charge:[2226720,60000],
  embers:[2286720,142080,true],
  fire:[2428800,148800,true],
  ignite:[2577600,39840],
  blast:[2617440,67200],
  boom:[2684640,73920],
  thud:[2758560,27360],
  punch:[2785920,30240],
  rumble:[2816160,78720],
  flare:[2894880,48960],
  vacuum:[2943840,72000]
};

export function unpackBank(bytes) {
  if(!(bytes instanceof Uint8Array)||bytes.byteLength!==6031724) throw Error('Invalid sound bank size.');
  const data=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  if(data.getUint32(0)!==0x52494646||data.getUint32(4,true)!==bytes.length-8||
     data.getUint32(8)!==0x57415645||data.getUint32(12)!==0x666d7420||data.getUint32(16,true)!==16||
     data.getUint16(20,true)!==1||data.getUint16(22,true)!==1||data.getUint32(24,true)!==sampleRate||
     data.getUint16(34,true)!==16||data.getUint32(36)!==0x64617461||data.getUint32(40,true)!==bytes.length-44)
    throw Error('Invalid sound bank format.');
  const samples=new Float32Array((bytes.length-44)/2);
  for(let i=0;i<samples.length;i++) samples[i]=data.getInt16(44+2*i,true)/32768;
  return Object.fromEntries(Object.entries(recordings).map(([key,[start,n]])=>[key,samples.subarray(start,start+n)]));
}
