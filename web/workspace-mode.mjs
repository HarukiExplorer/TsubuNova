// The workspace preference never participates in the saved project, undo
// history, playback clock or export. Older installations keep all controls.
const key='tsubunova.simpleWorkspace';
export function bindWorkspace($,root,refresh) {
  const simple=$('mode-simple'),full=$('mode-full');
  let basic=false;
  try {basic=localStorage.getItem(key)==='1';} catch {}
  function paint() {
    root.classList.toggle('simple-view',basic);
    simple.setAttribute('aria-pressed',basic);
    full.setAttribute('aria-pressed',!basic);
  }
  function choose(value) {
    if(value===basic) return;
    basic=value;paint();
    try {localStorage.setItem(key,basic?'1':'0');} catch {}
    refresh();
  }
  simple.onclick=()=>choose(true);
  full.onclick=()=>choose(false);
  paint();
  return {get simple(){return basic;},expand:()=>choose(false)};
}

const essentials=new Set(['delay','life','size','radius','glow','count']);
export const essentialSetting=key=>essentials.has(key);
