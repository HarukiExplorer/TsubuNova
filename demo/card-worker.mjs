import {cardFrame} from '../web/card-frame.mjs';
import {packCard} from '../web/card.mjs';
import {kernel} from '../web/renderer.mjs';
import {setLanguage} from '../web/i18n.mjs';

async function simulation(project) {
  const high=project.look?.quality==='high'&&project.layers.some(l=>l.enabled&&l.motion==='volume');
  const response=await fetch(high?'/tsubunova-hd.wasm':'/tsubunova.wasm');
  if(!response.ok) throw Error('Missing renderer');
  return kernel(await response.arrayBuffer());
}

self.onmessage=async({data:{project,view,language}})=>{
  try {
    setLanguage(language);
    const frame=await cardFrame(project,view,simulation);
    const stream=new Blob([frame.scanlines]).stream().pipeThrough(new CompressionStream('deflate'));
    self.postMessage(packCard(frame,new Uint8Array(await new Response(stream).arrayBuffer())));
  } catch {self.postMessage(null);}
};
