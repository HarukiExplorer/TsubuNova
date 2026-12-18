// The sound renderer runs at 48 kHz. Each voice has its own continuous
// filter state, including across loop wraps. Stereo voices share one gain.
export const toneLimits={bass:[-12,12,.5],treble:[-12,12,.5],ratio:[1,8,.25],send:[0,2,.05]};
export const flatTone={bass:0,treble:0,ratio:1,send:1};
export const colors={
  weight:{bass:4,treble:-1,ratio:2,send:.65},
  clarity:{bass:-2,treble:3,ratio:1.5,send:.35},
  distance:{bass:-2,treble:-7,ratio:3,send:1.8}
};
const rate=48000,threshold=10**(-18/20);
const attack=1-Math.exp(-1/(rate*.004)),release=1-Math.exp(-1/(rate*.09));

// Unit-slope low or high shelving biquad, direct form II transposed.
function shelf(db,frequency,high) {
  const a=10**(db/40),w=2*Math.PI*frequency/rate,c=Math.cos(w);
  const k=Math.sqrt(2*a)*Math.sin(w),p=a+1,q=a-1,h=high?1:-1;
  const norm=1/(p-h*q*c+k);
  const b0=a*(p+h*q*c+k)*norm,b1=-2*h*a*(q+h*p*c)*norm,b2=a*(p+h*q*c-k)*norm;
  const a1=2*h*(q-h*p*c)*norm,a2=(p-h*q*c-k)*norm;
  let u=0,v=0;
  return x=>{
    const y=b0*x+u;
    u=b1*x-a1*y+v;v=b2*x-a2*y;
    return y;
  };
}
function equalizer(bass,treble) {
  const low=bass?shelf(bass,150,false):null,high=treble?shelf(treble,4500,true):null;
  return low&&high?x=>high(low(x)):low??high;
}

export function voiceProcessor({bass=0,treble=0,ratio=1}={}) {
  if(!bass&&!treble&&ratio===1) return null;
  const left=equalizer(bass,treble),right=equalizer(bass,treble);
  const power=1/ratio-1;
  let gain=1;
  return {
    x:0,y:0,
    process(x,y) {
      if(left) {x=left(x);y=right(y);}
      if(power) {
        const peak=Math.max(Math.abs(x),Math.abs(y));
        const target=peak>threshold?(peak/threshold)**power:1;
        gain+=(target-gain)*(target<gain?attack:release);
      }
      this.x=x*gain;this.y=y*gain;
    }
  };
}
