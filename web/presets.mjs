import {patterns} from './patterns.mjs';
import {smoothKeys as curve} from './timing.mjs';
import {bladeDefaults,beamDefaults,depthOf,hasSurface,lookDefaults,validate} from './project.mjs';

export const makeLayer = (name, motion, color, endColor, settings) => ({
  name,enabled:true,motion,shape:'spark',color,endColor,
  count:100,size:3,glow:1,life:3,radius:80,height:150,turns:0,spread:.5,trail:0,gravity:0,offset:0,
  ...(motion==='blade'?bladeDefaults:motion==='beam'?beamDefaults:{}),
  ...(hasSurface({motion})?{count:1,surface:'shell',depth:depthOf({motion})}:{}),...settings
});
const project = (name,focus,span,layers,duration=6,seed=6401) =>
  validate({version:1,name,duration,focus,span,seed,loop:true,
    look:{...lookDefaults,bloom:.74,contrast:1.1},layers});
const l=makeLayer;
const skin=(name,shader,color,radius,offset,depth,glow,options={})=>
  l(name,'shader',color,color,{shader,radius,offset,depth,glow,shape:'star',life:6,height:0,...options});

export const presets = [
  project('Solar Vortex',99,304,[
    l('Helix','vortex','#ff4614','#ffe1a4',{count:178,size:1.45,glow:1.03,radius:77,height:214,turns:1.14,spread:.088,trail:.34}),
    l('Sparks','vortex','#ffdb86','#ff4313',{count:1482,size:1.23,glow:1.71,radius:104,height:214,turns:1.1,spread:.74}),
    l('Core glow','vortex','#ff6b17','#ff2e08',{count:156,size:24,glow:.033,radius:70,height:197,turns:1.1,spread:.3,shape:'mist'}),
    l('Light ring','orbit','#ffad35','#ff420e',{count:142,size:1.48,glow:1.16,radius:82,height:1,turns:1,spread:.69,trail:.17}),
    l('Twinkles','drift','#ff7933','#ffe6af',{count:132,size:5.7,glow:1.89,radius:100,height:197,turns:.15,spread:.75,shape:'star'}),
    skin('Plasma ribbons',patterns.corona,'#ff3814',84,110,1.36,1.42,{life:3}),
    skin('Solar core',patterns.photosphere,'#ff6513',31,99,.96,1.61,{life:3,turns:1}),
    l('Reverse current','vortex','#ff5924','#ffb243',{count:88,size:1.14,glow:1.37,radius:91,height:173,offset:21,turns:-.82,trail:.25,spread:.12}),
    l('Scattered cinders','drift','#ff9a27','#ff3415',{count:610,size:1.04,glow:1.4,radius:116,height:206,turns:-.32,life:6,spread:.85})
  ]),
  project('Frost Nova',18,348,[
    l('Frost rays','nova','#9cfcff','#3388ff',{count:128,size:1.29,glow:1.51,life:1.82,radius:141,height:117,spread:.37,trail:.21,offset:21,delay:.08}),
    l('Ice crystals','nova','#b1fdff','#429aff',{count:252,size:1.83,glow:1.44,life:1.84,radius:141,height:131,spread:.62,shape:'shard',offset:21,delay:.08}),
    l('Cold mist','nova','#3e9bff','#2861ff',{count:71,life:1.9,size:27,glow:.046,radius:97,height:87,spread:.84,shape:'mist',offset:21,delay:.055}),
    l('Expanding shell','wave','#87f0ff','#458cff',{radius:128,offset:20,depth:.61,glow:1.05,life:1.35,delay:.1}),
    l('Spire tips','ice','#23beff','#204dc4',{shape:'shard',count:18,size:11.1,glow:1.06,life:1.64,radius:62,height:120,spread:.94,offset:2,delay:.08}),
    l('Submerged ice','ice','#1298ff','#2925a3',{shape:'shard',count:13,size:7.4,glow:.69,life:1.4,radius:48,height:-65,spread:.88,offset:18,delay:.16}),
    skin('Hoarfrost',patterns.frostStar,'#71deff',155,9,.29,1.67,{life:2,
      keys:[...curve('scale',[0,.05],[.07,.26],[.38,1],[1,1.06]),...curve('glow',[0,0],[.09,1.6],[.45,.92],[.88,.15],[1,0])]}),
    l('Glacial halo','orbit','#c8fdff','#3486ff',{count:93,size:3.82,glow:1.85,life:2,radius:89,height:49,turns:.17,spread:.68,shape:'star',offset:24,
      keys:curve('glow',[0,0],[.28,1],[.56,.82],[1,0])}),
    l('Ice powder','nova','#cbf9ff','#4d8fff',{count:864,size:.98,glow:1.51,life:1.59,radius:132,height:134,spread:.84,offset:26,delay:.34})
  ],2),
  project('Sakura Drift',86,306,[
    l('Petals','rain','#ff98b9','#e93158',{count:178,size:6.3,glow:1.07,radius:96,height:201,offset:-9,turns:.41,spread:.82,life:6,shape:'petal'}),
    l('Spring haze','drift','#fa3980','#b03670',{count:67,size:31,glow:.038,radius:89,height:164,turns:-.15,life:6,shape:'mist'}),
    l('Pollen','drift','#ff9996','#ffe2bc',{count:617,size:1.46,glow:1.53,radius:109,height:169,turns:.3,life:6,spread:.71}),
    l('Blown silk','vortex','#ffbdad','#ff3c63',{count:64,size:8.5,glow:1.34,radius:78,height:196,turns:.9,spread:.27,life:6,shape:'petal'}),
    l('Heart of the breeze','drift','#ff5672','#ffdbb1',{count:109,size:4.68,glow:1.9,radius:104,height:193,turns:.2,life:6,shape:'star'}),
    skin('Silk in the wind',patterns.silk,'#ff669a',93,87,1.3,1.17),
    l('Sunlit threads','vortex','#ff5a87','#ffda9d',{count:66,size:1.24,glow:.9,radius:71,height:183,turns:.92,life:6,spread:.096,trail:.59})
  ]),
  project('Void Gate',70,310,[
    l('Outer ring','orbit','#9655ff','#403bf9',{count:132,size:1.8,glow:.89,radius:96,height:5,turns:1,trail:.24,spread:.094,offset:16}),
    l('Inner ring','orbit','#376cff','#d486ff',{count:74,size:1.56,glow:1.2,radius:71,height:6,turns:-1,trail:.24,spread:.25,offset:22}),
    l('Nebula','orbit','#3924dc','#a72aff',{count:98,size:28,glow:.046,radius:86,height:13,shape:'mist',turns:-1,offset:17}),
    l('Stardust','drift','#f7cfff','#746bff',{count:1141,size:1.38,glow:1.62,radius:95,height:158,turns:.63,spread:.88,offset:1}),
    skin('Iris',patterns.seal,'#a76aff',93,82,.4,1.5,{shape:'spark'}),
    skin('Gravitational folds',patterns.fold,'#6525fa',97,82,.96,1.32,{life:6,turns:1}),
    skin('Inner lens',patterns.fold,'#398dff',39,82,.94,1.83,{shape:'shard',turns:-1}),
    skin('Ground inscription',patterns.seal,'#ffab5f',111,9,.14,.74,{turns:-2}),
    l('Fire opals','orbit','#ffad6a','#f9c9ff',{count:49,size:5.61,glow:2.42,radius:101,height:54,turns:-.61,spread:.28,shape:'star',offset:76})
  ]),
  project('Ember Fall',91,305,[
    l('Ember trails','rain','#ffdf89','#ee360b',{count:189,size:1.92,glow:1.44,life:2,radius:91,height:204,trail:.115,turns:.106}),
    l('Embers','drift','#fc2808','#ffc469',{count:779,size:1.72,glow:1.43,radius:96,height:164,turns:.19,spread:.86}),
    l('Heat haze','orbit','#ff2705','#ff5116',{count:84,size:23,glow:.048,radius:73,height:6,shape:'mist',turns:.5,offset:7}),
    skin('Cinder bed',patterns.clinker,'#ff6310',117,0,.13,1.63),
    skin('Convection',patterns.drape,'#cf4822',68,90,1.49,.43,{turns:1}),
    l('Ricochet','fountain','#fff2ba','#ff3904',{count:172,size:1.26,glow:1.49,life:1,radius:86,height:133,turns:.12,trail:.07,gravity:-366,spread:.49,offset:5}),
    l('Rising ash','drift','#ffa452','#d82b0a',{count:706,size:1.23,glow:1.58,life:6,radius:110,height:194,turns:-.41,spread:.78}),
    l('Burning flecks','rain','#ffb550','#d42d0c',{count:96,size:2.19,glow:1.28,life:3,radius:102,height:213,turns:-.11,shape:'shard'})
  ]),
  project('Spirit Bloom',61,299,[
    l('Fountain','fountain','#cfffd9','#0cbcb9',{count:143,size:1.24,glow:.88,radius:117,height:459,turns:.27,life:2,spread:.24,trail:.16,gravity:-243}),
    l('Fireflies','fountain','#08ffc1','#a3ffec',{count:621,size:1.52,glow:1.19,radius:109,height:432,turns:.24,life:2,spread:.38,gravity:-226}),
    l('Spirit light','fountain','#26ffa4','#1c98ed',{count:87,size:18,glow:.036,radius:104,height:447,turns:.28,life:2,spread:.39,shape:'mist',gravity:-243}),
    skin('Jade petals',patterns.calyx,'#18ffb9',105,72,1.03,1.41,{surface:'petals',life:2}),
    skin('Honeyed tips',patterns.calyx,'#ffca77',65,75,.84,.84,{surface:'petals',turns:-1,life:2}),
    l('Pollen lights','drift','#ffb866','#ffe7ad',{count:118,size:4.66,glow:1.89,radius:87,height:170,turns:.25,life:2,shape:'star',offset:-16}),
    l('Reflections','orbit','#00bca9','#57dff4',{count:82,size:1.65,glow:1.14,radius:78,height:2,turns:-1,life:2,trail:.21,spread:.74,offset:0}),
    l('Mist motes','drift','#73ffa3','#6495ff',{count:492,size:1.25,glow:1.31,radius:98,height:164,turns:-.28,life:2,offset:-10})
  ])
];
