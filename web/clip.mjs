// Recording positions use seconds on the 48 kHz editor timeline. The source
// WAV and its fingerprint stay unchanged when a layer selects a smaller range.
const rate=48000;
export const minClip=.01;

export function clipOverview(channels,columns=640) {
  const length=channels[0].length;
  const peaks=new Float32Array(columns===2400?2400:640);
  let maximum=0;
  for(let i=0;i<length;i++) {
    const value=Math.max(Math.abs(channels[0][i]),Math.abs(channels[1]?.[i]??0));
    const x=Math.floor(i*peaks.length/length);
    if(value>peaks[x]) peaks[x]=value;
    maximum=Math.max(maximum,value);
  }
  const seconds=length/rate;
  if(maximum<1e-5) return {seconds,peaks};
  for(let i=0;i<peaks.length;i++) peaks[i]/=maximum;
  // Locate the first clear attack and the end of the decay across both
  // channels. Ignore isolated background noise below the relative threshold.
  const high=Math.max(.0003,maximum*.035),low=high*.08;
  let hit=-1,tail=0;
  for(let i=0;i<length;i++) {
    const x=Math.max(Math.abs(channels[0][i]),Math.abs(channels[1]?.[i]??0));
    if(hit<0&&x>=high) hit=i;
    if(x>=low) tail=i+1;
  }
  if(hit<0) return {seconds,peaks};
  return {seconds,peaks,hit:hit/rate,tail:Math.min(seconds,tail/rate+.04)};
}

export function trimFrames(length,trim) {
  const start=Math.round(trim.start*rate),end=Math.round(trim.end*rate);
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||
     start<0||end-start<rate*minClip||end>length) throw Error('sound.badTrim');
  return {start,end};
}
export function trimmedSource(channels,trim) {
  if(!trim) return channels;
  const {start,end}=trimFrames(channels[0].length,trim);
  return channels.map(channel=>channel.subarray(start,end));
}
