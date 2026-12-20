import {tr} from './i18n.mjs';

// Validate both MIME and signature before decoding a user-selected Blob.
async function referenceType(file) {
  if(!(file instanceof Blob)) return;
  const bytes=new Uint8Array(await file.slice(0,12).arrayBuffer());
  const at=(start,...signature)=>signature.every((n,i)=>bytes[start+i]===n);
  const tag=String.fromCharCode(...bytes);
  switch(file.type) {
    case 'image/png': if(at(0,137,80,78,71,13,10,26,10)) return 'image/png';break;
    case 'image/jpeg': if(at(0,255,216,255)) return 'image/jpeg';break;
    case 'image/webp': if(tag.startsWith('RIFF')&&tag.slice(8)==='WEBP') return 'image/webp';break;
    case 'video/webm': if(at(0,26,69,223,163)) return 'video/webm';break;
    case 'video/mp4':
    case 'video/quicktime':
      if(['ftyp','moov','mdat','wide','free','skip'].includes(tag.slice(4,8)))
        return file.type==='video/mp4'?'video/mp4':'video/quicktime';
  }
}

function waitForMedia(video,event) {
  return new Promise((resolve,reject)=>{
    const done=()=>{
      clearTimeout(timer);
      video.removeEventListener(event,ok);
      video.removeEventListener('error',fail);
    };
    const ok=()=>{done();resolve();},fail=()=>{done();reject(Error(tr('review.media')));};
    const timer=setTimeout(fail,12000);
    video.addEventListener(event,ok);
    video.addEventListener('error',fail);
  });
}

async function drawVideo(blob,draw) {
  const video=document.createElement('video');
  video.muted=true;
  video.preload='auto';
  const url=URL.createObjectURL(blob);
  try {
    // Only use a browser-issued media URL from this page's own origin.
    const local=new URL(url);
    if(local.protocol!=='blob:'||local.origin!==(globalThis.location?.origin??'null'))
      throw Error(tr('review.media'));
    const ready=waitForMedia(video,'loadeddata');
    video.src=local.href;
    await ready;
    if(!Number.isFinite(video.duration)||video.duration<=0) throw Error(tr('review.duration'));
    for(let i=0;i<9;i++) {
      const seeked=waitForMedia(video,'seeked');
      video.currentTime=(i+.5)/9*video.duration;
      await seeked;
      draw(video,video.videoWidth,video.videoHeight,i);
    }
  } finally {
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}

export async function readFrames(file,onFrame) {
  const type=await referenceType(file);
  if(!type) throw Error(tr('review.media'));
  const blob=file.slice(0,file.size,type);
  const video=type.startsWith('video/');
  const draw=(source,w,h,i)=>{
    if(!w||!h) throw Error(tr('review.media'));
    onFrame(source,w,h,i,video);
  };
  if(video) await drawVideo(blob,draw);
  else {
    const image=await createImageBitmap(blob).catch(()=>{throw Error(tr('review.media'));});
    try {draw(image,image.width,image.height,0);}
    finally {image.close();}
  }
}

// Only the explicit AI reference action needs a contact sheet.
export async function referenceSheet(file) {
  let canvas;
  await readFrames(file,(source,w,h,i,video)=>{
    const columns=video?3:1;
    const tw=video?480:1024,th=video?270:768;
    if(!i) {
      canvas=document.createElement('canvas');
      canvas.width=columns*tw;canvas.height=columns*th;
      const ctx=canvas.getContext('2d');
      ctx.fillStyle='#090a0f';ctx.fillRect(0,0,canvas.width,canvas.height);
    }
    const k=Math.min(tw/w,th/h);
    canvas.getContext('2d').drawImage(source,tw*(i%columns)+(tw-w*k)/2,
      th*Math.floor(i/columns)+(th-h*k)/2,w*k,h*k);
  });
  const data=canvas.toDataURL('image/jpeg',.84).split(',')[1];
  if(!data||data.length>1200000) throw Error(tr('review.size'));
  return data;
}
