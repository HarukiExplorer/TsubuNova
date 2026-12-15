import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {render} from '../scripts/render.mjs';
import {captureView,readViews,viewShortcut,cameraMove,viewAt,sampleViews,parseViewFile,serializeViews,maxViewBytes} from '../web/views.mjs';

const rad=Math.PI/180;
const key=(degrees,time,extra={})=>({time,yaw:degrees*rad,pitch:0,zoom:1,ortho:false,...extra});
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' != '+b);

test('Capture is independent of the project, input object and number of orbit revolutions',()=>{
  const camera=key(1100,8,{pitch:Math.PI/2,zoom:12,ortho:true,project:'unused',name:'private'});
  const a=captureView(camera,2.5);
  camera.zoom=1;
  assert.deepEqual(Object.keys(a).sort(),['ortho','pitch','time','yaw','zoom']);
  assert.equal(a.time,2.5);
  assert.equal(a.zoom,12);
  near(a.yaw,20*rad);
  const raw=JSON.stringify([a,null,key(-90,30,{zoom:.1})]);
  assert.deepEqual(readViews(raw),JSON.parse(raw));
});

test('Malformed local storage cannot propagate invalid times or camera values',()=>{
  const empty=[null,null,null];
  for(const data of [undefined,null,'[]','[{}]','[null,null,null,null]','42','{','null',' '.repeat(2049)])
    assert.deepEqual(readViews(data),empty);
  const first=key(50,2);
  const invalid=[{time:-1},{time:31},{zoom:12.01},{zoom:0},{ortho:'true'},{pitch:1.6},{yaw:null},{zoom:'2'}];
  for(const extra of invalid) {
    const rows=readViews(JSON.stringify([{...first,...extra},first,{...first,extra:'discard'}]));
    assert.deepEqual(rows,[null,first,first]);
  }
  assert.equal(captureView({...first,yaw:Infinity},2),null);
  assert.equal(captureView(first,NaN),null);
});

test('A view file round-trips the three slots independently of a project',()=>{
  const rows=[key(135,2,{ortho:true,zoom:1.25}),null,key(-80,3)];
  const text=serializeViews([{...rows[0],name:'ignored',layers:['red']},null,rows[2]]);
  assert.doesNotMatch(text,/ignored|layers|red/);
  assert.deepEqual(parseViewFile(text),rows);
  const data=JSON.parse(text);
  for(const patch of [{version:2},{format:'other'},{slots:[null,null,null]},{slots:[]},
    {slots:[rows[0],null,{...rows[2],time:42}]},{slots:[rows[0],{},rows[2]]}])
    assert.throws(()=>parseViewFile(JSON.stringify({...data,...patch})),/views.json/);
  for(const bad of ['null','[{}]','{',' '.repeat(maxViewBytes)+text]) assert.throws(()=>parseViewFile(bad),/views.json/);
});

test('The included move fits Moon Garden and uses the display clock at every key',()=>{
  const slots=parseViewFile(readFileSync(new URL('../examples/MoonGarden.views.json',import.meta.url),'utf8'));
  const project=JSON.parse(readFileSync(new URL('../examples/MoonGarden.tsubunova.json',import.meta.url),'utf8'));
  const {keys}=cameraMove(slots,project.duration);
  assert.equal(keys.length,3);
  for(const shot of slots) assert.deepEqual(viewAt(keys,shot.time),shot);
  assert.equal(keys.at(-1).time-keys[0].time,5.5);
});

test('The built-in demonstration fits every duration without retiming imported files',()=>{
  const text=readFileSync(new URL('../examples/MoonGarden.views.json',import.meta.url),'utf8');
  for(const length of [.5,2,6,30]) {
    const rows=sampleViews(text,length);
    const {keys}=cameraMove(rows,length);
    assert.equal(keys.length,3);
    near(keys[0].time,.15*length/6);
    near(keys.at(-1).time,5.65*length/6);
  }
  assert.equal(parseViewFile(text).at(-1).time,5.65);
});

test('CLI rejects ambiguous or malformed camera settings before starting the renderer',async()=>{
  const args=['examples/MoonGarden.tsubunova.json','unused.mp4','--views'];
  for(const option of ['--yaw','--pitch','--zoom','--freeze','--duration','--start','--orbit'])
    await assert.rejects(render([...args,'examples/MoonGarden.views.json',option,'1']),/either --views/);
  await assert.rejects(render([...args,'examples/MoonGarden.tsubunova.json']),/views.json/);
  await assert.rejects(render([...args,'examples']),/views.json/);
});

test('Same-time comparison views remain valid even when the camera move is unavailable',()=>{
  const a=key(0,1),b=key(90,1),c=key(-90,2);
  assert.equal(cameraMove([a,null,null],6).reason,'views.needTwo');
  assert.equal(cameraMove([a,b,null],6).reason,'views.spacing');
  assert.equal(cameraMove([a,{...c,time:1.02},null],6).reason,'views.spacing');
  assert.equal(cameraMove([a,null,c],1.5).reason,'views.tooLong');
  assert.equal(cameraMove([a,{...c,ortho:true},null],6).reason,'views.projection');
  assert.ok(cameraMove([a,{...c,time:1.05},null],6).keys);
  assert.deepEqual(a,key(0,1));
});

test('Camera moves travel chronologically by the short arc with smooth zoom and exact stops',()=>{
  const a=key(170,1,{zoom:.5,pitch:-.5}),b=key(-170,2,{zoom:2,pitch:.5}),c=key(-20,5);
  const rows=[c,a,b],{keys}=cameraMove(rows,6);
  assert.deepEqual(rows,[c,a,b]);
  assert.deepEqual(keys,[a,b,c]);
  assert.deepEqual(viewAt(keys,0),a);
  assert.deepEqual(viewAt(keys,2),b);
  assert.deepEqual(viewAt(keys,6),c);
  const mid=viewAt(keys,1.5);
  near(Math.abs(mid.yaw),Math.PI);near(mid.pitch,0);near(mid.zoom,1);
  near(viewAt(keys,1.25).yaw,173.125*rad);
  near(viewAt(keys,3.5).yaw,-95*rad);
  for(let t=1;t<=5;t+=.01) {
    const camera=viewAt(keys,t);
    assert.deepEqual(captureView(camera,t),camera);
  }
});

test('Orthographic camera moves stay within editor and flipbook limits at extreme zoom and pitch',()=>{
  const a=key(180,0,{zoom:12,pitch:-Math.PI/2,ortho:true});
  const b=key(-180,30,{zoom:.1,pitch:Math.PI/2,ortho:true});
  const {keys}=cameraMove([null,b,a],30);
  for(let t=0;t<=30;t+=.125) {
    const view=viewAt(keys,t);
    near(Math.abs(view.yaw),Math.PI);
    assert.equal(view.ortho,true);
    assert.deepEqual(captureView(view,t),view);
  }
});

test('View shortcuts honor IME and native browser shortcuts on different keyboard layouts',()=>{
  for(const i of [1,2,3]) {
    const base={key:String(i),code:'Digit'+i,shiftKey:false};
    assert.deepEqual(viewShortcut(base),{index:i-1,save:false});
    assert.deepEqual(viewShortcut({...base,key:'!',shiftKey:true}),{index:i-1,save:true});
    for(const flag of ['metaKey','ctrlKey','altKey','isComposing'])
      assert.equal(viewShortcut({...base,[flag]:true}),null);
  }
  assert.equal(viewShortcut({key:'4',code:'Digit4'}),null);
});
