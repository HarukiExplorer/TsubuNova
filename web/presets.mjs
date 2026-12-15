import {depthOf,hasSurface,validate} from './project.mjs';

export const makeLayer = (name, motion, color, endColor, settings) => ({
  name,enabled:true,motion,shape:'spark',color,endColor,
  count:100,size:3,glow:1,life:3,radius:80,height:150,turns:0,spread:.5,trail:0,gravity:0,offset:0,
  ...(hasSurface({motion})?{count:1,surface:'shell',depth:depthOf({motion})}:{}),...settings
});
const project = (name,focus,span,layers,duration=6,seed=6401) =>
  validate({version:1,name,duration,focus,span,seed,loop:true,layers});
const l = makeLayer;
export const presets = [
  project('Solar Vortex',98,317,[
    l('Helix','vortex','#ff5715','#ffac44',{count:174,size:1.9,glow:1.25,radius:83,height:216,turns:1.05,spread:.108,trail:.31}),
    l('Sparks','vortex','#ffcb68','#ff4616',{count:1130,size:1.55,glow:1.43,radius:124,height:226,turns:1.12,spread:.72}),
    l('Core glow','vortex','#ff781d','#ff3a0f',{count:132,size:27,glow:.049,radius:72,height:194,turns:1.05,spread:.26,shape:'mist'}),
    l('Light ring','orbit','#ffae4b','#ff450c',{count:112,size:1.8,glow:1.15,radius:87,height:2,turns:1,spread:.72,trail:.19}),
    l('Twinkles','drift','#ff8435','#ffe7a6',{count:84,size:5.7,glow:2.1,radius:108,height:204,turns:.15,spread:.8,shape:'star'})
  ]),
  project('Frost Nova',20,330,[
    l('Frost rays','burst','#67d9ff','#2778ff',{count:226,size:2,glow:1.34,life:2,radius:143,height:98,spread:.52,trail:.28,offset:24}),
    l('Ice crystals','burst','#a1f4ff','#43aaff',{count:410,size:3.6,glow:1.34,life:2,radius:170,height:132,spread:.72,shape:'shard',offset:24}),
    l('Cold mist','burst','#287fff','#2545ff',{count:70,life:2,size:38,glow:.08,radius:110,height:80,spread:.93,shape:'mist',offset:24})
  ],2),
  project('Sakura Drift',72,262,[
    l('Petals','rain','#ffdeeb','#ff487c',{count:272,size:5,glow:1.2,radius:107,height:202,turns:.27,life:6,shape:'shard'}),
    l('Spring haze','drift','#ff2552','#c94185',{count:55,size:43,glow:.085,radius:98,height:177,turns:-.13,life:6,shape:'mist'}),
    l('Pollen','drift','#ff6c95','#ffdcb9',{count:380,size:1.6,glow:1.55,radius:124,height:178,turns:.25,life:6})
  ]),
  project('Void Gate',36,282,[
    l('Outer ring','orbit','#ab59ff','#5622fa',{count:180,size:2.4,glow:.87,radius:109,height:4,turns:1,trail:.16,spread:.15}),
    l('Inner ring','orbit','#4e52ff','#eea5ff',{count:92,size:1.7,glow:1.6,radius:78,height:7,turns:-1,trail:.27,spread:.35,offset:12}),
    l('Nebula','orbit','#6035e9','#ac37ff',{count:156,size:35,glow:.1,radius:88,height:10,shape:'mist',turns:-1}),
    l('Stardust','drift','#f3cfff','#7c43ff',{count:1100,size:2,glow:1.74,radius:103,height:151,turns:.65,spread:.9})
  ]),
  project('Ember Fall',110,366,[
    l('Ember trails','rain','#fffab3','#eb3c12',{count:137,size:2.3,glow:1.8,life:2,radius:107,height:238,trail:.25,turns:.095}),
    l('Embers','drift','#fc260c','#ffc467',{count:680,size:2.1,glow:1.65,radius:111,height:171,turns:.21,spread:.95}),
    l('Heat haze','orbit','#ff3112','#ff5a15',{count:94,size:36,glow:.12,radius:90,height:6,shape:'mist',turns:.5})
  ]),
  project('Spirit Bloom',61,266,[
    l('Fountain','fountain','#cbffdc','#08b8ad',{count:260,size:2,glow:1.24,radius:115,height:467,turns:.27,life:2,spread:.3,trail:.21,gravity:-240}),
    l('Fireflies','fountain','#02ffb3','#66ffe6',{count:880,size:2.2,glow:1.7,radius:121,height:450,turns:.2,life:2,spread:.48,gravity:-237}),
    l('Spirit light','fountain','#1dffa8','#22b8cd',{count:100,size:22,glow:.055,radius:124,height:443,turns:.27,life:2,spread:.45,shape:'mist',gravity:-240})
  ])
];
