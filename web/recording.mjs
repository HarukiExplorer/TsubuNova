// Accept only well-described, finite PCM clips. Never hand an arbitrary
// file to a media element, install a codec, or follow file metadata.
const target=48000;
export const fileBudget=24*1024*1024;
const memoryBudget=32*1024*1024;
const check=(ok,key='sound.format')=>{if(!ok) throw Error(key);};

// The cloud endpoint may supply a streamed WAV with sentinel lengths.
// Files linked by the artist always require exact declared sizes.
export function recordingInfo(bytes,streamed=false) {
  check(bytes instanceof Uint8Array&&bytes.length>=44&&bytes.length<=fileBudget,'sound.size');
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.length);
  const u16=i=>v.getUint16(i,true),u32=i=>v.getUint32(i,true);
  check(v.getUint32(0)===0x52494646&&(u32(4)===bytes.length-8||streamed&&u32(4)===0xffffffff)&&v.getUint32(8)===0x57415645);
  let fmt,offset,size,chunks=0;
  for(let pos=12;pos<bytes.length;) {
    check(++chunks<=1024&&pos+8<=bytes.length);
    const tag=v.getUint32(pos),length=u32(pos+4),p=pos+8;
    const n=streamed&&tag===0x64617461&&length===0xffffffff?bytes.length-p:length;
    check(p+n<=bytes.length);
    if(tag===0x666d7420) {
      check(!fmt&&n>=16);
      let kind=u16(p);
      const channels=u16(p+2),rate=u32(p+4),stride=u16(p+12),bits=u16(p+14);
      if(kind===65534) {
        check(n>=40&&u16(p+16)===22&&u16(p+18)===bits);
        check([0,0,16,0,128,0,0,170,0,56,155,113].every((b,i)=>b===bytes[p+28+i]));
        kind=u32(p+24);
      }
      check(channels===1||channels===2);
      check((kind===1&&[8,16,24,32].includes(bits))||(kind===3&&bits===32));
      check(rate>=8000&&rate<=96000&&stride===channels*bits/8&&u32(p+8)===rate*stride);
      fmt={kind,channels,rate,stride,bits};
    }
    if(tag===0x64617461) {
      check(!offset&&n>0);
      offset=p;size=n;
    }
    pos=p+n;
    if(n%2&&pos<bytes.length) pos++;
  }
  check(fmt&&offset&&size%fmt.stride===0);
  const {rate,stride}=fmt;
  const frames=size/stride;
  check(frames>=rate*.01&&frames<=rate*30,'sound.size');
  return {...fmt,offset,size,frames};
}

export function decodeRecording(bytes) {
  const {kind,channels,rate,stride,bits,offset,frames}=recordingInfo(bytes);
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.length);
  const read=kind===3?i=>v.getFloat32(i,true):
    bits===8?i=>(bytes[i]-128)/128:
    bits===16?i=>v.getInt16(i,true)/32768:
    bits===24?i=>(v.getUint16(i,true)+(v.getInt8(i+2)<<16))/8388608:
    i=>v.getInt32(i,true)/2147483648;
  const out=[];
  const filter=rate===target?null:resampler(rate);
  for(let ch=0;ch<channels;ch++) {
    const data=new Float32Array(frames);
    for(let i=0,p=offset+ch*bits/8;i<frames;i++,p+=stride) {
      const value=read(p);
      check(Number.isFinite(value)&&Math.abs(value)<=16);
      data[i]=value;
    }
    out.push(filter?filter(data):data);
  }
  return out;
}

// A table of windowed sinc kernels lets the worker downsample without
// folding inaudible frequencies back into the game mix.
function resampler(rate) {
  const width=40,phases=512,cutoff=Math.min(1,.94*target/rate);
  const kernel=new Float32Array(width*phases);
  for(let p=0;p<phases;p++) {
    let sum=0;
    for(let t=0;t<width;t++) {
      const x=t-width/2+1-p/phases,r=2*Math.PI*x/width;
      const w=.42+.5*Math.cos(r)+.08*Math.cos(2*r);
      const k=x===0?cutoff:Math.sin(Math.PI*cutoff*x)/(Math.PI*x);
      kernel[p*width+t]=k*w;
      sum+=k*w;
    }
    for(let t=0;t<width;t++) kernel[p*width+t]/=sum;
  }
  return data=>{
    const out=new Float32Array(Math.round(data.length*target/rate));
    for(let i=0;i<out.length;i++) {
      const x=i*rate/target,k=Math.floor(x);
      const start=k-width/2+1,base=Math.floor((x-k)*phases)*width;
      let sum=0;
      for(let t=Math.max(0,-start),n=Math.min(width,data.length-start);t<n;t++)
        sum+=kernel[base+t]*data[start+t];
      out[i]=sum;
    }
    return out;
  };
}

export function clipRack() {
  const samples=new Map();
  let size=0;
  const describe=([id,clip])=>({id,seconds:clip[0].length/target,channels:clip.length});
  return {
    samples,list:()=>[...samples].map(describe),
    async link(bytes,expected) {
      check(bytes instanceof Uint8Array&&bytes.length<=fileBudget,'sound.size');
      const digest=await crypto.subtle.digest('SHA-256',bytes);
      const id=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
      check(!expected||id===expected,'sound.other');
      if(!samples.has(id)) {
        const clip=decodeRecording(bytes),n=clip.length*clip[0].byteLength;
        check(samples.size<24&&size+n<=memoryBudget,'sound.full');
        samples.set(id,clip);size+=n;
      }
      return describe([id,samples.get(id)]);
    },
    forget(id) {
      const clip=samples.get(id);
      if(clip) {size-=clip.length*clip[0].byteLength;samples.delete(id);}
    }
  };
}
