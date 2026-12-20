import test from 'node:test';
import assert from 'node:assert/strict';
import {addContact,contactNames} from '../web/contact.mjs';
import {buildShot} from '../web/action.mjs';
import {defaultPose,layerSpace} from '../web/pose.mjs';
import {timeline,positionAt} from '../web/timing.mjs';
import {parseProject,serializeProject} from '../web/project.mjs';
import {library,unityLibrary} from '../lib/export.mjs';

test('Surface marks freeze the transformed projectile centre without disturbing its trajectory',()=>{
  const {project:p,shot}=buildShot({drift:42,lead:true});
  p.layers[2].pose={...defaultPose,x:-18,y:46,z:12,ry:29,rz:60,scale:.85};
  const source=timeline(p.layers)[2],time=shot.launch+.5*shot.flight;
  const [x,y,z]=layerSpace(source).world(positionAt(source,time)),before=serializeProject(p);
  for(const style of contactNames) {
    const next=addContact(p,{index:2,time,style}),l=next.layers.at(-1);
    assert.equal(l.delay,time);
    assert.equal(l.pose.x,x);assert.equal(l.pose.y,y);
    assert.equal(l.pose.z,z+(style==='heat'?l.radius*.48:.4));
    assert.equal(l.surface,style==='heat'?'shell':'plane');
    assert.equal(l.travel,undefined);
    assert.equal(l.sfx.voice,'silent');
    assert.deepEqual(parseProject(serializeProject(next)),next);
    for(const code of [library,unityLibrary]) assert.ok(code([next]).length>200);
  }
  assert.equal(serializeProject(p),before);
});

test('Stamp placement checks the layer, style and remaining clip duration',()=>{
  const p=buildShot().project;
  const opts={index:0,time:p.duration-.1,style:'cracks'};
  assert.equal(addContact(p,opts).layers.at(-1).life,.1);
  for(const patch of [{time:p.duration-.06},{time:NaN},{time:-.1},{index:-1},{index:24},{index:'0'},{style:['seal']},{style:'toString'}])
    assert.throws(()=>addContact(p,{...opts,...patch}));
  assert.equal(p.layers.length,10);
});
