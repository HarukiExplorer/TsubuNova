import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {previewCamera,previewSize,bindPreviewBudget} from '../web/preview-budget.mjs';
import {volumetric} from '../web/volume.mjs';
import {camera,kernel} from '../web/renderer.mjs';
import {makeLayer,presets} from '../web/presets.mjs';
import {parts,composeParts} from '../web/parts.mjs';
import {buildShot} from '../web/action.mjs';
import {spatialFixture} from './fixtures.mjs';

const core=await kernel(readFileSync(new URL('../web/tsubunova.wasm',import.meta.url)));
const eye={yaw:.787,pitch:-.625,zoom:1.3,ortho:false};
const enabled=()=>true;
function check(p,time) {
  core.set(p);
  const cam=camera(eye,p,800,450);
  cam.distance=14;
  const original=core.frame(p.seed,time,cam).slice();
  const compact=core.frame(p.seed,time,cam,enabled);
  const rows=cam.batches;
  if(!rows) {assert.deepEqual(compact,original);return 0;}
  assert.ok(rows.length<=2*p.layers.length);
  let src=0,dst=0;
  let difference=0;
  function vertex(x,y,z,u,v,r,g,b,energy,style) {
    const j=src;
    const d=Math.max(Math.abs(x-original[j]),Math.abs(y-original[j+1]),Math.abs(z-original[j+2]),
      Math.abs(u-original[j+3]),Math.abs(v-original[j+4]),Math.abs(r-original[j+5]),
      Math.abs(g-original[j+6]),Math.abs(b-original[j+7]),Math.abs(energy-original[j+8]),Math.abs(style-original[j+9]));
    difference=Math.max(d,difference);src+=10;
  }
  // The shader produces two triangles with corner order A, B, C, D.
  for(let row=0;row<rows.length;row+=2) {
    const mode=rows[row],end=rows[row+1]*10;
    assert.ok(end>dst&&end<=compact.length);
    while(dst<end) {
      const j=dst;
      if(!mode) {
        // A regular surface can keep blank slots in a mixed frame.
        if(compact[j+8]===0) {dst+=40;continue;}
        while(src<original.length&&original[src+8]===0) src+=40;
        for(let i=0;i<40;i++) difference=Math.max(difference,Math.abs(compact[j+i]-original[src+i]));
        src+=40;dst+=40;
      } else {
        while(src<original.length&&original[src+8]===0) src+=40;
        for(let corner=0;corner<4;corner++) {
          const last=corner>=2,right=corner===1||corner===2,x=right?1:-1,y=last?1:-1;
          if(mode===1) {
            const point=a=>compact[j+a]+compact[j+3]*(x*cam.right[a]+y*cam.up[a]);
            vertex(point(0),point(1),point(2),x,y,compact[j+5],compact[j+6],compact[j+7],compact[j+8],compact[j+9]);
          } else {
            const b=j+(last?10:0)+(right?5:0);
            vertex(compact[b],compact[b+1],compact[b+2],x,compact[j+(last?4:3)],
              compact[j+13],compact[j+14],compact[j+18],compact[j+8],compact[j+9]);
          }
        }
        dst+=mode*10;
      }
    }
  }
  assert.equal(dst,compact.length);
  for(;src<original.length;src+=40) assert.equal(original[src+8],0);
  assert.equal(src,original.length);
  assert.ok(difference<.001,p.name+' max delta '+difference);
  return original.length-compact.length;
}

test('Compact records preserve billboard corners, ribbon joins, depth and layer order',()=>{
  const projects=[...presets,buildShot({element:'storm'}).project,
    ...parts.filter(p=>p.group==='recipes').map(({id})=>composeParts([{id}]))];
  let saved=0;
  for(const p of projects) saved+=check(p,Math.min(.85,p.duration*.42));
  assert.ok(saved>100000);
});

test('Dense sprites transfer one record each, ribbons transfer two and diagnostics keep every vertex',()=>{
  const sprite=makeLayer('Dust','drift','#ff8032','#ccddff',{count:4096,life:3,trail:0});
  const p={...presets[0],layers:[sprite,{...sprite,trail:.4}],lod:{start:5,end:25}};
  core.set(p);
  const cam=camera(eye,p,640,360);
  const raw=core.frame(p.seed,.33,cam);
  assert.equal(raw.length,4096*9*40);
  const packed=core.frame(p.seed,.33,cam,enabled);
  assert.ok(packed.length<=4096*17*10);
  assert.deepEqual([cam.batches[0],cam.batches[2]],[1,2]);
  assert.ok(check(p,1.3)>0);
  cam.draw={};
  assert.equal(core.frame(p.seed,.33,cam,enabled).length,raw.length);
  assert.equal(cam.batches,null);
  assert.equal(check(spatialFixture(),.7),0);
});

// Use the original unsorted stream as an independent stable ordering oracle.
test('reused buffers keep opaque geometry, smoke and translucent runs in order',async()=>{
  const other=await kernel(readFileSync(new URL('../web/tsubunova.wasm',import.meta.url)));
  for(const id of ['storm-engine','fault-line','smoke-column','ash-plume']) {
    const p=composeParts([{id}]);
    core.set(p);other.set(p);
    for(const time of [.02,p.duration*.46,p.duration*.91]) {
      const cam=camera(eye,p,800,450);
      const raw=other.frame(p.seed,time,{right:cam.right,up:cam.up}).slice();
      const ids=Uint8Array.from({length:raw.length/40},(_,i)=>i%24);
      cam.draw={indices:ids};
      const actual=core.frame(p.seed,time,cam);
      const bins=[[],[],[]];
      const gas=volumetric(cam);
      for(let i=0;i<ids.length;i++) {
        const kind=raw[i*40+9];
        if(gas&&kind>=61) continue;
        const rock=kind>=60&&kind<61||kind>=16&&kind<48&&cam.programs[Math.floor(kind)-16]?.rock;
        bins[rock?0:gas&&!(kind>=11&&kind<12)?2:1].push(i);
      }
      assert.equal(cam.rockQuads,bins[0].length);
      assert.equal(cam.underQuads,bins[0].length+bins[1].length);
      const expected=new Float32Array(bins.flat().length*40);
      const map=new Uint8Array(ids.length);
      let n=0;
      for(const bin of bins) for(const i of bin) {
        expected.set(raw.subarray(i*40,i*40+40),n*40);
        map[n++]=ids[i];
      }
      assert.ok(actual.length===expected.length&&actual.every((x,i)=>x===expected[i]),id+' at '+time);
      assert.deepEqual(cam.draw.indices,map);
      const twin=other.frame(p.seed,time,camera(eye,p,800,450));
      assert.notEqual(twin.buffer,actual.buffer);
      const again=core.frame(p.seed,time,camera(eye,p,800,450));
      assert.equal(again.buffer,actual.buffer);
      assert.ok(twin.length===again.length&&twin.every((x,i)=>x===again[i]));
    }
  }
});

test('Interactive clipping drops only offscreen submissions and leaves diagnostics and a visible trail intact',()=>{
  const mk=(x,count,trail)=>makeLayer('Dust','drift','#ff8032','#ccddff',{
    count,life:3,trail,radius:5,height:2,offset:0,spread:0,size:2,gravity:0,
    travel:{x,y:0,z:0,toX:x,toY:0,toZ:0,lift:0}
  });
  const p={...presets[0],span:220,focus:0,layers:[mk(0,160,.2),mk(950,3000,0),mk(-900,4000,.2)]};
  for(const ortho of [false,true]) {
    core.set(p);
    const cam=camera({yaw:0,pitch:0,zoom:1,ortho},p,800,450);
    const all=core.frame(p.seed,.75,cam,enabled).slice();
    const cropped=core.frame(p.seed,.75,cam,enabled,true).slice();
    assert.ok(cropped.length>0&&cropped.length<all.length/10);
    assert.equal(cam.batches.length,2);
    assert.equal(cam.batches[0],2);
    core.set({...p,layers:p.layers.slice(0,1)});
    assert.deepEqual(cropped,core.frame(p.seed,.75,cam,enabled).slice());
    core.set(p);
    cam.draw={};
    assert.equal(core.frame(p.seed,.75,cam,enabled,true).length,(160*8+3000+4000*8)*40);
    assert.equal(cam.batches,null);
  }
});

test('Fast preview restores full quality on pause without changing authored settings',()=>{
  const look=Object.freeze({quality:'high',turbulence:1.3});
  const toggle={setAttribute(k,v) {this[k]=v;}};
  let invalidated=0;
  const fast=bindPreviewBudget(toggle,()=>invalidated++);
  assert.equal(fast(true),false);
  toggle.onclick();assert.equal(invalidated,1);
  assert.equal(fast(false),false);assert.equal(fast(true),true);
  assert.equal(previewCamera({look},1,true).look.quality,'low');
  assert.equal(previewCamera({look},1,false).look,look);
  assert.equal(previewCamera({look},2,false).clip,true);
  assert.equal(previewCamera({look:{quality:'legacy'}},1,true).look.quality,'legacy');
  assert.deepEqual(previewSize(3840,2160,2,false,true),{w:1280,h:720});
  assert.deepEqual(previewSize(3840,2160,2,false,false),{w:1920,h:1080});
  assert.ok(previewSize(3840,2160,2,true,true).w<1000);
  assert.deepEqual(previewSize(0,0,2,true,true),{w:1,h:1});
});
