import {castLayout} from './cast.mjs';
import {timeline} from './timing.mjs';
import {layerSpace} from './pose.mjs';
import {gameCues} from './timeline-range.mjs';
import {camera} from './renderer.mjs';
import {bindSkill,skillMix,signalSkill,contacts,defaultSkill,signals} from './skill.mjs';

const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
const dot=(a,b)=>a.reduce((n,k,i)=>n+k*b[i],0);
const smooth=n=>n*n*(3-2*n);

export function playProject(p) {
  if(p.skill) return structuredClone(p);
  const cues=gameCues(p);
  const skill=defaultSkill();
  for(const signal of signals) {
    const available=cues.filter(c=>c.loop===(signal==='charge'));
    if(!available.length) return null;
    skill.routes[signal]=(available.find(c=>c.id===signal)??available[0]).id;
  }
  return bindSkill(p,skill);
}

export function shotLayout(project) {
  const rig=castLayout(project);
  const route=rig&&project.layers[rig.core].travel;
  if(!route) return null;
  const reach=Math.hypot(route.toX-route.x,route.toY-route.y);
  // Fit the camera to the actual marker. Keeping the launch and guard
  // out of a ground shot avoids framing a tall bolt from another event.
  const layers=timeline(project.layers);
  const framing=new Map();
  for(const cue of gameCues(project)) {
    let rise=0,span=305,width=342;
    for(const layer of layers) {
      if(!layer.enabled||layer.delay>=cue.end-1e-6||layer.delay+layer.life<=cue.start+1e-6) continue;
      const {motion,height,travel}=layer;
      if(motion==='gather') span=Math.max(span,2.6*Math.abs(height));
      if(motion==='blade') width=Math.max(width,3*Math.hypot(layer.radius,height));
      if(motion==='bolt'||motion==='ice'||motion==='beam') {
        const tip=motion==='beam'&&travel?[travel.toX,travel.toY,travel.toZ]:[0,0,height];
        const space=layerSpace(layer),end=space.world(tip);
        rise=Math.max(rise,end[2]);
        if(motion==='beam'&&travel) {
          const start=space.world([travel.x,travel.y,travel.z]);
          width=Math.max(width,2.56*Math.max(Math.hypot(...start),Math.hypot(...end)));
        }
      }
    }
    framing.set(cue.id,{rise,span,width});
  }
  return {reach:clamp(reach||220,110,490),lift:route.lift,framing};
}

export function defaultAim(layout,branch) {
  return layout?[layout.reach,0,branch==='ground'?-72:0]:null;
}

// A deliberately small game driver. The runtime only reacts to signals.
// This range supplies one target decision when the flight has elapsed.
export function windUp(p,now,auto=false) {
  return {...signalSkill(p,null,'charge'),at:now,auto};
}

export function fire(p,run,now,aim,branch,cancel=false) {
  if(!run||!contacts.includes(branch)) return null;
  const next=signalSkill(p,run,cancel?'cancel':'release',Math.max(0,now-run.at));
  return next?{...next,at:now,aim:aim?.slice(),branch}:null;
}

export function advanceShot(p,run,now,aim,branch) {
  if(!run) return null;
  const elapsed=Math.max(0,now-run.at);
  if(run.signal==='charge'&&run.auto&&elapsed>=p.skill.seconds) {
    run=fire(p,run,run.at+p.skill.seconds,aim,branch);
  }
  if(run.signal==='charge') return run;
  const end=run.at+run.cue.end-run.cue.start;
  if(now<end) return run;
  if(run.signal!=='release') return null;
  const next=signalSkill(p,run,run.branch);
  if(!next||now>=end+next.cue.end-next.cue.start) return null;
  return {...next,at:end,aim:run.aim,branch:run.branch};
}

export function shotFrame(p,run,now) {
  const elapsed=run?Math.max(0,now-run.at):now;
  const {signal,cue}=run??signalSkill(p,null,'charge');
  const duration=cue.end-cue.start;
  const time=cue.start+(cue.loop?elapsed%duration:Math.min(elapsed,duration));
  const mix=signal==='charge'?skillMix(p.skill,run?elapsed:p.skill.seconds*.74):run;
  const approach=signal==='release'?.54*smooth(clamp((elapsed/duration-.33)/.67,0,1)):0;
  const impact=contacts.includes(signal)?(.54+.46*smooth(Math.min(1,elapsed/.22)))*
    smooth(clamp((duration-elapsed)/Math.min(.32,duration/2),0,1)):approach;
  // Approach the chosen response during the flight. A tall hit and a
  // low shield can have different framing, with no jump at contact.
  const response=signal==='release'?run.branch:signal;
  return {signal:run?signal:'idle',time,end:cue.end,impact,response,
    intensity:mix.intensity,radius:mix.radius,volume:mix.volume,power:run?mix.power:0};
}

export function shotCamera(project,layout,aim,frame,view,w,h) {
  const cam=camera(view,project,w,h),{radius,intensity,impact}=frame;
  const focus=project.focus;
  cam.focus=0;
  if(!layout) {
    cam.placement={radius,intensity,center:[0,0,focus]};
    return cam;
  }
  const reach=layout.reach;
  const position=[reach*.46,0,3];
  const center=position.map((x,i)=>x+(aim[i]-x)*impact*.94);
  const {rise=0,span:minimum=305,width=342}=layout.framing.get(project.skill.routes[frame.response])??{};
  center[2]+=rise*.27*radius*impact;
  const span=Math.max(326,Math.abs(layout.lift)*2+172,(reach+248)/cam.aspect);
  const framed=Math.max(minimum*radius,2.09*rise*radius,290,width*radius/cam.aspect);
  cam.span=(span+(framed-span)*impact)/view.zoom;
  cam.perspective=.35/view.zoom;
  cam.placement={radius,intensity,center,target:aim};
  return cam;
}

// Pixel coordinates in the same view as the simulated vertices.
export function projectPoint(cam,point) {
  const local=point.map((v,i)=>v-cam.placement.center[i]);
  const distance=cam.span-dot(local,cam.eye)*cam.perspective;
  if(distance<=.00001) return null;
  return [cam.height*(cam.aspect*.5+dot(local,cam.right)/distance),
          cam.height*(.5-dot(local,cam.up)/distance)];
}

// If a ground ray misses, use the nearest projected edge. Perspective
// changes how a fraction along that edge maps back to the world.
function aimGround(cam,anchor,x,y,minX,maxX) {
  const {right,up,eye,perspective,height,aspect,span}=cam,center=cam.placement.center;
  const z=anchor[2],u=x/height-aspect*.5,v=.5-y/height;
  const ray=right.map((r,i)=>u*r+v*up[i]);
  const slope=eye[2]-perspective*ray[2];
  if(Math.abs(slope)>1e-7) {
    const offset=(z-center[2]-span*ray[2])/slope;
    const depth=span-perspective*offset;
    const a=center[0]+ray[0]*depth+eye[0]*offset;
    const b=center[1]+ray[1]*depth+eye[1]*offset;
    if(depth>0&&a>=minX&&a<=maxX&&Math.abs(b)<=120) return [a,b,z];
  }

  const corners=[[minX,-120,z],[maxX,-120,z],[maxX,120,z],[minX,120,z]];
  const screen=corners.map(p=>projectPoint(cam,p));
  const depth=corners.map(p=>span-perspective*dot(p.map((c,i)=>c-center[i]),eye));
  let nearest=anchor,error=Infinity;
  for(let i=0;i<4;i++) {
    const j=(i+1)%4,a=screen[i],b=screen[j];
    if(!a||!b) continue;
    const dx=b[0]-a[0],dy=b[1]-a[1],length2=dx*dx+dy*dy;
    const t=length2?clamp(((x-a[0])*dx+(y-a[1])*dy)/length2,0,1):0;
    const distance=Math.hypot(a[0]+t*dx-x,a[1]+t*dy-y);
    if(distance>=error) continue;
    error=distance;
    const k=t*depth[i]/((1-t)*depth[j]+t*depth[i]);
    nearest=corners[i].map((q,axis)=>q+(corners[j][axis]-q)*k);
  }
  return [clamp(nearest[0],minX,maxX),clamp(nearest[1],-120,120),z];
}

export function aimPoint(cam,layout,x,y,branch) {
  if(!layout) return null;
  const anchor=defaultAim(layout,branch);
  const minX=layout.reach*.2,maxX=layout.reach+64;
  if(branch==='ground') return aimGround(cam,anchor,x,y,minX,maxX);
  const origin=projectPoint(cam,anchor);
  if(!origin) return anchor;
  const relative=anchor.map((v,i)=>v-cam.placement.center[i]);
  const scale=(cam.span-dot(relative,cam.eye)*cam.perspective)/cam.height;
  const point=anchor.map((v,i)=>v+scale*((x-origin[0])*cam.right[i]+(origin[1]-y)*cam.up[i]));
  return [clamp(point[0],minX,maxX),clamp(point[1],-120,120),clamp(point[2],-91,114)];
}
