import test from 'node:test';
import assert from 'node:assert/strict';
import {camera,referenceFrame} from '../web/renderer.mjs';
import {entries} from '../lib/export.mjs';
import {getSimulation} from '../mcp/preview.mjs';
import {validate} from '../web/project.mjs';
import {skillSample,skillIds} from '../web/skill-samples.mjs';
import {contacts} from '../web/skill.mjs';
import {timeline,pathPoint} from '../web/timing.mjs';
import {gameCues} from '../web/timeline-range.mjs';
import {castLayout,castImpact} from '../web/cast.mjs';
import {dot,layerSpace,minus} from '../web/pose.mjs';
import {samplePreview,buildResponse} from '../web/response-builder.mjs';
import {checkResponse,reflected,incoming,legs,unit,surfaces,propagation,residues} from '../web/response-geometry.mjs';
import {responseLayers} from '../web/response-layers.mjs';
import {stillImpact,directContact} from '../web/impact-camera.mjs';
import {replayAt} from '../web/replay.mjs';
import {shotInput,readShot,prepareShot,shotMoment} from '../web/shot-record.mjs';

const close=(a,b)=>assert.ok(Math.hypot(...minus(a,b))<1e-6,a+' vs '+b);
const name='thunder-lance';
const original=skillSample(name);

test('contact geometry follows a signed local normal and the curved incoming tangent',()=>{
  const normal=unit([-3,.4,1]);
  const p=structuredClone(original),core=p.layers[castLayout(p).core];
  core.travel.inY=-75;
  const d=incoming(p),bounce=reflected(d,normal);
  assert.ok(d[1]>0);
  assert.ok(Math.abs(dot(d,normal)+dot(bounce,normal))<1e-8);
  close(reflected(bounce,normal),d);
  for(const path of propagation) {
    const options={normal,path,distance:172,heading:-61};
    const layers=responseLayers(p,options,1);
    for(const l of layers.slice(0,2)) close(layerSpace(l).vector([0,0,1]),normal);
    const edges=legs(p,options);
    assert.equal(edges.length,path==='none'?0:path==='reflect'?1:3);
    for(const [i,[a,b]] of edges.entries()) {
      const l=layers[2+i],space=layerSpace(l);
      if(path==='chain') {
        close(a,i?edges[i-1][1]:[0,0,0]);
        close(space.world([0,0,0]),a);
        close(space.world([0,0,l.height]),b);
        assert.ok(l.delay>layers[1+i].delay);
      } else {
        close(pathPoint(l.travel,0),[0,0,0]);
        close(pathPoint(l.travel,1),b);
        if(path==='reflect') close(unit(b),bounce);
      }
    }
    if(path==='split') assert.equal(new Set(edges.map(e=>String(e[1]))).size,3);
  }
});

test('all factory cues can carry each material, stay in time and keep flight and other cues intact',()=>{
  for(const id of skillIds) for(const branch of contacts) for(const material of surfaces) {
    const p=skillSample(id);
    const cue=gameCues(p).find(c=>c.id===branch);
    const outside=l=>l.delay<cue.start-1e-6||l.delay>=cue.end-1e-6;
    const {project:result,trimmed}=samplePreview(id,branch,{material,path:'reflect',residue:'melt'});
    assert.equal(trimmed,0);
    assert.ok(castImpact(result));
    const anchors=p=>p.layers.filter((_,i)=>castLayout(p).anchors&(1<<i));
    assert.deepEqual(anchors(result),anchors(p));
    assert.equal(castLayout(result).core,castLayout(p).core);
    assert.equal(castLayout(result).trails,castLayout(p).trails);
    const absolute=timeline(result.layers);
    assert.deepEqual(absolute.filter(outside),timeline(p.layers).filter(outside));
    for(const layer of absolute.slice(-4)) {
      assert.equal(layer.trigger,castLayout(p).core);
      assert.ok(layer.delay>=cue.start-1e-6&&layer.delay+layer.life<=cue.end+1e-6);
    }
    assert.equal(absolute.at(-4).sfx.voice,{metal:'steel',soil:'stone',water:'water'}[material]);
  }
  for(const material of surfaces) for(const path of propagation) for(const residue of residues) {
    const {project:p}=samplePreview(name,'hit',{path,material,residue});
    assert.ok(validate(JSON.parse(JSON.stringify(p))));
  }
});

test('even the largest variants fit after reporting only silent, decorative omissions',()=>{
  for(const id of skillIds) for(const branch of contacts) {
    const p=skillSample(id);
    const {project,trimmed}=samplePreview(id,branch,{material:'soil',path:'chain',residue:'smoke'});
    assert.equal(trimmed,branch==='hit'?0:p.layers.length-22);
    assert.ok(project.layers.length<=24);
    const sounds=p=>timeline(p.layers).filter(l=>l.sfx.voice!=='silent'&&l.group!==p.markers.find(m=>m.cue.id===branch).name);
    assert.deepEqual(sounds({...project,layers:project.layers.slice(0,-6)}),sounds(p));
  }
});

test('user layers including locked layers survive, failed previews are atomic and remapping is explicit',()=>{
  const p=structuredClone(original);
  p.layers[6].locked=true;
  p.skill.routes.guard='ground';
  const before=structuredClone(p);
  const q=buildResponse(p,'guard',{material:'water'});
  assert.deepEqual(q.layers.slice(0,p.layers.length),before.layers);
  const ground=gameCues(p).find(c=>c.id==='ground');
  assert.ok(Math.abs(timeline(q.layers).at(-2).delay-ground.start)<1e-6);
  assert.throws(()=>buildResponse(q,'hit',{}),/layers/);
  assert.throws(()=>buildResponse(p,'hit',{path:'chain'}),/layers/);
  assert.throws(()=>buildResponse(p,'cancel',{}));
  assert.deepEqual(p,before);
  p.skill.routes.hit='release';
  assert.throws(()=>samplePreview(name,'hit',{},p.skill));
  for(const invalid of [null,[],{material:'<html>'},{path:'laser'},{residue:'smog'},
    {normal:[0,0,0]},{normal:[1,2]},{normal:[NaN,3,1]},{heading:181},{distance:Infinity},{extra:1}])
    assert.throws(()=>checkResponse(invalid));
});

test('hit stop moves only pictures, returns to the authored clock, and round trips in optional replay data',()=>{
  const input=shotInput({branch:'hit',hold:1});
  const plain=prepareShot(original,input);
  const camera={shake:.85,flash:.6,freeze:.1};
  const record=readShot(original,JSON.stringify({...input,camera}));
  assert.deepEqual(record.camera,camera);
  const shot=prepareShot(original,record);
  const contact=shot.plan.parts.at(-1).at;
  const moment=t=>shotMoment(shot,contact+t);
  const a=moment(.05),b=moment(.114);
  assert.ok(Math.abs(a.sample.time-b.sample.time)<1e-6);
  assert.ok(a.sample.sourceTime<b.sample.sourceTime);
  assert.ok(a.sample.intensity>shotMoment(plain,contact+.05).sample.intensity);
  assert.notEqual(a.view.yaw,shotMoment(plain,contact+.05).view.yaw);
  assert.deepEqual(shotMoment(plain,contact-.1),moment(-.1));
  const atEnd=shotMoment(shot,shot.duration).sample;
  assert.ok(Math.abs(atEnd.sourceTime-atEnd.time)<1e-6);
  assert.equal(shot.duration,plain.duration);
  const idle=replayAt(shot.plan,contact+.1);
  assert.equal(directContact(idle,{},stillImpact()).sample,idle);
  for(const bad of [null,[],{...camera,freeze:.121},{...camera,flash:-.5},{...camera,shake:'1'},{...camera,url:'x'}])
    assert.throws(()=>prepareShot(original,{...record,camera:bad}));
});

test('portable impacts have volume from six sides and ship in all three engine packages',async()=>{
  const core=await getSimulation(original),q=Math.PI/2;
  const views=[[0,0],[q,0],[-q,0],[q*2,0],[0,q],[0,-q]];
  const batch=[];
  for(const [id,material,path,residue] of [
    [name,'metal','chain','smoke'],['fault-hammer','soil','split','fire'],['tide-bell','water','reflect','melt']
  ]) {
    const normal=material==='metal'?[-.7,0,.7]:[0,0,1];
    const {project:p}=samplePreview(id,'hit',{material,path,residue,normal});
    batch.push(p);
    core.set(p);
    const cue=gameCues(p).find(c=>c.id==='hit');
    const w=182,h=104;
    for(const t of [.31,.55]) {
      const at=cue.start+t*(cue.end-cue.start);
      const light=views.map(([yaw,pitch])=>{
        const cam=camera({yaw,pitch,zoom:1.1,ortho:false},p,w,h);
        const data=core.frame(p.seed,at,cam);
        const pixels=referenceFrame(data,cam,h,w,core);
        let sum=0;
        for(const v of pixels) if(v>40) sum+=v-40;
        return sum;
      });
      assert.ok(Math.min(...light)>400&&Math.min(...light)>.2*Math.max(...light),id+' '+t+' '+light);
    }
  }
  for(const engine of ['unreal','unity','godot']) assert.ok(entries(batch,engine).size>10);
});
