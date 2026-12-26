import test from 'node:test';
import assert from 'node:assert/strict';
import {skillSample,skillIds} from '../web/skill-samples.mjs';
import {windUp,fire,advanceShot,shotFrame,replayPlan,replayAt} from '../web/replay.mjs';
import {contacts} from '../web/skill.mjs';
import {gameCues} from '../web/timeline-range.mjs';

test('random access matches the live driver for every shot, including cuts, taps and held loops',()=>{
  for(const id of skillIds) {
    const p=skillSample(id),charge=windUp(p,0);
    for(const hold of [0,.022,p.skill.seconds,3*p.skill.seconds+.14]) {
      for(const branch of contacts) for(const cut of [null,0,.1]) {
        const plan=replayPlan(p,{hold,branch,cut});
        const release=fire(p,charge,hold,null,branch);
        const cancel=cut===null?null:fire(p,cut?release:charge,hold+cut,null,branch,true);
        assert.equal(plan.parts.at(-1).signal,cancel?'cancel':branch);
        for(const part of plan.parts) {
          assert.equal(replayAt(plan,part.at).signal,part.signal);
          for(const f of [.98,.45,.05]) {
            const t=part.at+(part.until-part.at)*f;
            const live=t<hold?charge:cancel&&t>=cancel.at?cancel:advanceShot(p,release,t,null,branch);
            const seen=shotFrame(p,live,t),actual=replayAt(plan,t);
            for(const [k,v] of Object.entries(seen)) {
              if(typeof v==='number') assert.ok(Math.abs(v-actual[k])<1e-7,id+' '+k);
              else assert.equal(actual[k],v);
            }
          }
        }
        assert.ok(replayAt(plan,plan.duration).time<plan.parts.at(-1).cue.end);
        assert.deepEqual(replayAt(plan,-1),replayAt(plan,0));
      }
    }
  }
});

test('a remapped or interrupted skill uses the actual named ranges and a stable timing snapshot',()=>{
  const p=skillSample('thunder-lance');
  const guard=replayPlan(p,{branch:'guard'});
  assert.equal(guard.duration,2.48);
  assert.equal(replayAt(guard,1.44).time,2.98);
  assert.equal(replayPlan(p,{cut:0}).duration,1.9);
  assert.equal(replayPlan(p,{cut:.1}).duration,2);
  p.skill.routes.guard='ground';
  p.skill.seconds=2;
  const remap=replayPlan(p,{branch:'guard'});
  assert.equal(remap.duration,3.89);
  assert.equal(replayAt(remap,2.34).time,gameCues(p).find(c=>c.id==='ground').start);
  assert.equal(replayAt(guard,.55).power,.5);
  assert.equal(guard.skill.routes.guard,'guard');
  const flight=fire(p,windUp(p,0),1,[5,6,7],'guard');
  const canceled=fire(p,flight,1.1,[8,9,10],'ground',true);
  assert.deepEqual(canceled.aim,[5,6,7]);
  assert.equal(canceled.branch,'guard');
  for(const data of [{branch:'toString'},{hold:-1},{hold:31},{cut:NaN},{cut:-1},{cut:.34},{cut:'0'}])
    assert.throws(()=>replayPlan(p,data));
  assert.throws(()=>replayAt(guard,Infinity));
});
