import {makeLayer} from './presets.mjs';
import {patterns,stonePatterns} from './patterns.mjs';
import {rockStarter} from './shader.mjs';
import {fadeShape,smoothKeys} from './timing.mjs';

// A collection uses the same centred, local timeline as parts.mjs. These
// helpers expand the authored palettes and settings into editable layers.
const l=(name,motion,palette,opts={})=>{
  const [a,b]=palette.split(' ');
  return makeLayer(name,motion,'#'+a,'#'+(b||a),{height:0,radius:0,life:3,...opts});
};
const fade=()=>smoothKeys('glow',...fadeShape);
const glow=(pattern,palette,radius,glow,opts={})=>
  l(pattern[0].toUpperCase()+pattern.slice(1),'shader',palette,
    {shader:patterns[pattern],radius,glow,depth:.87,turns:.5,life:4,keys:fade(),...opts});
const cloud=(shape,palette,size,glow,opts={})=>
  l('Volume','volume',palette,{shape,size,glow,count:560,life:2.5,spread:.55,...opts});
const stone=(pattern,palette,size,opts={})=>
  l('Stone','rock',palette,{count:1,size,turns:.5,life:5,spread:.61,
    shader:pattern==='vein'?rockStarter:stonePatterns[pattern],...opts});
const orbit=(palette,radius,turns,count,size,opts={})=>
  l('Orbit','orbit',palette,{radius,turns,count,size,height:8,spread:.22,trail:.16,...opts});
const drift=(palette,count,size,radius,height,opts={})=>
  l('Drift','drift',palette,{radius,height,count,size,offset:-Math.round(height/2),...opts});
const burst=(palette,count,radius,height,life,opts={})=>
  l('Burst','burst',palette,{count,radius,height,life,size:2,trail:.15,...opts});
const gas=(palette,count,size,radius,height,opts={})=>
  l('Fire','fireball',palette,{count,size,radius,height,life:2.6,glow:.58,spread:.73,...opts});
const wave=(palette,radius,depth,opts={})=>
  l('Wave','wave',palette,{count:1,radius,depth,life:2,glow:2.3,...opts});
const bolt=(palette,count,size,radius,height,opts={})=>
  l('Arc','bolt',palette,{count,size,radius,height,trail:.3,offset:-Math.round(height/2),
    life:.65,spread:.64,glow:1.4,...opts});
const rain=(palette,count,size,radius,height,opts={})=>
  l('Rain','rain',palette,{count,size,radius,height,offset:-Math.round(height/2),...opts});
const curl=(palette,count,size,radius,height,turns,opts={})=>
  l('Spiral','vortex',palette,{count,size,radius,height,turns,offset:-Math.round(height/2),trail:.25,...opts});
const arc=(palette,count,size,radius,height,gravity,opts={})=>
  l('Spray','fountain',palette,{count,size,radius,height,gravity,life:2,offset:-60,...opts});
const nova=(palette,count,size,radius,opts={})=>
  l('Pulse','nova',palette,{count,size,radius,height:radius,life:2,...opts});
const chip=(palette,count,size,radius,height,opts={})=>
  l('Shards','debris',palette,{count,size,radius,height,life:2.1,gravity:-540,turns:1.3,offset:4,glow:2,...opts});
const spire=(palette,count,size,radius,height,opts={})=>
  l('Spire','ice',palette,{count,size,radius,height,shape:'shard',offset:-Math.round(height/2.4),life:2.6,...opts});
const mist={shape:'mist',glow:.075,trail:0};
const petals={surface:'petals',depth:.85};
const flatRing={shape:'star',depth:.43};
const star={shape:'star',trail:0};
const shard={shape:'shard',trail:0};
const leaf={shape:'petal',trail:0};

export const collection=[];
function pack(group) {
  return (id,span,at,...layers)=>{
    const title=id.replaceAll('-',' ').replace(/\b[a-z]/g,c=>c.toUpperCase());
    const seen=new Map();
    for(const item of layers) {
      const n=1+(seen.get(item.name)??0);
      seen.set(item.name,n);
      item.name=title+(layers.length===1?'':' · '+item.name+(n>1?' '+n:''));
    }
    collection.push({group,id,span,at,layers});
  };
}

// Curved emblems and nested light fields.
const magic=pack('magic');
magic('star-compass',246,1.2,glow('compass','ffe582 ff9d34',108,.95),
  orbit('ffe5bf c99451',94,-1,128,1.8,{height:42,trail:.06}));
magic('rune-halo',262,1.45,glow('runes','ffd298 ff6044',115,1.1,flatRing),
  glow('penumbra','ffe698 ffa054',90,.69,{...flatRing,offset:24,turns:-1}));
magic('woven-ward',215,.85,glow('weave','74c2ff 5758ff',91,.85),
  glow('pulse','4b6dff faadff',67,.72,{shape:'shard'}));
magic('gold-lotus',221,1.3,glow('lotus','ffae3a ffefc3',94,.88,petals),
  drift('fff9b0 f28824',155,2.7,81,154,{...star,turns:.42}));
magic('mirror-shield',217,2.22,glow('hex','59eeff 4869ff',88,.71,{turns:-.24}),
  orbit('78bcff 9af7ff',93,.77,48,2.1,{height:16,trail:.5}));
magic('prism-seal',230,.8,glow('lace','b869ff ff9edf',99,.87,{shape:'star',depth:.77}),
  glow('lens','388bff f284ff',73,.87,{shape:'shard',turns:-1}));
magic('summon-spiral',261,1.55,glow('spiral','62ffc2 056df6',103,1.1,{...flatRing,offset:-31}),
  curl('79ffec 41cf6b',72,1.4,79,133,1.7,{spread:.06,offset:-49,trail:.53}));
magic('lunar-thread',202,1.34,glow('penumbra','ffdeb1 d4ebff',91,1.1,{depth:.68}),
  glow('helix','a5d4ff 7992df',64,.83,{shape:'star',turns:-.25}));
magic('opal-lattice',191,.79,glow('circuit','8dffe5 ff8bc1',80,.79),
  glow('starfield','b0f1ff fff1cc',72,1.24));
magic('windmill-seal',242,1.14,glow('turbine','ff5449 ffc55d',104,1.1,petals),
  glow('flare','ffa333 fffc88',47,.8,{turns:-.25}));

const electric=pack('electric');
electric('sky-fork',311,.16,bolt('ffffff 5c92ff',12,1.2,97,-210),
  burst('c6eaff 6665ed',158,73,48,.67,{offset:-79,delay:.12,size:1.8}));
electric('plasma-cage',220,1.07,glow('plasma','478aff 9850ff',90,.93),
  glow('storm','8ad2ff c879ff',101,.93,{shape:'shard',turns:.85}));
electric('tesla-coil',253,.34,curl('b583ff e1c9ff',104,2.2,64,166,2.75,{life:1.8,trail:.27,spread:.04}),
  bolt('fffaff b287ff',6,1.1,45,176,{life:1.8}));
electric('static-globe',208,.62,glow('storm','1affc9 4ecbfe',85,1.16,{life:2}),
  glow('storm','aafff2 8e6afe',84,.89,{life:2,shape:'star',turns:-.5}));
electric('relay-flash',253,.24,bolt('fff4cd ff9b23',5,2.2,46,-171,{spread:.22,life:.44}),
  glow('flare','ff8539 fff159',87,1.05,{life:.62,offset:-50,delay:.12}),
  nova('ffe58c fd823a',97,3.7,68,{...star,life:.54,delay:.04,offset:-46}));
electric('pulse-grid',224,1.6,glow('circuit','19ffff 3d6dff',92,.89,{turns:1.2,depth:.96}),
  orbit('fcf8ff 53c9ff',79,1.1,54,3,{...star,height:38,spread:.83}));
electric('storm-pillar',357,.39,bolt('abebff 4c61ee',18,1.05,113,-239,{life:1.6}),
  cloud('mist','3469ce 473e84',39,.64,{offset:81,life:1.6,spread:.81}));
electric('fuse-sparks',242,.45,burst('fffed1 ff6611',275,112,87,.98,{size:1.25,trail:.16,gravity:-124,offset:27}),
  bolt('ffe5a7 ffbb59',7,1.5,54,97,{offset:-82,life:.85}));
electric('field-lines',245,1.42,glow('helix','94e1ff c9f2ff',88,1.12,{turns:1.6,depth:1.15}),
  glow('helix','e63d73 fc654f',101,.73,{turns:-1.6,shape:'shard'}));
electric('volt-ring',284,.32,orbit('c1edff 9b61ff',102,1,120,2.6,{life:1.5,trail:.6,height:14,
    keys:smoothKeys('glow',[0,0],[.13,1],[.76,1],[1,0])}),
  bolt('ecffff 8a46ff',13,.8,125,123,{spread:1,life:1.5,offset:-54}));

const fire=pack('fire');
fire('torch-flame',187,.94,gas('ffec95 ff3c0a',11,45,22,103,{offset:-42,life:2.5}),
  drift('ffd667 ff4919',93,1.6,43,158,{trail:.065,turns:.45,offset:-45,life:2.5}));
fire('ghost-fire',190,.96,glow('flames','22d4ff a453ff',79,1.4,petals),
  cloud('spark','a8f9ff 5f4ccf',22,.72,{height:37,offset:-29,life:4}));
fire('ember-whirl',275,1.24,curl('ffee74 ec2400',182,3.3,79,184,1.45,{trail:.4,spread:.2,keys:fade()}),
  cloud('shard','ffb538 811900',38,.86,{offset:-62,turns:2.3,spread:.84,life:3}));
fire('coal-bed',188,.74,stone('fault','ff881b ff2f00',49,{turns:.16,glow:3}),
  drift('ffd367 ff491d',236,2.5,59,78,{offset:-26,glow:1.9,turns:.28}));
fire('wildfire',255,.86,gas('ffe68b ce2708',21,53,107,152,{offset:-63}),
  cloud('mist','914d28 362327',49,.53,{offset:24,height:62,life:2.6}));
fire('cinder-fall',284,1.18,rain('ffdb73 ff3f00',346,1.5,99,201,{trail:.06,turns:.067,life:2.4}),
  rain('ffa13f a72109',93,13,99,225,{...mist,glow:.21,life:2.4}));
fire('flare-crown',253,.67,gas('fff8c2 fb3521',13,41,101,98,{offset:-34}),
  glow('flare','ffa13f ff380c',103,.82,{shape:'star',depth:.53,life:2.6}));
fire('smoke-column',262,1.4,cloud('mist','d3c9b4 534947',46,1.5,{height:-89,offset:31,linger:.7,turns:.84,spread:.72}),
  drift('ecc2a9 98857e',112,24,43,149,{...mist,glow:.116,turns:.43}),
  drift('d36f3b ffb15e',81,2.6,45,141,{trail:.05,glow:1.75}));
fire('magma-bubbles',224,.96,arc('ffc140 f02e15',148,5.6,78,340,-197,{shape:'spark',glow:1.1}),
  cloud('spark','ff8026 9b1900',31,.85,{offset:-42,life:2}));
fire('phoenix-wake',273,.82,l('Surge','surge','ffcc66 ff220b',{radius:103,height:145,offset:-42,turns:1.2,count:85,trail:.5,spread:.54,life:2.1,size:3}),
  glow('flames','ffb451 ff3a0c',88,.88,{shape:'star',depth:1.25,life:2.1}));

const water=pack('water');
water('tide-orb',235,.88,glow('caustic','00b1e8 3cf9cc',94,.87),
  glow('currents','006dac 3493e4',87,.58,{turns:-.62}));
water('ripple-basin',249,1.32,glow('ripples','38e0f5 306fff',105,1.3,{...flatRing,offset:-33}),
  drift('bfffff 00b7dc',134,2,81,106,{offset:-35,spread:.65}));
water('geyser',301,1.06,arc('dbf9ff 279bde',524,1.92,53,493,-256,{trail:.112,offset:-111,spread:.22}),
  arc('44c7ff 3c74ee',84,22,68,464,-252,{...mist,glow:.064,offset:-108}));
water('crown-splash',261,.39,burst('e4ffff 179eef',273,103,47,1.32,{size:2.3,gravity:-145,offset:28}),
  wave('dbffff 09c5ff',112,.52,{delay:.16,life:1.5}),
  arc('72e7ff 1566b8',246,1.7,104,372,-244,{offset:-45,trail:.11,life:1.5}));
water('deep-bubbles',218,.81,drift('62eaff c3fffe',122,5.2,78,177,{life:3.5,turns:.15,glow:.89}),
  drift('246cc6 10cfe4',95,22,76,174,{...mist,glow:.063,life:3.5}));
water('whirlpool',287,.75,l('Spiral','surge','a8edff 407ffd',{count:164,size:1.5,radius:120,height:-63,offset:29,
  trail:.63,spread:.7,turns:1.65,life:2.5}),glow('spiral','1192ca 79f1f5',111,.61,{...flatRing,life:2.5}));
water('frozen-spray',218,.72,arc('97f8ff 277dcc',166,4.6,97,335,-185,{...shard,offset:-61}),
  spire('befaff 1c66cf',13,9,95,101,{offset:-56,life:2}));
water('water-curtain',291,.76,rain('7bf5ff 277bff',472,1.6,83,222,{trail:.24,life:1.27,spread:.08}),
  cloud('mist','69c2e5 475b82',34,1.42,{offset:-71,life:2.54}),
  rain('acf8ff 43b6ff',582,3.35,92,201,{life:1.27,glow:1.53,turns:.04}));
water('reef-pulse',219,.9,glow('weave','06f3c7 36a6fe',87,.82,{shape:'star',depth:.7}),
  glow('caustic','0e8f8c 0c3fc2',66,.79,petals),drift('78dccc b1efff',169,1.9,88,177));
water('whitecaps',225,.92,wave('a5ffff 2575dd',94,.55,{shape:'mist',life:2.15,glow:1.15}),
  wave('2ad7ff 2852ef',87,.72,{delay:.29,life:1.7}),orbit('e0ffff 6ccef2',79,.83,165,1.3,{spread:.7,trail:.112,life:2.15}));

const air=pack('wind');
air('wind-ribbons',294,.65,curl('d5ffee 37b297',58,1.5,87,210,.84,{spread:.04,life:2.5,trail:.74}),
  curl('a8fcf6 5186f3',139,1.2,84,216,.79,{trail:.09,spread:.69,life:2.5}));
air('gust-front',218,.63,glow('currents','c3f8ef 477f8e',98,.74,{...petals,turns:.12}),
  orbit('83dbba e4fff5',93,.74,77,1.25,{trail:.36,height:29,spread:.62}));
air('twister',305,1.31,curl('fbebd3 9c7b64',179,1.2,88,216,2.3,{spread:.34,life:2.25,trail:.36}),
  cloud('dust','c6ad92 806743',32,.68,{offset:-76,spread:.79,turns:2,life:2.25}));
air('soft-vortex',248,.89,curl('7bbaff bfe9f5',186,16,76,173,1.6,{...mist,glow:.078,spread:.12}),
  drift('d2ebff 839ddd',254,1.5,83,167,{turns:1.4}));
air('aero-blades',228,.94,glow('turbine','6bddc0 30bbff',96,1.2,{turns:1.7,shape:'star',depth:.65}),
  glow('ripples','d5fffd 5c8ce4',77,.53,{shape:'shard',turns:-.5}));
air('slipstream',303,1.05,l('Flow','surge','a5f4ff 428ef8',{count:105,radius:113,height:158,offset:-63,
  turns:.85,life:2.34,trail:.66,size:1.54,spread:.65}),
  l('Glimmer','arc','e6ffff a3daf3',{count:52,radius:124,height:101,offset:-66,life:2.34,trail:.56,spread:.46,size:1.33}));
air('updraft',261,.79,drift('baf6dd 6cc6b6',216,1.5,91,196,{trail:.38,turns:.17,life:1.75,spread:.22}),
  drift('93ffe0 459bca',37,24,83,177,{...mist,life:1.75}));
air('spiral-leaves',264,1.03,curl('ffd764 a6441c',189,5.2,85,176,1.34,{...leaf,spread:.68,life:3.25}),
  curl('aacc58 e7ad46',113,2,71,184,1.37,{trail:.21,spread:.19,life:3.25}));
air('barrier-rings',269,.81,orbit('d8ffee 47e9cb',106,1,77,2.2,{offset:39,trail:.42,life:3.85,keys:fade()}),
  orbit('7cffda 42a8ff',114,-1,83,1.9,{offset:0,trail:.35,life:3.85,keys:fade()}),
  orbit('83dcff 9960ed',106,1,95,1.7,{offset:-39,trail:.24,life:3.85,keys:fade()}));
air('cloud-wisp',226,1.35,glow('smoke','9eabcb 89c0f7',91,.89,{turns:-.18,...petals}),
  drift('d4edff 779fcd',86,19,63,98,{...mist,turns:.58}));

const space=pack('cosmos');
space('pinwheel-galaxy',264,1.87,glow('spiral','b771f1 518aff',108,1.12,{...flatRing,depth:.66}),
  orbit('fff8ff 8b6cfc',102,.77,612,1.53,{trail:0,spread:.83,height:19}),
  glow('flare','ffeeab fc898e',41,1.15));
space('polar-star',246,.59,glow('flare','d5faff 68acff',109,1.35,{turns:.26}),
  glow('flare','4177ff 79e0fb',81,.91,{shape:'shard',turns:-.3}));
space('comet-spray',273,.76,l('Stream','arc','d9feff 3f66ff',{count:154,size:1.6,life:1.9,
  spread:.77,trail:.54,radius:122,height:117,offset:-51}),
  drift('96beff 535edc',158,2.1,94,176,{...star,life:1.9}));
space('nebula-bloom',239,1.7,glow('smoke','b55ae8 5b60fe',99,1.37),
  glow('starfield','fffdf1 86b6f9',97,1.74,{shape:'shard'}),glow('spiral','ff82ac 663bea',74,.61,petals));
space('ringed-world',281,2.2,stone('strata','f2c599 cd7560',52,{turns:.16,glow:2.08,spread:.22}),
  orbit('ffc18e 9767ec',116,.73,624,2.1,{height:8,spread:.46,trail:.13,life:5}),
  orbit('ffe7bd a880d6',87,.85,182,1.6,{height:3,trail:.12,life:5}));
space('solar-corona',226,.8,glow('plasma','ffac28 ef2c12',74,1.04),glow('flames','ff8717 ff3b0b',103,.88,petals),
  orbit('ffffa7 ef621e',84,.87,242,1.7,{height:46,spread:.88,trail:.07}));
space('eclipse-halo',231,1.4,stone('spots','461850 151328',66,{glow:.2,spread:.02}),
  glow('penumbra','f66344 ffd075',108,1.3,{turns:.25}),orbit('ff954e fbce7c',89,-.54,188,2.2,{height:33,trail:.22}));
space('star-nursery',216,1.67,cloud('mist','bf87ed 3b589f',43,.94,{turns:.71,spread:.87,life:3}),
  drift('fff5eb c1acff',255,4.2,76,146,{...star,spread:.77,glow:1.6}));
space('blue-pulsar',285,.73,glow('pulse','bde5ff 4563ff',56,1.18,{life:3.25}),
  drift('ebfcff 56a6ff',78,1.3,16,128,{trail:.42,offset:0,life:1.12}),
  drift('ebfcff 56a6ff',78,1.3,16,-128,{trail:.42,offset:0,life:1.12}));
space('orbital-map',255,2.18,glow('starfield','fff0bb e2e5ff',96,1.32),
  glow('circuit','fcac4d b15e5a',87,.55,{shape:'star'}),
  orbit('ffc555 9cadff',115,.51,53,4.4,{...star,height:20,life:4}));

const weather=pack('weather');
weather('powder-snow',265,1.46,rain('ffffff 9ac7fa',652,1.9,105,211,{life:5,turns:.17,spread:.89}),
  rain('ffffff 93d7ff',71,5.8,99,203,{life:5,...star,glow:.97,turns:.41}));
weather('heavy-rain',303,.92,rain('d6eeff 4677a8',694,1.3,112,241,{life:1.15,trail:.094,glow:.77}),
  rain('b0e2ff 5c94de',422,2.8,116,200,{glow:1.5,life:1.15}),
  burst('72a1d9 93c8fa',212,114,7,1.15,{offset:-83,trail:0,size:2.4,delay:.21}));
weather('autumn-shower',287,1.06,rain('ffe09c ce4b13',208,6,116,203,{...leaf,turns:.59,life:4,spread:.93}),
  rain('f2962e ffbd48',124,2.5,112,198,{life:2,turns:-.17,trail:.048}));
weather('aurora-drape',281,1.36,glow('aurora','46ffb4 53c8ff',124,1.22,{turns:0}),
  glow('aurora','7e9cff b163ff',117,.77,{shape:'shard',offset:29,turns:-.12}),
  drift('edffff 83acff',92,1.4,128,190,{life:4}));
weather('dry-lightning',332,.44,bolt('feeec7 dd7845',8,.79,142,-183,{spread:.46,life:.96}),
  bolt('efbc72 e63420',5,.62,110,-145,{delay:.31,life:.55,offset:60}));
weather('blizzard',275,.72,curl('d3fcff 54a2dc',391,1.6,113,-178,1.14,{spread:.86,life:2.5,trail:.09}),
  rain('a8ceff e9edff',188,3.9,110,193,{...shard,turns:.67,life:2.5}),
  drift('a2daff 5782b9',84,35,108,98,{...mist,life:2.5,glow:.067}));
weather('low-fog',236,1.31,cloud('mist','dae6e9 9fbbd8',35,.81,{offset:-28,spread:.76,turns:.73,life:3}),
  orbit('8db3ce 638097',71,.5,107,34,{...mist,offset:-30,height:14,spread:.65}));
weather('hailstones',290,.62,rain('f3fdff 71bee6',153,4.5,107,239,{...shard,life:1.46,glow:1.54}),
  nova('f6ffff 63bff7',135,2.5,88,{height:29,offset:-71,trail:.15,delay:.19,life:1.19}));
weather('sandstorm',258,1.28,curl('f0c68a a07548',589,1.8,99,178,1.63,{trail:.144,glow:.67,spread:.95}),
  cloud('dust','efd09b 96703a',28,.89,{offset:-72,spread:.91,life:3}),
  drift('e1b579 88684b',71,28,86,111,{...mist,turns:1,glow:.092}));
weather('cloudburst',288,.74,cloud('mist','a2b7d9 465578',37,.88,{offset:72,life:2.2}),
  rain('d4efff 77afe9',288,2.7,81,155,{life:1.1,glow:1.32}),
  rain('afcdfa 6e93d7',271,1.6,68,151,{offset:-83,life:1.1,trail:.108}),
  bolt('e7fdff 3982f2',5,.85,48,-151,{offset:67,life:.64,delay:.44}));

const earth=pack('earth');
earth('veined-basalt',157,1.37,stone('vein','ff7128 ffdf59',61,{spread:.87,turns:.81,glow:1.66}));
earth('blue-geode',202,.9,stone('quartz','358bff a1fffb',57,{glow:1.5,spread:.69}),
  spire('54cdff 3557cb',32,11,77,84,{life:5,offset:-49}));
earth('jade-moss',166,1.8,stone('spots','78db35 d8fb80',59,{glow:1.23,spread:.75}),
  drift('9cea56 b3ff42',80,1.8,74,133,{life:5}));
earth('layered-sandstone',147,1.15,stone('strata','ebad62 df773d',55,{spread:.52,turns:.36}));
earth('rift-crystal',180,1.3,stone('fault','ff2e9c bd6aff',63,{glow:2.62}),
  orbit('ce69ff f663a1',68,1,114,3.2,{height:36,life:5,spread:.53,trail:.32}));
earth('quartz-garden',270,1.38,spire('8053ef c1aeff',27,12,87,130,{spread:.77}),
  spire('6c7ec8 7644d5',26,21,118,67,{offset:-53}),
  drift('efc1ff fdf3ff',124,2.1,103,173,{...star,life:2.6}));
// A gravity arc with equal endpoints carries the stone back into the dust.
earth('rising-boulder',256,1.33,stone('magma','ff9858 c36935',46,{offset:-46,gravity:-106,turns:.61,life:2.65,glow:1.63,
  keys:[...smoothKeys('scale',[0,.06],[.24,1],[.72,1],[1,.06]),...smoothKeys('progress',[0,0],[1,1])]}),
  cloud('dust','e9cbb7 8b6037',13,.81,{offset:-45,life:1.83}));
earth('fracture-seam',196,.97,stone('fault','8ed4ff 98ffe4',65,{glow:2.95,spread:.8,turns:.13,life:2.8}),
  bolt('d5f9ff 55ffbd',11,.8,84,143,{life:1.14,delay:.47}),
  orbit('ccfdff 81ffd1',72,.68,107,2.3,{trail:.38,life:2.8,height:24,spread:.41}));
earth('rock-slide',267,1.11,chip('ffe0a6 d57734',67,17,149,84,{offset:-15,turns:2.1,spread:.85,glow:2.8}),
  cloud('dust','e2bb8d 7e5634',33,.63,{offset:-51,life:2.1}));
earth('amethyst',182,1.45,stone('quartz','c074ff 5b55fe',65,{spread:.92,glow:1.18}),
  glow('starfield','eb9cff 9c69fd',78,1.97,{turns:.7,life:5}));

const flora=pack('flora');
flora('spring-bud',221,1.43,glow('leaf','70da45 c1ff59',94,.97,{...petals,turns:.18}),
  glow('lotus','ffdda1 ffb64c',42,.77,{shape:'star'}));
flora('orchid',234,.72,glow('lotus','ff92fd ff3e74',97,1.07,{...petals,turns:.22}),
  glow('flare','ffe376 ff8581',52,1.03),drift('ffe2a3 ff94c5',76,1.9,95,171,{life:4}));
flora('lotus-pond',276,1.75,glow('leaf','3fbf87 27ecd4',115,.95,{...flatRing,...petals,offset:-24}),
  glow('lotus','ffd1df e979e0',78,1.07,{...petals,offset:19,turns:-.5}));
flora('dandelion',230,1.21,nova('fffde6 f9efa1',224,3.8,88,{...star,spread:.16,life:3.6}),
  drift('fff5e1 bfdda9',164,2.5,92,165,{turns:.32,life:3.6}));
flora('spore-cloud',225,1.25,drift('ceff74 1fce69',501,2.3,84,162,{turns:.29,life:5,spread:.97}),
  drift('8ed655 5ecab6',96,17,78,135,{...mist,glow:.12,life:5}));
flora('willow-dance',270,.93,curl('a5e95b f5f18b',109,3.9,91,-187,1.39,{spread:.28,life:4.6,trail:.22}),
  rain('bfdf85 688d36',84,4.4,85,163,{...leaf,turns:-.06,life:4.6}));
flora('cherry-spiral',265,1.3,glow('spiral','f55999 fdb7da',86,.66,{...petals,turns:-.73}),
  curl('fff1ef ff597f',235,4.8,92,171,1.44,{...leaf,spread:.77,life:4}));
flora('forest-lights',254,1.1,drift('f2ff76 3ecdc1',295,3.5,97,184,{...star,turns:.33,life:4.2}),
  orbit('99eb62 58b469',74,.34,91,22,{...mist,height:46,offset:-32,spread:.78,life:4.2}));
flora('rose-window',236,1.09,glow('lace','ff4581 e36ac3',102,1.13,{...petals,depth:1.07}),
  glow('compass','ffd962 f03545',59,.63,{turns:-.41}));
flora('seed-whorl',250,.97,l('Spiral','surge','f9eb8a 7be164',{count:294,shape:'shard',size:4.3,
  radius:113,height:76,offset:-19,turns:1.7,life:2.4,spread:.88}),glow('leaf','48d5ad f7e274',65,.77,{life:2.4,...petals}));

const impact=pack('impact');
impact('flash-burst',275,.37,glow('flare','fff599 ffbc43',91,1.86,{life:.52}),
  nova('fff9d4 e89c54',312,2.4,114,{trail:.15,life:1.2,spread:.43}));
impact('ice-crash',297,.71,spire('68ceff 285ed8',23,15,88,135,{life:1.7,offset:-65}),
  burst('b8edff 376bea',256,114,98,1.55,{...shard,size:4.7,delay:.2,gravity:-125,offset:8}));
impact('dust-kick',250,.65,cloud('dust','ebdbbd ad8766',13,.97,{offset:-33,life:1.85}),
  burst('f9e9bd b88653',281,95,54,1.16,{offset:-31,trail:.06,gravity:-43,size:2.4}));
impact('thunderclap',314,.56,bolt('fcffff 8e9dff',16,1.1,71,-193,{life:.72}),
  wave('94dfff 456aff',128,.62,{delay:.15,life:1.45,offset:-42}),
  burst('b7b9ff 4777ee',242,85,75,1.1,{delay:.24,offset:-30}));
impact('fire-pulse',276,.48,cloud('star','ffe5a7 ef4f14',34,.93,{life:1.6,spread:.87}),
  nova('fff291 f24419',303,2.5,112,{trail:.13,life:1.5,spread:.64}));
impact('glass-break',243,.83,glow('hex','c2eaff 367fdb',63,.93,{life:.53}),
  nova('78beff c3fafb',254,5,102,{...shard,life:1.6,spread:.42,trigger:0,event:'end'}),
  burst('c2ebff 4786fe',87,101,87,1.36,{size:1.83,trail:.24,trigger:0,event:'end'}));
impact('echo-waves',257,.82,wave('fffb93 f94275',109,.88,{life:1.6}),
  wave('ec7cff 436cf4',104,.7,{shape:'mist',life:1.5,delay:.28,glow:.88}),
  wave('bafdfb 15d1ed',96,.52,{life:1.4,delay:.56}));
impact('rubble-ring',279,.77,chip('ffc96a c04017',83,12,162,106,{gravity:-648,offset:0,spread:.76}),
  wave('ffc653 df560f',113,.49,{offset:-40,life:1.5}),
  burst('ffda9d fc6717',161,89,61,1.66,{offset:-27,delay:.05,trail:.08}));
impact('frost-shock',255,.49,glow('snow','f4fcff 54c1ff',98,1.1,{life:1.3,...petals}),
  burst('adf2ff 73aaff',342,121,105,1.5,{size:1.75,trail:.18,delay:.1}));
impact('spark-finale',284,1.29,l('Flight','arc','ffc872 ffad2c',{count:61,size:1.7,radius:111,height:84,offset:-28,life:.8,
  trail:.35,spread:.23}),nova('fff5ac e55a3a',385,1.9,111,{life:1.76,trail:.22,trigger:0,event:'end',spread:.39,gravity:-66}),
  nova('ffc0e9 a336ff',282,3.5,91,{...star,life:1.52,trigger:1,event:'start',delay:.16,spread:.17}));
