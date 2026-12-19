import test from 'node:test';
import assert from 'node:assert/strict';
import {cubicEase,keyArgs,curve,smoothKeys} from '../web/timing.mjs';
import {pasteKeys,snapAt,translateKeys} from '../web/key-tools.mjs';
import {mergeEdit} from '../web/editing.mjs';
import {validate,requestText,parseProject,serializeProject} from '../web/project.mjs';
import {library,unityLibrary} from '../lib/export.mjs';
import {spatialFixture} from './fixtures.mjs';

const pts=[25,10,25,100];

test('Cubic handles use outgoing time, preserve endpoints and keep all progress monotonic',()=>{
  assert.ok(Math.abs(cubicEase(.5,pts)-.802403)<.00001);
  for(const handles of [pts,[0,0,0,0],[100,0,0,100],[25,100,25,0],[100,100,100,0]]) {
    const values=Array.from({length:201},(_,i)=>cubicEase(i/200,handles));
    assert.equal(values[0],0);assert.equal(values.at(-1),1);
    assert.ok(values.every((v,i)=>!i||v>=values[i-1]-1e-10));
  }
  const keys=smoothKeys('scale',[.25,0],[.75,2]);
  Object.assign(keys[0],{ease:'bezier',handles:pts});
  assert.ok(Math.abs(curve(keys,'scale',.5)-1.604806)<.00001);
  assert.equal(keyArgs(keys[1])[3],1);
  assert.equal(keyArgs({...keys[1],ease:'linear'})[3],0);
});

test('Grouped motion stops at its closest neighbor without changing timing or level differences',()=>{
  const keys=smoothKeys('glow',[.1,1],[.2,1.2],[.3,2.4],[.75,3]);
  const group=new Set([1,2]);
  const next=translateKeys(keys,group,.6,2);
  assert.deepEqual(next.map(k=>k.at),[.1,.6499,.7499,.75]);
  assert.deepEqual(next.map(k=>k.value),[1,2.8,4,3]);
  assert.equal(keys[1].at,.2);
  const progress=smoothKeys('progress',[0,0],[.2,.1],[.65,.6],[.8,.9],[1,1]);
  const shifted=translateKeys(progress,new Set([0,1,2,4]),-.45,1);
  assert.deepEqual(shifted.map(k=>k.at),[0,.0001,.4501,.8,1]);
  assert.deepEqual(shifted.map(k=>k.value),[0,.4,.9,.9,1]);
});

test('Paste clones selected handles and refuses overwrite, overflow and reverse playback',()=>{
  const keys=smoothKeys('scale',[.15,.4],[.3,.9]);
  Object.assign(keys[0],{ease:'bezier',handles:pts});
  const {track,selected}=pasteKeys(keys,keys,'scale',.6);
  assert.deepEqual([...selected],[2,3]);assert.equal(track[3].at,.75);
  assert.notEqual(track[2].handles,pts);
  assert.throws(()=>pasteKeys(keys,keys,'scale',.15));
  assert.throws(()=>pasteKeys(keys,keys,'scale',.9));
  assert.throws(()=>pasteKeys([],smoothKeys('glow',[.1,2]),'color',.5));
  assert.throws(()=>pasteKeys([],smoothKeys('glow',[.1,1],[.2,0]),'progress',.5));
  assert.deepEqual(pasteKeys([],keys,'progress',.3).track.map(k=>k.value),[0,.4,.9,1]);
  assert.equal(snapAt(.201,0,.02,.5),.201);
  assert.equal(snapAt(.429,-20,.02,.5),.45);
  assert.equal(snapAt(.225,30,.02,.5),.22666667);
  assert.equal(snapAt(1,24,.02,.1),1);
});

test('Curve data is validated, survives providers and round trips into both game libraries',()=>{
  const p=spatialFixture(),k={channel:'glow',at:.05,value:.5,ease:'bezier',handles:pts};
  p.layers[1].keys=[k,{...smoothKeys('glow',[.72,1])[0]}];
  const clean=parseProject(serializeProject(validate(p)));
  assert.deepEqual(clean.layers[1].keys,p.layers[1].keys);
  const prompt=JSON.parse(requestText('Edit',p)).currentProject;
  assert.equal(prompt.layers[1].keys[0].ease,'smooth');assert.equal(prompt.layers[1].keys[0].handles,undefined);
  const candidate=structuredClone(p);
  candidate.layers[1].keys=smoothKeys('glow',[0,.3],[1,1]);
  assert.deepEqual(mergeEdit(p,candidate).layers[1].keys,p.layers[1].keys);
  const packed=keyArgs(k)[3];
  assert.equal(packed,2+25+10*128+25*16384+100*2097152);
  for(const source of [library([p]),unityLibrary([p])]) assert.ok(source.includes(String(packed)));
  for(const handles of [null,[1],[25,-1,100,50],[10,20,30,40.1],[0,100,70,101]]) {
    k.handles=handles;assert.throws(()=>validate(p));
  }
  delete k.handles;assert.throws(()=>validate(p));
  k.handles=pts;k.ease='linear';assert.throws(()=>validate(p));
});
