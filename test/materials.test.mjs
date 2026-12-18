import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {materialNames,materialStudy,materialSettings,withMaterial,identifyMaterial} from '../web/materials.mjs';
import {camera,kernel,referenceFrame} from '../web/renderer.mjs';
import {compileShader,shaderPlan} from '../web/shader.mjs';
import {graphSource,readGraph} from '../web/graph.mjs';
import {parseProject,serializeProject} from '../web/project.mjs';

const modes=['shader','rock'];
test('the two material rows give editable sources, exact settings and unique export slots',()=>{
  const studies=[];
  for(const mode of modes) for(const id of materialNames) {
    const values={detail:2.35,cycles:3,power:.85};
    const project=materialStudy(id,mode,values),layer=project.layers[0];
    assert.deepEqual(parseProject(serializeProject(project)),project);
    assert.deepEqual(identifyMaterial(layer),{id,values,keepColors:false});
    const result=withMaterial(layer,'metal',{keepColors:true});
    assert.equal(result.color,layer.color);
    assert.equal(result.endColor,layer.endColor);
    assert.equal(identifyMaterial({...layer,shader:layer.shader+' // changed'}),undefined);
    const graph=readGraph(layer.shader,mode);
    assert.ok(compileShader(graphSource(graph),mode).ops.length<=256);
    studies.push(project);
  }
  const atlas=readFileSync(new URL('../web/materials.png',import.meta.url));
  assert.equal(atlas.readUInt32BE(16),materialNames.length*176);
  assert.equal(atlas.readUInt32BE(20),modes.length*176);
  assert.equal(shaderPlan(studies).programs.length,studies.length);
});

test('reject unsupported layers, ids and unbounded or non-finite controls',()=>{
  for(const input of [{cycles:1.2},{cycles:5},{power:0},{power:Infinity},{power:NaN},{detail:'1'},{detail:4}])
    assert.throws(()=>materialSettings('glass','rock',input));
  const l=materialStudy('metal').layers[0];
  for(const invalid of [{motion:'volume'},{locked:true},{texture:'image'},{motion:'burst'}])
    assert.throws(()=>withMaterial({...l,...invalid},'lava'));
  assert.throws(()=>withMaterial(l,'toString'));
  assert.throws(()=>withMaterial(l,'__proto__'));
});

test('all materials keep a visible three-dimensional silhouette at six angles',async()=>{
  const core=await kernel(readFileSync(new URL('../web/tsubunova.wasm',import.meta.url)));
  const size=84,half=Math.PI/2;
  const views=[[0,0],[half,0],[Math.PI,0],[-half,0],[0,half],[0,-half]];
  for(const mode of modes) for(const id of materialNames) {
    const p=materialStudy(id,mode);
    core.set(p);
    const pictures=new Set();
    for(const [yaw,pitch] of views) {
      const cam=camera({yaw,pitch,zoom:1,ortho:true},p,size,size);
      const rgb=referenceFrame(core.frame(p.seed,.81,cam),cam,size,size,core);
      let lit=0;
      for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
        const j=(1+size*3)*y+1+x*3;
        if(Math.max(rgb[j],rgb[j+1],rgb[j+2])>40) lit++;
      }
      assert.ok(lit>size*size*.06,[mode,id,yaw,pitch,lit].join(' '));
      pictures.add(Buffer.from(rgb).toString('base64'));
    }
    assert.equal(pictures.size,6);
  }
});
