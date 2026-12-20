import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {shaderPlan,compileShader,interpreter,shaderSource} from '../web/shader.mjs';
import {readGraph,graphSource} from '../web/graph.mjs';
import {kernel,camera} from '../web/renderer.mjs';
import {projectFeatures} from '../web/capabilities.mjs';
import {materialStudy} from '../web/materials.mjs';
import {fields,validate} from '../web/project.mjs';
import {runtime} from '../web/runtime-schema.mjs';

const sim=await kernel(readFileSync(new URL('../web/tsubunova.wasm',import.meta.url)));
const shot=(surface='shell',shape='spark')=>{
  const project=materialStudy('corona');
  Object.assign(project.layers[0],{shader:'return vec4(facing, green, z, 1);',surface,shape,depth:.72});
  return validate(project);
};
const view=(project,yaw,pitch)=>camera({yaw,pitch,zoom:1,ortho:true},project,160,160);
const near=(x,y)=>assert.ok(Math.abs(x-y)<.00008, x+' differs from '+y);
const incidence=(frame,i)=>Math.abs(2*frame[i+6]-1);

test('The Fresnel input uses the normal of an ellipsoid under a changing camera',()=>{
  const project=shot(),layer=project.layers[0];
  assert.equal(fields(layer)[1],runtime.FacingFlag);
  assert.ok(projectFeatures(project).some(f=>f.key==='facing'));
  sim.set(project);
  let previous;
  for(const [yaw,pitch] of [[.03,0],[1.4,-.5],[.8,1.52],[-2.6,.64]]) {
    const cam=view(project,yaw,pitch),frame=sim.frame(project.seed,.78,cam).slice();
    for(let i=0;i<frame.length;i+=130) {
      const x=frame[i],y=frame[i+1]/layer.depth**2,z=frame[i+2];
      const cos=(x*cam.eye[0]+y*cam.eye[1]+z*cam.eye[2])/Math.hypot(x,y,z);
      near(incidence(frame,i),Math.abs(cos));
      if(previous) for(let c=0;c<10;c++) if(c!==6) near(frame[i+c],previous[i+c]);
    }
    if(previous) assert.notDeepEqual(previous,frame);
    previous=frame;
  }
});

test('Fixed planes, camera-facing cards and folded petals have stable angle inputs',()=>{
  for(const [profile,shape] of [['plane','spark'],['plane','mist'],['petals','star']]) {
    const p=shot(profile,shape);sim.set(p);
    const frame=sim.frame(p.seed,1,view(p,Math.PI/2,0));
    if(profile==='plane') near(incidence(frame,0),shape==='mist'?1:0);
    else {
      let min=1,max=0;
      for(let i=0;i<frame.length;i+=10) {
        const value=incidence(frame,i);
        assert.ok(value>=0&&value<=1.0001);
        min=Math.min(min,value);max=Math.max(max,value);
      }
      assert.ok(max-min>.8);
    }
  }
});

test('Chart tints, signed incidence and older shadowed variable names remain independent',()=>{
  const {programs}=shaderPlan([shot()]),shade=interpreter(programs[0],sim.native);
  for(const g of [.1,.5,.8]) {
    const rgba=shade(0,0,0,1,.625,g,.35);
    near(rgba[0],Math.abs(g*2-1));near(rgba[2],.5);
    near(rgba[1],programs[0].start[1]*.65+programs[0].end[1]*.35);
  }
  for(const gl of [true,false]) assert.match(shaderSource(programs,gl),/abs\(2.0\*green-1.0\)/);
  const src='float facing=0.5; float z=facing; return vec4(z,facing,11,1);';
  for(const source of [src,graphSource(readGraph(src))]) {
    const program=compileShader(source);
    assert.equal(program.facing,false);
    assert.deepEqual([...interpreter(program,sim.native)(0,0,0,1,0,0,0)],[.5,.5,11,1]);
  }
  for(const mode of ['rock','volume']) assert.throws(()=>compileShader('return vec4(facing,1,0,1);',mode));
});
