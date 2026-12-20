// The editor worker and MCP use the same deterministic 48 kHz renderer.
// Sources are dry and the room is shared. No codecs, network or file IO here.
import {layerSpace} from './pose.mjs';
import {trimmedSource} from './clip.mjs';
import {voiceProcessor} from './tone.mjs';
import {sampleRate as rate} from './foley.mjs';
import {positionAt,timeline} from './timing.mjs';
import {layouts,score,skillCuts} from './score.mjs';
import {movieView} from './movie.mjs';

const clamp=(x,lo=0,hi=1)=>Math.max(lo,Math.min(hi,x));
const frames=s=>Math.round(s*rate);
const counts=[2,6,12];
const locations=[
  [-.5,.866,0],[.5,.866,0],[0,1,0],null,[-.707,-.707,0],[.707,-.707,0],
  [-1,0,0],[1,0,0],[-.5,.5,.707],[.5,.5,.707],[-.5,-.5,.707],[.5,-.5,.707]
];

// Power-normalized panning. The stereo fold keeps the centre in phase.
// In speaker layouts the fourth channel is a low-pass send only.
function levels(out,cue,l,now,cam,span,space) {
  const t=clamp((now-cue.start)/(cue.end-cue.start));
  const [x,y,z]=positionAt(l,now);
  const orbit=l.motion==='orbit'||l.motion==='vortex';
  const angle=t*2*Math.PI*l.turns+.43;
  let px=x+(orbit?l.radius*.68*Math.cos(angle):0);
  let py=y+(orbit?l.radius*.68*Math.sin(angle):0);
  let pz=(l.offset??0)+z+l.height*t;
  if(space) [px,py,pz]=space.world([px,py,z+l.height*t]);
  const u=cam.move?movieView(cam.move,now).yaw:(cam.yaw??0);
  const pan=clamp(cue.pan+(px*Math.cos(u)+py*Math.sin(u))*2/span+cue.sweep*t,-1,1);
  if(out.length===2) {
    out[0]=Math.sqrt(.5-.5*pan);out[1]=Math.sqrt(.5+.5*pan);return;
  }
  const distance=(px*Math.sin(u)-py*Math.cos(u))/span;
  const front=clamp(.68+distance*2-(cue.sweep?Math.abs(cue.sweep)*t:0),-1,1);
  const up=clamp((pz-(cam.focus??0))*2/span+
    (l.motion==='bolt'||l.motion==='rain'?.78*(1-t):.14));
  const azimuth=pan*1.48;
  let sum=0;
  for(let i=0;i<out.length;i++) {
    if(i===3) continue;
    const v=locations[i];
    const dot=v[0]*azimuth+v[1]*front+v[2]*up;
    out[i]=Math.max(0,dot)**3;
    sum+=out[i]*out[i];
  }
  if(sum<1e-5) {out.fill(0);out[2]=1;}
  else for(let i=0;i<out.length;i++) out[i]/=Math.sqrt(sum);
}

function voice(bus,send,source,l,cue,cam,span) {
  const n=bus[0].length,first=frames(cue.start);
  const left=source[0],right=source[1]??left;
  const processor=voiceProcessor(l.sfx?.tone);
  const length=left.length;
  const elapsed=frames(cue.skip??0);
  const duration=Math.min(n-first,frames(cue.end)-first,cue.loop?Infinity:Math.floor((length-1)/cue.rate)-elapsed);
  if(duration<=1) return;
  const xfade=cue.loop&&cue.custom?Math.min(Math.floor(length*.1),576):0;
  const start=cue.loop&&!cue.custom?((cue.seed*2654435761)>>>0)%length:0;
  const slowFade=cue.loop&&!(cue.custom&&l.sfx?.trim);
  const attack=Math.min(frames(slowFade ? .035 : .0015),duration*.2);
  const fade=Math.min(frames(cue.loop?.105:.047),duration*.32);
  const prev=new Float32Array(bus.length),next=prev.slice();
  const step=128;
  const space=l.pose?layerSpace(l):null;
  levels(prev,cue,l,cue.start,cam,span,space);
  let pos=start+elapsed*cue.rate;
  if(cue.loop&&pos>=length) pos=xfade+(pos-xfade)%(length-xfade);
  for(let i=0;i<duration;i+=step) {
    const end=Math.min(duration,i+step);
    levels(next,cue,l,cue.start+end/rate,cam,span,space);
    for(let j=i;j<end;j++,pos+=cue.rate) {
      if(pos>=length) pos-=length-xfade;
      const index=Math.floor(pos),b=index+1===length?0:index+1;
      const f=pos-index;
      const wet=Math.min(1,j/attack,(duration-1-j)/fade);
      const envelope=cue.gain*wet*wet*(3-2*wet);
      let x=(left[index]+f*(left[b]-left[index]))*envelope;
      let y=left===right?x:(right[index]+f*(right[b]-right[index]))*envelope;
      if(xfade&&index>=length-xfade) {
        const k=index-length+xfade,w=(k+f)/xfade;
        x+=((left[k]+f*(left[k+1]-left[k]))*envelope-x)*w;
        y+=((right[k]+f*(right[k+1]-right[k]))*envelope-y)*w;
      }
      if(processor) {
        processor.process(x,y);
        x=processor.x;y=processor.y;
      }
      const center=(x+y)*.5,side=(x-y)*.5;
      const dst=first+j,t=(j-i)/(end-i);
      for(let c=0;c<bus.length;c++) {
        if(c===3) continue;
        const v=center+(c===0?side:c===1?-side:0);
        bus[c][dst]+=v*(prev[c]+t*(next[c]-prev[c]));
      }
      send[dst]+=center*cue.room;
    }
    prev.set(next);
  }
}

// Four unequal feedback delays with an orthogonal scattering matrix. Damping
// shortens the bright tail. Early reflections and late energy have distinct
// directions, while mono compatibility comes from the unaltered direct path.
function room(bus,input) {
  const a=new Float32Array(1499),b=new Float32Array(1877),c=new Float32Array(2081),d=new Float32Array(2377);
  let x=0,y=0,z=0,w=0,sub=0,low=0;
  const n=input.length;
  for(let i=0;i<n;i++) {
    const p=i%a.length,q=i%b.length,r=i%c.length,s=i%d.length;
    x+=.48*(a[p]-x);y+=.39*(b[q]-y);z+=.44*(c[r]-z);w+=.53*(d[s]-w);
    const u=input[i]*.22;
    a[p]=u+.32*(x+y+z+w);
    b[q]=u+.32*(x-y+z-w);
    c[r]=-u+.32*(x+y-z-w);
    d[s]=u+.32*(x-y-z+w);
    const left=(i>=541?input[i-541]*.126:0)+.65*x+.36*z;
    const right=(i>=827?input[i-827]*.11:0)+.62*y+.43*w;
    if(bus.length===2) {
      bus[0][i]+=left;bus[1][i]+=right;
    } else {
      sub+=.013*(bus[0][i]+bus[1][i]+bus[2][i]-sub);
      low+=.013*(sub-low);
      bus[3][i]=low*.39;
      bus[0][i]+=.37*left;bus[1][i]+=.37*right;
      bus[4][i]+=.84*left;bus[5][i]+=.84*right;
      if(bus.length===12) {
        bus[6][i]+=.48*(x-w);bus[7][i]+=.48*(y+z);
        bus[8][i]+=.32*(y-w);bus[9][i]+=.36*(x+z);
        bus[10][i]+=.32*(w-z);bus[11][i]+=.35*(z-y);
      }
    }
    if(n-i<=480) for(const channel of bus) channel[i]*=(n-i-1)/480;
  }
}

// Approximate perceptual matching at 48 kHz using the ITU-R BS.1770-5
// K-weighting filters, 400 ms blocks and two gates. The surround mix is
// metered without LFE. This is for comparing styles, not a compliance meter.
export function loudness(bus) {
  const hop=4800,n=bus[0].length;
  const sums=new Float64Array(Math.floor(n/hop));
  for(let ch=0;ch<bus.length;ch++) {
    if(ch===3) continue;
    const x=bus[ch],weight=ch>=4&&ch<8?1.41:1;
    let a=0,b=0,c=0,d=0;
    for(let j=0,i=0;j<sums.length;j++) {
      let total=0;
      for(let k=0;k<hop;k++,i++) {
        const y=1.53512485958697*x[i]+a;
        a=-2.69169618940638*x[i]+1.69065929318241*y+b;
        b=1.19839281085285*x[i]-.73248077421585*y;
        const z=y+c;
        c=-2*y+1.99004745483398*z+d;
        d=y-.99007225036621*z;
        total+=z*z;
      }
      sums[j]+=total*weight;
    }
  }
  const windows=[];
  for(let i=3;i<sums.length;i++) {
    const mean=(sums[i-3]+sums[i-2]+sums[i-1]+sums[i])/(hop*4);
    if(mean>1.1724653e-7) windows.push(mean);
  }
  if(!windows.length) return -Infinity;
  const avg=a=>a.reduce((x,y)=>x+y,0)/a.length;
  const gate=.1*avg(windows);
  return -.691+10*Math.log10(avg(windows.filter(x=>x>=gate)));
}

// Compare generated takes without writing a gain change into the project
// or the downloaded WAV. Use the same two-speaker layout for mono previews.
export function auditionGains(channels) {
  const [left,right=left]=channels;
  const level=loudness([left,right]);
  let peak=0;
  for(const channel of channels)
    for(let i=0;i<channel.length;i++) peak=Math.max(peak,Math.abs(channel[i]));
  const ceiling=.8/Math.max(peak,1e-8);
  const raw=Math.min(ceiling,.7);
  const matched=Number.isFinite(level)?Math.min(ceiling,4,10**((-23-level)/20)):raw;
  return {raw,matched,level};
}

// Look ahead one 2.5 ms block and use a linked gain on every channel.
// A conservative sample ceiling leaves room for intersample peaks.
function finish(bus,gain) {
  const n=bus[0].length,block=120,limit=.7586;
  const peaks=new Float32Array(Math.ceil(n/block)+1);
  for(const data of bus) for(let j=0,i=0;i<n;j++) {
    let peak=peaks[j],end=Math.min(n,i+block);
    for(;i<end;i++) peak=Math.max(peak,Math.abs(data[i]));
    peaks[j]=peak;
  }
  let current=Math.min(gain,limit/(peaks[0]||1e-8));
  for(let j=0,i=0;i<n;j++) {
    const target=Math.min(gain,limit/(peaks[j+1]||1e-8),limit/(peaks[j]||1e-8));
    const next=Math.min(target,current+.052*(gain-current));
    const end=Math.min(n,i+block),step=(next-current)/(end-i);
    for(;i<end;i++) {
      current+=step;
      for(let ch=0;ch<bus.length;ch++) bus[ch][i]*=current;
    }
    current=next;
  }
}

export function mixSound(project,bank,{layout='stereo',mix={},yaw=0,move,samples=new Map(),match=project.audio?.match??true,solo}={}) {
  const channels=counts[layouts.indexOf(layout)];
  if(!channels||!Number.isFinite(yaw)||!Number.isFinite(project.duration)||project.duration<.5||
    project.duration>30||project.layers.length>24) throw Error('Invalid mix size.');
  const n=frames(project.duration);
  const layers=timeline(project.layers);
  const output=Array.from({length:channels},()=>new Float32Array(n));
  const roomInput=new Float32Array(n);
  const cam={yaw,focus:project.focus,move};
  const events=score(project,mix,solo);
  for(const e of events) {
    const src=e.custom?samples.get(e.name):[bank[e.name]];
    if(!src?.[0]) throw Error('missing-sample');
    const l=layers[e.index];
    voice(output,roomInput,e.custom?trimmedSource(src,l.sfx.trim):src,l,e,cam,project.span??320);
  }
  // Reset room delays and the subwoofer filter at each independent
  // cue. Subarrays share the original PCM allocation. Each room pass
  // fades the final 10 ms to silence, including the end of charge.
  let from=0;
  for(const until of [...skillCuts(project).map(frames),n]) {
    if(until<=from) continue;
    room(output.map(ch=>ch.subarray(from,until)),roomInput.subarray(from,until));
    from=until;
  }
  const measured=loudness(output);
  const scale=match&&Number.isFinite(measured)?clamp(10**((-21-measured)/20),.015,2.4):.48;
  finish(output,scale);
  return {channels:output,layout,rate,events:events.length,level:loudness(output)};
}

// Allocate a canonical PCM header for both game mixes and soundtrack exports.
export function waveBuffer(count,frames,bits) {
  if(!(bits===16?[1,2]:bits===24?counts:[]).includes(count)||
     !Number.isInteger(frames)||frames<1||frames>rate*30) throw Error('Invalid wave format.');
  const header=count<=2?44:68,stride=count*bits/8,length=frames*stride;
  const out=new Uint8Array(header+length),view=new DataView(out.buffer);
  const u16=(i,v)=>view.setUint16(i,v,true),u32=(i,v)=>view.setUint32(i,v,true);
  const tag=(i,s)=>out.set(new TextEncoder().encode(s),i);
  tag(0,'RIFF');u32(4,out.length-8);tag(8,'WAVEfmt ');u32(16,header-28);
  u16(20,count<=2?1:65534);u16(22,count);u32(24,rate);u32(28,rate*stride);
  u16(32,stride);u16(34,bits);
  if(count>2) {
    u16(36,22);u16(38,24);u32(40,count===6?0x3f:0x2d63f);
    out.set([1,0,0,0,0,0,16,0,128,0,0,170,0,56,155,113],44);
  }
  tag(header-8,'data');u32(header-4,length);
  return out;
}

// Interleaved signed 24-bit PCM. Surround files follow WAVEFORMATEXTENSIBLE
// channel-mask bit order, including back surrounds before sides and heights.
export function waveFile({channels,layout}) {
  const count=channels.length,frames=channels[0].length;
  if(count!==counts[layouts.indexOf(layout)]||!frames||frames>rate*30||channels.some(x=>x.length!==frames))
    throw Error('Invalid channel layout.');
  const out=waveBuffer(count,frames,24);
  for(let i=0,k=out.length-frames*count*3;i<frames;i++) for(let j=0;j<count;j++) {
    const value=Math.round(clamp(channels[j][i],-1,1)*8388607);
    out[k++]=value;out[k++]=value>>8;out[k++]=value>>16;
  }
  return out;
}
