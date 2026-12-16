import {makeLayer} from '../web/presets.mjs';
import {lookDefaults,validate} from '../web/project.mjs';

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
