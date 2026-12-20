import test from 'node:test';
import assert from 'node:assert/strict';
import {skillSample,skillIds} from '../web/skill-samples.mjs';
import {contacts} from '../web/skill.mjs';
import {validate} from '../web/project.mjs';
import {playProject,shotLayout,defaultAim,windUp,fire,advanceShot,shotFrame,shotCamera,
  projectPoint,aimPoint} from '../web/playtest.mjs';

test('a playtest is detached, accepts named or custom cues and never guesses a missing range',()=>{
  const p=skillSample('lotus-bloom');
  const local=playProject(p);
  local.skill.seconds=.6;
  assert.notEqual(p.skill.seconds,.6);
  delete p.skill;
  const result=playProject(p);
  assert.equal(result.skill.routes.guard,'guard');
  assert.ok(!p.skill);
  p.markers=p.markers.slice(0,2);
  p.markers[0].cue.id='focus';
  p.markers[1].cue.id='cast';
  const custom=validate(playProject(p));
  assert.equal(custom.skill.routes.charge,'focus');
  assert.equal(custom.skill.routes.hit,'cast');
  assert.equal(custom.skill.routes.cancel,'cast');
  p.markers.shift();
  assert.equal(playProject(p),null);
  delete p.markers;
  assert.equal(playProject(p),null);
});

test('ten shots keep the selected target, contact, power and timing even after a skipped frame',()=>{
  for(const id of skillIds) {
    const p=skillSample(id);
    const layout=shotLayout(p);
    for(const branch of contacts) {
      const aim=defaultAim(layout,branch);
      assert.equal(aim[2],branch==='ground'?-72:0);
      const charging=windUp(p,1);
      assert.equal(advanceShot(p,charging,70,aim,branch),charging);
      const wait=p.skill.seconds*.5;
      const shot=fire(p,charging,1+wait,aim,branch);
      assert.ok(Math.abs(shot.power-.5)<1e-8);
      assert.equal(shot.signal,'release');
      const x=aim[0];
      aim[0]=0;
      assert.equal(shot.aim[0],x);
      assert.equal(fire(p,shot,2,aim,branch),null);
      const t=shot.at+shot.cue.end-shot.cue.start;
      const contact=advanceShot(p,shot,t+.15,aim,'guard');
      assert.equal(contact.signal,branch);
      assert.equal(contact.power,shot.power);
      assert.equal(contact.aim[0],x);
      const sample=shotFrame(p,contact,t+.15);
      assert.ok(Math.abs(sample.time-contact.cue.start-.15)<1e-8);
      assert.ok(sample.impact>0&&sample.impact<=1);
      assert.equal(advanceShot(p,contact,t+3,aim,branch),null);
      const auto=advanceShot(p,windUp(p,1,true),t+wait+.15,aim,branch);
      assert.equal(auto.signal,branch);
      assert.ok(Math.abs(auto.power-1)<1e-8);
      assert.equal(advanceShot(p,windUp(p,1,true),30,aim,branch),null);
    }
  }
});

test('impact framing follows the remapped cue and stays continuous across release',()=>{
  for(const id of ['prism-rail','gale-crescent','thunder-lance']) {
    const p=skillSample(id),layout=shotLayout(p);
    const view={yaw:.34,pitch:.23,zoom:1,ortho:false};
    const camera=(frame,aim,w=800)=>shotCamera(p,layout,aim,frame,view,w,400);
    for(const branch of ['hit','ground','guard']) {
      const aim=defaultAim(layout,branch);
      const shot=fire(p,windUp(p,0),2,aim,branch),t=2+shot.cue.end-shot.cue.start;
      const reaction=advanceShot(p,shot,t,aim,branch);
      const before=camera(shotFrame(p,shot,t-1e-6),aim);
      const after=camera(shotFrame(p,reaction,t+1e-6),aim);
      assert.ok(Math.abs(before.span-after.span)<.0001);
      assert.ok(Math.abs(before.placement.center[2]-after.placement.center[2])<.0001);
      if(branch==='hit'&&id!=='thunder-lance') {
        const active=shotFrame(p,reaction,t+.29);
        const narrow=camera(active,aim,360);
        assert.ok(narrow.span*narrow.aspect>418);
      }
      if(branch==='ground') {
        const active=shotFrame(p,reaction,t+.27),cam=camera(active,aim);
        assert.ok(cam.span>370||id==='thunder-lance');
        assert.ok(camera(active,aim,320).span>cam.span);
        p.skill.routes.guard='ground';
        assert.equal(camera({...active,response:'guard'},aim).span,cam.span);
        p.skill.routes.guard='guard';
      }
    }
  }
});

test('cancel from charge or flight never triggers a delayed contact',()=>{
  const p=skillSample('rime-arrow'),aim=[250,0,0];
  const charge=windUp(p,0);
  assert.equal(shotFrame(p,null,0).power,0);
  for(const run of [charge,fire(p,charge,.1,aim,'hit')]) {
    const cancel=fire(p,run,.2,aim,'hit',true);
    assert.equal(cancel.signal,'cancel');
    assert.equal(advanceShot(p,cancel,.21,aim,'hit'),cancel);
    assert.equal(advanceShot(p,cancel,2,aim,'hit'),null);
    assert.equal(fire(p,cancel,.3,aim,'hit',true),null);
  }
});

test('a reachable ground contact tracks the pointer at low, high and inverted angles',()=>{
  const p=skillSample('thunder-lance'),layout=shotLayout(p);
  const frame=shotFrame(p,windUp(p,0),.21),anchor=defaultAim(layout,'ground');
  for(const [w,h] of [[890,380],[352,410]]) for(const pitch of [-1.28,-.4,0,.23,1.18]) {
    for(const yaw of [.34,Math.PI/2,Math.PI,-1.13]) {
      const cam=shotCamera(p,layout,anchor,frame,{yaw,pitch,zoom:1},w,h);
      for(const point of [anchor,[layout.reach-61,96,-72],[layout.reach+53,-92,-72]]) {
        const [x,y]=projectPoint(cam,point);
        const picked=aimPoint(cam,layout,x,y,'ground');
        for(let i=0;i<3;i++) assert.ok(Math.abs(picked[i]-point[i])<1e-6);
      }
    }
  }
  const cam=shotCamera(p,layout,anchor,frame,{yaw:0,pitch:.23,zoom:1},890,380);
  const [x,y]=projectPoint(cam,anchor);
  for(const delta of [-15,15]) {
    const [u,v]=projectPoint(cam,aimPoint(cam,layout,x+8,y+delta,'ground'));
    assert.ok(Math.hypot(u-x-8,v-y-delta)<1e-6);
  }
  const horizon=cam.height*(.5-cam.eye[2]/(cam.perspective*cam.up[2]));
  assert.equal(aimPoint(cam,layout,x,horizon-1,'ground')[1],-120);
  assert.equal(aimPoint(cam,layout,x,horizon+1,'ground')[1],-120);
});

test('aim is the inverse projection in all quadrants and remains bounded off stage',()=>{
  const p=skillSample('gale-crescent'),layout=shotLayout(p);
  const frame=shotFrame(p,windUp(p,0),.24);
  const point=defaultAim(layout,'hit');
  for(const pitch of [-1.1,.22,1.3]) for(const yaw of [0,Math.PI/2,Math.PI,1.5*Math.PI]) {
    const cam=shotCamera(p,layout,point,frame,{yaw,pitch,zoom:1.1},920,468);
    const [x,y]=projectPoint(cam,point);
    const [a,b]=projectPoint(cam,aimPoint(cam,layout,x+16,y-12,'hit'));
    assert.ok(Math.hypot(a-x-16,b-y+12)<1e-6);
    const [u,v,z]=aimPoint(cam,layout,-20000,50000,'ground');
    assert.ok(u>=layout.reach*.2&&u<=layout.reach+64&&Math.abs(v)<=120);
    assert.equal(z,-72);
  }
  for(const layer of p.layers) delete layer.castRole;
  assert.equal(shotLayout(p),null);
  assert.equal(aimPoint({},null,1,2,'ground'),null);
  const still=shotCamera(p,null,null,frame,{yaw:0,pitch:0,zoom:1},440,280);
  assert.deepEqual(still.placement.center,[0,0,p.focus]);
});
