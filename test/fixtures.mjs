import {textureLength,storePixels} from '../web/texture.mjs';
import {packMesh} from '../web/geometry.mjs';
import {finishes} from '../web/model-panel.mjs';
import {makeLayer} from '../web/presets.mjs';
import {lookDefaults,validate} from '../web/project.mjs';

import {composeParts} from '../web/parts.mjs';
import {studyIds,factoryProject} from '../web/impact-studies.mjs';
import {skillIds,skillSample} from '../web/skill-samples.mjs';
import {beamRoute} from '../web/timing.mjs';

// Live Link needs an ordinary first clip. The probe also checks ordinary
// playback after the ten skills. Keep all shader slots available to them.
export function godotSkillFixtures(impacts=false) {
  const control=id=>composeParts([{id}],{name:id});
  const playable=impacts?studyIds.map(factoryProject):skillIds.map(skillSample);
  return [control('solar-trails'),...playable,control('frost-rays'),control('petal-rain')];
}

// Use one nontrivial authored transform in the real engine probes.
export function placedBeamFixture() {
  const p=composeParts([{id:'helix-beam'}],{name:'Helix Beam'});
  const l=p.layers[0];
  l.pose={x:8,y:-2,z:7,rx:18,ry:-6,rz:20,scale:.92};
  l.travel={...beamRoute(l),outY:60,inY:-60};
  return validate(p);
}

// Include both ends of a beam, a curved route and a hidden layer when
// comparing native C++, WebAssembly and the managed engine players.
export function beamFixture() {
  const beam=(shape,options)=>makeLayer(shape,'beam','#75ffff','#3c18ff',
    {shape,offset:62,life:2,radius:228,height:32,trail:.25,...options});
  return validate({version:1,name:'Beam paths',duration:3,loop:true,span:340,focus:75,seed:351,
    layers:[
      beam('spark',{}),
      beam('star',{travel:{x:-89,y:12,z:35,toX:107,toY:-39,toZ:43,lift:38},turns:-2.5}),
      beam('mist',{radius:0,height:-218,delay:.5,trail:0}),
      beam('shard',{keys:[{channel:'scale',at:0,value:.3,ease:'linear'},
        {channel:'scale',at:1,value:1.7,ease:'linear'}]}),
      beam('star',{enabled:false})
    ]});
}

export function meshFixture() {
  return {name:'example.obj',mimeType:'text/plain',
    buffer:Buffer.from('v 0 0 1\nv 0 -1 0\nv 1 0 0\nv -1 1 0\nf 1 2 3\nf 1 3 4\nf 1 4 2\nf 2 4 3')};
}

// Independent of the editor's catalog. A stationary mesh tests the gas obstacle,
// a marker tests linked start times, and a separate pulse tests the field cache.
export function spatialFixture() {
  const layer=(name,motion,settings)=>makeLayer(name,motion,'#ffe458','#a45842',
    {radius:0,height:0,offset:45,life:2.6,delay:0,...settings});
  const keys=(channel,ease,values)=>values.map(([at,value])=>({channel,at,value,ease}));
  return validate({version:1,name:'Simulation test',duration:5,span:250,focus:55,seed:131,
    loop:false,look:{...lookDefaults},layers:[
      layer('Gas','volume',{count:240,shape:'mist',size:26,trigger:1,event:'follow',linger:.7}),
      layer('Mesh','rock',{count:1,size:22,turns:.65,keys:[
        ...keys('progress','linear',[[0,0],[.38,.27],[1,1]]),
        ...keys('glow','smooth',[[0,.5],[.78,1.1],[1,1.75]])
      ]}),
      layer('Marker','burst',{trigger:1,event:'end',count:8,radius:25}),
      layer('Pulse','volume',{trigger:1,event:'end',delay:.012,shape:'star',offset:35,count:250,life:2.35,size:27}),
      layer('Fragments','debris',{count:7,gravity:-580,height:150,offset:15,radius:85,turns:1.5,life:3,delay:2.6})
    ]});
}

export function forceFixture() {
  const layer=(motion,options)=>makeLayer(motion,motion,'#ffa468','#ff570e',
    {life:2.8,delay:.16,count:24,radius:100,height:140,offset:80,turns:.43,spread:.5,...options});
  return validate({version:1,name:'Force study',duration:5,span:440,focus:95,seed:739,loop:false,layers:[
    layer('burst',{trail:.4,gravity:-210,physics:{ground:true,drag:.48,windX:21,gust:52,bounce:.62,friction:.21,z:65,spin:52}}),
    layer('rain',{physics:{sphere:58,ground:true,z:85,windY:10,pull:16}}),
    layer('drift',{shape:'petal',trail:0,physics:{spin:-110,pull:-48,gust:66,drag:.72,windZ:6},
      keys:[{channel:'scale',at:.5,value:.8,ease:'linear'}]})
  ]});
}

export function colliderFixture() {
  const p=forceFixture();
  p.name='Surface response';
  const mesh=packMesh([[-1,-1,0],[1,-1,0],[1,1,0],[-1,1,0],[0,0,.55],[0,0,-.1]],
    [0,1,4,1,2,4,2,3,4,3,0,4,1,0,5,2,1,5,3,2,5,0,3,5]);
  p.layers[0].physics.collider={kind:'wall',size:135,x:17,yaw:16,pitch:-24,z:85};
  p.layers[1].physics.collider={kind:'mesh',mesh,z:34,size:170,roll:12};
  return validate(p);
}
export function modelFixtures() {
  const mesh=packMesh([[0,0,1],[.8,.6,0],[-.8,.6,0],[0,-1,.1]],[0,1,2,0,2,3,0,3,1,1,3,2]);
  return Object.entries(finishes).map(([name,style])=>validate({
    version:1,name,duration:3,span:180,focus:70,seed:172,loop:true,
    layers:[makeLayer(name,'rock',style.color,style.endColor,
      {count:1,size:65,turns:.5,offset:70,radius:0,height:0,mesh,...style})]
  }));
}
export function textureFixture(surface='shell') {
  const pixels=new Uint8ClampedArray(textureLength);
  for(let i=0;i<pixels.length;i+=4)
    pixels.set([i%256,Math.floor(i/65)%256,190,i%239],i);
  return validate({version:1,name:'Sketch',duration:3,span:180,focus:70,seed:172,loop:true,
    layers:[makeLayer('Sketch','shader','#fff0cd','#82edff',{
      count:1,offset:70,life:2.5,radius:69,turns:.18,surface,texture:storePixels(pixels),
      shader:'return vec4(red,green,blue,0);'
    })]});
}
