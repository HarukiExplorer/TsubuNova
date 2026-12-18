import test from 'node:test';
import assert from 'node:assert/strict';
import {packMesh} from '../web/geometry.mjs';
import {colliderData,collisionShape} from '../web/colliders.mjs';
import {validate,serializeProject,parseProject,requestText,generationSchema} from '../web/project.mjs';
import {editTargets,mergeEdit} from '../web/editing.mjs';
import {library,unityLibrary} from '../lib/export.mjs';
import {colliderFixture} from './fixtures.mjs';

test('Surface transforms, bounded BVH and exported clip data share a single coordinate space',()=>{
  const p=colliderFixture();
  assert.deepEqual(parseProject(serializeProject(p)),p);
  const c=p.layers[1].physics.collider;
  const {position}=collisionShape(c),data=colliderData(c);
  assert.equal(data[6],data.length);
  assert.ok(data.length<=17*8);
  for(let i=0;i<position.length;i++) assert.ok(position[i]>=data[i%3]&&position[i]<=data[3+i%3]);
  assert.equal(data,colliderData({...c}));
  const header=library([p]);
  assert.match(header,/Collider0_1\[\]/);
  assert.ok(header.includes(', Collider0_1, '+data.length+'}'));
  assert.match(unityLibrary([p]),/new ForceField\([^)]*new float\[\]/);
  c.x=12;
  assert.notDeepEqual(data,colliderData(c));
  const wall=collisionShape({kind:'wall',pitch:-90,z:25,size:10});
  assert.deepEqual(Array.from(wall.position),[10,-10,25,10,10,25,-10,10,25,-10,-10,25]);
});

test('File and provider edits keep the local collision mesh private and immutable',()=>{
  const p=colliderFixture();
  const mesh=p.layers[1].physics.collider.mesh;
  assert.deepEqual(editTargets(p),[0,1,2]);
  const text=requestText('more wind',p);
  assert.ok(!text.includes(mesh)&&!text.includes('collider'));
  assert.ok(!JSON.stringify(generationSchema).includes('collider'));
  const candidate=JSON.parse(text).currentProject;
  candidate.layers[0].physics.windX=39;
  candidate.layers[1].physics=null;
  candidate.layers[2].physics.collider={kind:'wall'};
  const merged=mergeEdit(p,candidate);
  assert.equal(merged.layers[0].physics.windX,39);
  assert.deepEqual(merged.layers[1].physics.collider,p.layers[1].physics.collider);
  assert.ok(!merged.layers[2].physics.collider);
  merged.layers[1].physics.collider.size=1;
  assert.equal(p.layers[1].physics.collider.size,170);
  candidate.layers[1].motion='bolt';
  assert.throws(()=>mergeEdit(p,candidate));
});

test('Reject malformed geometry, non-finite transforms, over-budget meshes and excessive overlap',()=>{
  const p=colliderFixture();
  const {mesh}=p.layers[1].physics.collider;
  const one=(collider,count=1)=>({...p.layers[0],physics:{collider},count});
  for(const c of [null,[],{}, {kind:'custom'}, {kind:'mesh'}, {kind:'mesh',mesh:'AAAA'}, {kind:'wall',mesh},
    {kind:'wall',size:0},{kind:'wall',x:1001},{kind:'wall',pitch:181},{kind:'wall',roll:NaN},{kind:'mesh',mesh,url:'x'}]) {
    assert.throws(()=>validate({...p,layers:[one(c)]}));
  }
  const large={kind:'mesh',mesh:packMesh([[0,0,0],[1,0,0],[0,1,0]],Array.from({length:2050*3},(_,i)=>i%3))};
  assert.equal(validate({...p,layers:[one(large,255)]}).layers.length,1);
  assert.throws(()=>validate({...p,layers:[one(large,256)]}),/524,288/);
  assert.throws(()=>validate({...p,layers:[one(large),one(large)]}),/4,096/);
});
