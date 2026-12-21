// The panel and server share the same fixed model IDs. Projects never set them.
export const defaultStableModel='small-sfx';
export const stableModels=Object.freeze({'small-sfx':'Small SFX',medium:'Medium'});

// Multiple local takes use one process and a sequence of complete RIFF
// files. Never trust chunk sizes or a count supplied by an audio generator.
export const maxTakes=4;
export const batchType='application/octet-stream';
export const validBatch=(count,seconds)=>Number.isInteger(count)&&count>=1&&count<=maxTakes&&
  Number.isFinite(seconds)&&seconds>=.5&&count*seconds<=30;

export function takeWaves(bytes,count) {
  if(!(bytes instanceof Uint8Array)||!Number.isInteger(count)||count<1||count>maxTakes||
     bytes.length>44*count+30*96000*6) return null;
  const data=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const waves=[];
  let offset=0;
  for(let i=0;i<count;i++) {
    if(offset+44>bytes.length||data.getUint32(offset)!==0x52494646||
        data.getUint32(offset+8)!==0x57415645) return null;
    const size=8+data.getUint32(offset+4,true);
    if(size<44||offset+size>bytes.length) return null;
    waves.push(bytes.subarray(offset,offset+size));
    offset+=size;
  }
  return offset===bytes.length?waves:null;
}
