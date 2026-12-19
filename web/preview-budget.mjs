// Editing-only limits. Never change the authored Look, recording resolution
// or an engine export in response to the speed of the editor.
const preference='tsubunova.fastPreview';
export function bindPreviewBudget(toggle,invalidate) {
  let enabled=false;
  try {enabled=localStorage.getItem(preference)==='1';} catch {}
  const reflect=()=>toggle.setAttribute('aria-pressed',enabled);
  reflect();
  toggle.onclick=()=>{
    enabled=!enabled;reflect();invalidate();
    try {localStorage.setItem(preference,enabled?'1':'0');} catch {}
  };
  return playing=>enabled&&playing;
}

export function previewSize(width,height,density,comparing,fast) {
  const budget=(fast?921600:2073600)/(comparing?2:1);
  const preferred=fast?1:Math.min(2,Math.max(1.5,density));
  const ratio=Math.min(preferred,Math.sqrt(budget/Math.max(width*height,1)));
  return {w:Math.max(1,Math.round(width*ratio)),h:Math.max(1,Math.round(height*ratio))};
}

export function previewCamera(cam,zoom,fast) {
  cam.clip=fast||zoom>=1.5;
  if(fast&&(cam.look?.quality==='high'||cam.look?.quality==='medium'))
    cam.look={...cam.look,quality:'low'};
  return cam;
}
