import test from 'node:test';
import assert from 'node:assert/strict';
import {camera} from '../web/renderer.mjs';
import {axisMove,dragCommand,planePoint,projectPoint,transformEdit,pivot,worldControls,pathEdit,poseTargets,snapPoints} from '../web/manipulation.mjs';
import {defaultPose,layerSpace,plus,minus} from '../web/pose.mjs';
import {beamFixture,spatialFixture} from './fixtures.mjs';
import {timeline} from '../web/timing.mjs';

function near(actual,expected) {
  assert.equal(actual.length,expected.length);
  for(const [i,n] of actual.entries()) assert.ok(Math.abs(n-expected[i])<1e-4,actual+' ≠ '+expected);
}

test('Screen rays stay on a world axis and the view plane in both projections',()=>{
  const p=beamFixture();
  for(const ortho of [true,false]) for(const [w,h] of [[640,480],[480,720]]) for(const yaw of [-1.17,0,.36,2.67]) {
    const cam=camera({yaw,pitch:.26,zoom:1.7,ortho},p,w,h);
    const a=[14,25,87],b=[38,25,87],v=[1,0,0];
    const start=projectPoint(cam,w,h,a),finish=projectPoint(cam,w,h,b);
    near(planePoint(cam,w,h,start,a),a);
    near([axisMove(cam,w,h,finish,a,v)],[24]);
    const state={w,h,cam,start,center:a,axis:0,mode:'move'};
    near(dragCommand(state,finish,0,[]).move,[24,0,0]);
    near(dragCommand(state,finish,10,[]).move,[26,0,0]);
    near(dragCommand(state,finish,0,[[39,25,87]]).move,[25,0,0]);
  }
  const cam=camera({yaw:0,pitch:0,zoom:1,ortho:true},p,400,400);
  assert.equal(axisMove(cam,400,400,[200,200],[0,0,75],[0,1,0]),null);
});

test('Rotate and scale around one group pivot without losing layer-local paths',()=>{
  const p=beamFixture(),indices=[0,1],a=pivot(p.layers[0]),b=pivot(p.layers[1]);
  const {center}=poseTargets(p,indices);
  const q=transformEdit(p,indices,{axis:2,turn:90,scale:2,move:[10,0,4]});
  for(const [i,v] of [a,b].entries()) {
    const [x,y,z]=minus(v,center);
    near(pivot(q.layers[i]),plus(center,[10-2*y,2*x,4+2*z]));
  }
  assert.deepEqual(q.layers[1].travel,p.layers[1].travel);
  assert.equal(p.layers[0].pose,undefined);
  assert.equal(q.layers[2],p.layers[2]);
  const inverse=transformEdit(q,indices,{axis:2,turn:-90,scale:.5,move:[-10,0,-4]});
  near(pivot(inverse.layers[0]),a);
  near(pivot(inverse.layers[1]),b);
  assert.ok(snapPoints(p,[0]).length>0);
});

test('World handle deltas stay exact even after rotation and scaling',()=>{
  const p=beamFixture();
  p.layers[1].pose={...defaultPose,x:9,rx:90,ry:-90,rz:30,scale:2};
  for(const k of [0,1,2,3]) {
    const prev=worldControls(p.layers[1]),delta=[4,-8,6];
    const q=pathEdit(p,1,k,delta);
    near(worldControls(q.layers[1])[k],plus(prev[k],delta));
  }
  const rotated=transformEdit(p,[1],{turn:73,axis:0});
  const restored=transformEdit(rotated,[1],{turn:-73,axis:0});
  near(layerSpace(restored.layers[1]).world([5,8,3]),layerSpace(p.layers[1]).world([5,8,3]));
});

test('Transform a Follow chain once. A locked or invalid selection aborts the entire edit',()=>{
  const p=spatialFixture();
  const q=transformEdit(p,[0,1],{move:[25,0,10]});
  assert.deepEqual(timeline(q.layers)[0].pose,q.layers[1].pose);
  assert.equal(q.layers[0].pose,undefined);
  assert.throws(()=>transformEdit(p,[0],{move:[2,3,4]}));
  assert.throws(()=>transformEdit(p,[1,2],{move:[3000,0,0]}));
  p.layers[0].locked=true;
  assert.throws(()=>transformEdit(p,[1],{scale:2}));
  assert.throws(()=>transformEdit(p,[0,1],{turn:180}));
  assert.throws(()=>pathEdit(p,1,2,[12,2,0]));
  assert.equal(p.layers[1].pose,undefined);
});
