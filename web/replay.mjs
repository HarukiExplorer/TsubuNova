import {signalSkill,skillMix,contacts} from './skill.mjs';
import {tr} from './i18n.mjs';

const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
const smooth=n=>n*n*(3-2*n);

// A deliberately small game driver. The runtime only reacts to signals.
// This range supplies one target decision when the flight has elapsed.
export function windUp(p,now,auto=false) {
  return {...signalSkill(p,null,'charge'),at:now,auto};
}

export function fire(p,run,now,aim,branch,cancel=false) {
  if(!run||!contacts.includes(branch)) return null;
  const next=signalSkill(p,run,cancel?'cancel':'release',Math.max(0,now-run.at));
  if(run.signal==='release') {aim=run.aim;branch=run.branch;}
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
  return {signal:run?signal:'idle',time,elapsed,duration,end:cue.end,impact,response,
    intensity:mix.intensity,radius:mix.radius,volume:mix.volume,power:run?mix.power:0};
}

// One independent clock per shot. Ranges are half open on both the replay
// and authoring timelines. cut=0 cancels the charge, a positive value
// interrupts flight that many seconds after release. null lets it resolve.
export function replayPlan(p,{hold=p.skill?.seconds,branch='hit',cut=null}={}) {
  const bad=()=>{throw Error(tr('replay.invalid'));};
  if(!p.skill||!contacts.includes(branch)||!Number.isFinite(hold)||hold<0||hold>30||
    (cut!==null&&(!Number.isFinite(cut)||cut<0))) bad();
  const parts=[];
  const charge=windUp(p,0);
  const span=run=>run.cue.end-run.cue.start;
  const add=(run,length)=>{
    const until=Math.round((run.at+length)*1e9)/1e9;
    if(until>run.at) parts.push({...run,until});
    return until;
  };
  const releaseAt=add(charge,hold);
  const flight=fire(p,charge,releaseAt,null,branch);
  if(cut!==null&&cut>=span(flight)-1e-9) bad();
  const contactAt=cut===0?releaseAt:add(flight,cut??span(flight));
  const final=cut!==null?fire(p,cut===0?charge:flight,contactAt,null,branch,true):
    {...signalSkill(p,flight,branch),at:contactAt,branch};
  const duration=add(final,span(final));
  return {skill:{...p.skill,routes:{...p.skill.routes}},hold,branch,cut,parts,duration};
}

// Random access also works after a skipped frame, an interrupted release or
// a held loop. Never sample the adjacent branch on the last frame.
export function replayAt(plan,seconds) {
  if(!Number.isFinite(seconds)) throw Error(tr('replay.invalid'));
  const now=clamp(seconds,0,plan.duration-1e-9);
  const part=plan.parts.find(piece=>now<piece.until);
  return shotFrame(plan,part,now);
}
