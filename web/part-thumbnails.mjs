import {camera,kernel,createRenderer,referenceFrame} from './renderer.mjs';
import {composeParts,partAtlas} from './parts.mjs';
import {tr} from './i18n.mjs';
import {icon} from './icons.mjs';

const {width,height}=partAtlas;

// One lazy, reusable kernel for the whole shelf. Sampling a thumbnail must
// never seek the main preview, replace its surface shaders or play sound.
export function thumbnailRenderer(bytes) {
  let promise;
  async function create() {
    const core=await kernel(bytes),canvas=document.createElement('canvas');
    let source,render;
    return (project,time,output,animate=false)=>{
      if(project!==source) {
        source=null;core.set(project);source=project;
      }
      const cam=camera({yaw:.48,pitch:.3,zoom:1,ortho:false},project,width,height);
      const ctx=output.getContext('2d');
      // Covers can have 24 different shader programs. Draw one still per
      // frame with the catalog rasterizer and skip WebGL compilation until
      // the user actually plays a thumbnail.
      if(!animate) {
        const frame=core.frame(project.seed,time,cam);
        const image=referenceFrame(frame,cam,height,width,core,true);
        ctx.putImageData(new ImageData(image,width,height),0,0);
        return;
      }
      render??=createRenderer(canvas,core);
      render(render.sample(project.seed,time,cam),cam,width,height,false);
      ctx.drawImage(canvas,0,0,width,height);
    };
  }
  return ()=>promise??=create().catch(e=>{promise=null;throw e;});
}

export function partThumbnails({gallery,renderer,metadata,label,button,tell,active}) {
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const motion=document.createElement('canvas');
  motion.width=width;motion.height=height;motion.className='part-motion';
  motion.setAttribute('aria-hidden','true');
  const covers=[];
  let current,draw,loading,failed=false;
  function stop() {
    if(!current) return;
    current.play.setAttribute('aria-pressed','false');
    current.play.innerHTML=icon('play',13);
    motion.remove();current=null;
  }
  function attach(tile,add,id,project,cover) {
    if(cover) covers.push({id,project,cover,tile});
    const play=button('',()=>{
      if(current?.tile===tile&&current.manual) stop();
      else start(true);
    },'plain part-star part-play','play');
    play.title=tr('library.play',{part:label(id)});
    play.setAttribute('aria-label',play.title);
    play.setAttribute('aria-pressed','false');
    tile.append(play);
    function start(manual) {
      if(!manual&&(reduced.matches||current?.manual)) return;
      stop();
      const at=performance.now()+(manual?0:170);
      current={tile,add,id,manual,at,next:at,play,project};
    }
    add.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse') start(false);});
    add.addEventListener('focus',()=>{if(add.matches(':focus-visible')) start(false);});
    const leave=()=>{if(current?.tile===tile&&!current.manual) stop();};
    tile.addEventListener('pointerleave',leave);
    add.addEventListener('blur',leave);
    add.addEventListener('dragstart',stop);
    add.addEventListener('click',stop);
  }
  function paint(now) {
    if(failed||document.hidden||!active()) {stop();return;}
    if(current&&(current.tile.hidden||!current.tile.isConnected||(!current.manual&&reduced.matches))) stop();
    const animate=current&&now>=current.next;
    if(!animate&&!covers.length) return;
    const index=animate?-1:covers.findIndex(({tile})=>!tile.hidden);
    if(!animate&&index<0) return;
    if(!draw) {
      loading??=renderer().then(fn=>{draw=fn;}).catch(e=>{
        failed=true;stop();if(active()) tell(e.message,true);
      });
      return;
    }
    try {
      if(!animate) {
        const [{project,cover,id}]=covers.splice(index,1);
        draw(project,metadata(id).at,cover);
        return;
      }
      const {id,at,add,play}=current;
      const part=metadata(id);
      const project=current.project??=composeParts(part.recipe??[{id}]);
      const time=(part.at+(now-at)/1000)%project.duration;
      draw(project,time,motion,true);
      if(!motion.isConnected) {
        add.firstChild.after(motion);
        play.innerHTML=icon('pause',13);play.setAttribute('aria-pressed','true');
      }
      current.next=now+1000/12;
    } catch(e) {stop();tell(e.message,true);}
  }
  gallery.addEventListener('scroll',stop,{passive:true});
  return {attach,paint,stop,reset(){stop();covers.length=0;}};
}
