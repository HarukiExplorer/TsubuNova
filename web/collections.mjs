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

const healing=pack('healing');
healing('mending-signs',217,1.08,glow('mend','4ffdb1 49eec9',84,1.05,{shape:'star',turns:.18,depth:.98}),
  orbit('cdff89 a4fffb',64,-.8,65,1.95,{life:4,offset:-28,height:27,trail:.29}));
healing('rising-dew',235,1.34,drift('5adba3 d4fffa',209,3.9,68,164,{life:4,turns:.15,spread:.32}),
  drift('ebffa5 66ffff',67,1.63,91,125,{life:2,turns:-.23,trail:.13}));
healing('mint-breath',237,1.18,cloud('mist','75ffbd 257f82',29,.73,{offset:-46,life:3.25,turns:.82,spread:.73}),
  curl('b9ffad 36fbc1',53,2,57,139,1.33,{life:3.25,trail:.21}));
healing('life-veins',211,1.62,glow('sap','86ef49 38da92',86,1.06,{...petals,turns:-.22,depth:1.09}));
healing('clover-lift',254,1.52,curl('c4ff76 49b465',138,5.2,89,172,.84,{...leaf,life:4,spread:.54}),
  orbit('b2ff41 e9fff1',56,-.65,74,2.35,{...star,offset:-59,height:21,life:4}));
healing('sunlit-pollen',232,1.3,arc('ffda54 fffabd',216,2.7,94,372,-199,{...star,offset:-76,spread:.91}),
  drift('e1ff8d ffbb53',66,16,74,119,{...mist,glow:.07,life:4}));
healing('mercy-cup',238,1.33,glow('chalice','ffeeb0 f599bb',96,.91,{shape:'star',...petals,turns:.32,depth:.8}),
  glow('flare','ffcf4e fff9be',34,.9,{depth:1.12,offset:15}));
healing('pearl-stream',260,1.59,curl('ffe6bc ff8ecc',87,4.27,66,191,2.06,{trail:0,spread:.07,life:4}),
  curl('fff4c6 ffdea1',45,1.6,69,186,2.04,{spread:.04,life:4,trail:.44}));
healing('rose-salve',220,.78,wave('ffcfbd ff5883',86,.77,{life:1.78,glow:1.56}),
  nova('ffb89a ffaabb',128,3.8,71,{...star,life:1.76,delay:.16,spread:.5,gravity:21}));
healing('silver-stitch',247,1.47,glow('suture','a3ebff 6690f3',104,1.14,{shape:'star',turns:-.6,depth:1.06}),
  orbit('edfeff 84b8ff',78,1.8,34,1.48,{height:76,spread:.44,trail:.3,life:4}));
healing('cleansing-rain',259,1.53,rain('a1a2ff cdefff',149,2.21,85,182,{life:2,trail:.12,spread:.47}),
  drift('f1ffff 79c8ff',81,3.3,72,107,{...star,offset:-87,life:4}),
  arc('f0ffff 69afff',98,2.42,93,161,-168,{life:1,offset:-75,trail:.16,spread:.72}));
healing('renewal-well',231,1.22,arc('63c6ff 63ffdd',172,1.65,62,357,-179,{offset:-80,trail:.34,spread:.68}),
  orbit('79ffde 4dc2e4',72,-1.5,82,2.7,{offset:-62,life:2,height:13}));
healing('downy-wings',272,1.24,glow('feather','ffcf93 fffff2',109,1.26,{...petals,depth:1.05,turns:.11}),
  rain('fffde8 efbb61',42,6.6,88,171,{...leaf,life:4,turns:.32}));
healing('revival-flash',253,1.44,l('Gather','surge','ffb32e fff9b7',{count:126,radius:95,height:78,offset:-47,
  life:.78,turns:.86,size:1.87,trail:.22}),nova('fffecb ffe057',208,2.6,98,{life:1.34,trigger:0,event:'end',spread:.36,trail:.21}));
healing('calm-halo',225,1.17,orbit('ffd55c ffa73e',78,1.32,108,2.1,{offset:22,spread:.055,height:14,life:4,trail:.36}),
  orbit('fff8bb ffc252',61,-.94,69,3.36,{...star,life:4,offset:-20,height:28,spread:.28}));

const status=pack('status');
status('venom-bubbles',211,1.04,glow('toxin','c9ef31 85cf2b',83,.91,{depth:1.05,turns:.28}),
  drift('b0ff3a f6fa59',86,4.7,78,144,{life:4,turns:.2}));
status('bitter-fume',232,1.15,cloud('mist','c5de42 427029',34,.96,{life:2.6,offset:-51,turns:-.48,spread:.68}),
  orbit('a7c43d 6fcb39',58,.42,82,2.4,{height:51,spread:.79,life:2.6,offset:-21,trail:.09}),
  drift('a5d433 6cb337',69,22,61,118,{...mist,life:2.6,glow:.12}));
status('acid-drips',243,1.14,rain('e6ff97 71ef1e',79,3.34,67,163,{life:2,trail:.21,spread:.74}),
  arc('dbff5d 9ccc14',73,3.7,86,327,-238,{life:1.5,offset:-74,spread:.9}));
status('sleep-moons',228,1.7,glow('drowsy','9090ff c79afb',88,1.14,{shape:'star',turns:-.07,depth:1.21}),
  drift('cfc5ff 6d88ff',43,3.3,86,149,{...star,life:4}));
status('dream-dust',268,1.57,curl('97b2ff de87ff',271,1.73,77,184,.65,{life:4,trail:.065,spread:.82}),
  drift('b2b8ff ce74ff',59,28,69,161,{...mist,glow:.055,life:4,turns:-.41}));
status('dizzy-stars',239,.87,orbit('ffde5b fffec4',86,-1.91,21,7.1,{...star,life:2,spread:.12,height:52}),
  orbit('ffb25a ffe592',84,-1.76,27,1.53,{life:2,spread:.08,height:46,trail:.32}));
status('binding-net',231,.76,glow('snare','e64187 6d4ec6',95,1.13,{turns:-.25,depth:.97,life:3,
  keys:[...fade(),...smoothKeys('scale',[0,1.18],[.25,.8],[.72,.84],[1,1.04])]}));
status('thorn-lock',236,.97,spire('db54a7 462b71',30,12,78,128,{offset:-68,life:2.7,spread:.24}),
  l('Pull','surge','ff5476 d843dd',{count:116,size:2.4,radius:85,height:-75,offset:42,life:1.73,turns:1.43,trail:.2}));
status('curse-embers',252,1.46,drift('f0378b 8325ae',108,3.94,76,163,{...shard,life:3,turns:-.8}),
  curl('b518ae e13e63',77,2.1,85,-176,-1.24,{life:3,trail:.16,spread:.83}));
status('silence-seal',211,1.52,glow('refrain','d6edff 8e81fc',86,1.08,{shape:'star',turns:.2,depth:1.13}));
status('fading-whispers',239,1.24,orbit('bfc6ff 455fcd',68,.65,118,1.79,{height:130,trail:.53,spread:.65,life:4}),
  rain('b2e5ff af9de4',82,3.21,83,174,{...leaf,life:4,turns:-.12}));
status('slow-pulse',248,1.72,wave('8299ff 4b61d6',95,1.05,{glow:1.47,life:3.45,
  keys:smoothKeys('progress',[0,0],[.23,.54],[.74,.65],[1,1])}),
  wave('aacbff 714fff',82,.79,{life:2.87,delay:.48,glow:1.5,shape:'mist'}));
status('speed-chevrons',219,1.12,glow('haste','69ffcf 32e5ff',82,1.07,{shape:'star',depth:1.23,turns:.125,life:3}));
status('power-updraft',278,1.19,curl('78ffaf fef7a1',129,1.92,78,202,.34,{trail:.29,spread:.42}),
  drift('95eeff 48f8bd',86,3.7,93,177,{...shard,life:1.5}));
status('focus-flare',238,.62,l('Gather','surge','62f4cc dffff3',{radius:97,height:107,offset:-43,turns:-1.54,count:146,
  trail:.3,life:.91,size:2.34}),glow('lens','70baff 82ffe1',74,1.14,{delay:.4,life:1.13,depth:1.26}));

const travel=pack('travel');
travel('portal-rim',258,1.24,glow('threshold','775afa 22dfff',106,1.24,{depth:.68,turns:-.26,shape:'star'}),
  orbit('adceff 7360ff',95,.68,81,2.7,{...star,life:4,height:49,spread:.2}));
travel('warp-streaks',311,1.26,l('Flow','surge','7260ee c7f6ff',{radius:106,height:143,offset:-64,turns:1.03,
  count:181,life:2.5,spread:.87,trail:.39,size:2.04}),orbit('5085ff 51d5ff',71,-1.43,35,2.81,{life:2.5,height:108,trail:.32}));
travel('arrival-pulse',264,.76,wave('48c6ff b779ff',108,.59,{life:1.38}),
  burst('cffaff 4d92ff',171,91,134,1.52,{delay:.11,trail:.21,offset:-29,gravity:-57}));
travel('phase-steps',256,1.18,glow('parallax','3affe5 327fff',86,1.3,{turns:.62,depth:1.28,life:2.5,
  keys:[...fade(),...smoothKeys('scale',[0,.32],[.32,1],[.57,.84],[.82,1.1],[1,1.15])]}));
travel('dash-ribbons',317,.71,l('Leap','arc','60f2fe 55aaff',{radius:108,height:129,offset:-49,
  count:78,size:2.5,trail:.48,life:1.52,spread:.86}),curl('d5fdff 26e6ce',37,1.88,87,138,-.84,{life:1.52,trail:.46}));
travel('heel-sparks',251,.5,burst('b4faff 3bc7d9',172,104,82,1.25,{offset:-35,trail:.18,gravity:-116,spread:.84}),
  wave('9bffda 22cbc2',97,.38,{shape:'mist',offset:-32,life:1.04,glow:1.32}));
travel('wind-tunnel',279,1.39,glow('horizonBand','b0fff7 58c9ff',105,1.19,{...petals,depth:1.2,turns:1.17}),
  curl('d6fcff a7dcff',124,1.48,99,172,2.4,{life:4,spread:.2,trail:.34}));
travel('feather-fall',292,1.47,curl('f3fcff 9ce4f4',68,6.1,99,-213,1.13,{...leaf,life:4,spread:.88}),
  drift('dfffff bbdcfe',102,2.5,83,-178,{...star,turns:-.38,life:4}));
travel('landing-dust',267,.72,burst('e0c8a8 8791a9',82,103,57,1.68,{...mist,size:22,glow:.1,offset:-39,gravity:-47}),
  burst('fbe6d2 bba691',182,93,79,1.31,{size:1.86,trail:.09,offset:-44,gravity:-88}),
  chip('e3d2aa a58b67',41,9,122,76,{gravity:-492,life:1.76,offset:-25,glow:1.22}));
travel('waypoint-star',234,1.38,glow('compassRose','ffdd63 ffc581',99,1.11,{...flatRing,depth:.64,turns:.13}),
  glow('flare','ffe5ab d89030',39,1.25,{depth:1.45}));
travel('signal-column',283,1.36,curl('ffac32 fffde2',66,2.05,37,211,1.5,{life:2,spread:.18,trail:.52}),
  orbit('ffeec6 ff932d',67,.91,66,1.92,{height:42,life:4,offset:-54,trail:.35}));
travel('trail-markers',237,1.57,orbit('fff9d4 ff9b2a',84,.53,42,5.4,{...shard,height:86,spread:.06,life:4}),
  orbit('f6da85 ff751c',81,-1.49,71,1.86,{height:49,spread:.12,life:4,trail:.31}));
travel('folding-door',257,1.14,glow('unfold','ed6df4 9347fd',94,1.18,{depth:1.19,life:3,turns:-.35,
  keys:[...fade(),...smoothKeys('scale',[0,.2],[.24,1],[.58,.94],[.92,.37],[1,.12])]}));
travel('blink-shards',237,.59,nova('ffd5fe b546ff',181,4.1,91,{...shard,life:1.28,spread:.65}),
  l('Return','surge','9e4ffb ff92dc',{count:92,size:2,radius:87,height:87,offset:-31,turns:-1.4,trail:.21,delay:.48,life:.84}));
travel('exit-echo',267,1.14,wave('ff97dc 6c4fff',100,.91,{life:2.32,shape:'mist'}),
  wave('c896ff 8756ff',87,1.15,{life:1.81,delay:.45,glow:1.5,offset:11}),
  nova('bc8bff 6eabd7',103,3.1,97,{...star,life:2.11,delay:.31,spread:.48}));

const tech=pack('tech');
tech('encoder-band',245,1.12,glow('encoder','48e2ff 2588dc',96,1.02,{shape:'star',turns:-.5,depth:1.06}),
  orbit('b0ffff 3eafff',79,1.41,46,1.66,{height:61,trail:.39,life:4,spread:.084}));
tech('coolant-vent',254,.86,cloud('mist','aefeff 2374ce',26,.96,{offset:-66,turns:.06,life:2.4,spread:.41}),
  arc('b1f4ff 58b9ff',116,2.11,57,447,-260,{life:1.6,offset:-86,spread:.26,trail:.18}));
tech('bearing-lights',201,1.39,orbit('61deff 247dda',66,1.93,34,2.24,{life:2,offset:25,trail:.35,spread:.048}),
  orbit('96deff 2edac3',57,-1.71,21,3.41,{...shard,life:2,offset:-21,height:16,spread:.06}));
tech('scan-mesh',221,1.21,glow('wireframe','2ccafc 65ffca',88,1.02,{shape:'star',depth:.99,turns:.12}));
tech('holo-slices',263,1.37,orbit('78ffd9 47c2ff',91,1.2,41,1.57,{offset:3,height:24,life:4,trail:.52,spread:.05}),
  orbit('6de6ff 3e76ff',68,-1.28,35,1.78,{height:79,life:4,trail:.46,spread:.16}),
  orbit('39ccff 4174ec',42,.89,26,2.41,{height:96,life:4,trail:.59,spread:.16}));
tech('pixel-fall',264,1.33,rain('9affd3 56b8ff',238,3.24,88,184,{...shard,life:2,spread:.32}),
  orbit('5cfac2 489cf6',76,-1.4,57,1.8,{height:27,life:2,trail:.23,offset:-72}));
tech('data-blocks',219,1.13,glow('binary','66ffac 36bfa7',83,1.25,{shape:'star',turns:.34,life:3,depth:1.12}));
tech('uplink-burst',275,.97,curl('81ff85 28dcb5',135,2.01,47,206,1.72,{trail:.25,life:1.5,spread:.16}),
  wave('6bffba 36aaff',108,.72,{offset:19,delay:.4,life:1.21,glow:1.55}));
tech('packet-loss',223,.91,bolt('b2fff2 27e691',6,.88,65,157,{life:.47,glow:1.23}),
  burst('9bffdd 48ade4',158,88,112,1.33,{...shard,trigger:0,event:'end',size:4.07,offset:-39,gravity:-64,spread:.8}));
tech('clockwork-rim',253,1.38,glow('ratchet','ffc451 e87127',111,1.19,{...flatRing,depth:.6,turns:.42}),
  glow('ratchet','fff2b7 f5ad4b',69,.94,{...flatRing,offset:24,turns:-.69}));
tech('copper-core',184,1.51,stone('strata','ec863b f5c873',49,{spread:.18,glow:1.82,life:4,turns:1}),
  orbit('fdb855 d76122',63,-1.88,67,1.74,{height:64,trail:.25,life:4,spread:.15}));
tech('grinding-sparks',284,.58,arc('fff8ac fa7231',245,1.83,113,317,-354,{offset:-21,life:1.26,trail:.2,spread:.93}),
  chip('ffc970 c5460a',26,7,116,79,{offset:-14,life:1.63,glow:2.7,gravity:-719,turns:2.38}));
tech('radar-sweep',256,1.29,glow('echoScan','c2ff71 13efad',108,1.11,{...flatRing,depth:.66,turns:0}));
tech('locator-pings',244,1.15,wave('61ffd1 38bf98',96,.74,{life:1.96,glow:2.36}),
  wave('d0ff9f 53e692',84,.84,{offset:18,life:1.78,delay:.75,glow:1.5}),
  wave('e9ff73 47ffcf',72,.96,{offset:36,life:1.54,delay:1.5,glow:1.33}));
tech('tracking-dots',249,1.31,orbit('f7ffbd 65eb9a',92,.48,34,4.04,{life:4,height:82,spread:.53,trail:0}),
  orbit('ecff85 45efbf',59,-1.19,23,2.32,{life:4,height:54,spread:.5,trail:.37}));

const ocean=pack('ocean');
ocean('jelly-bell',240,1.24,glow('jelly','50e1ff fb9bfc',89,1.14,{shape:'star',depth:.64,offset:18,turns:.14,
  keys:[...fade(),...smoothKeys('scale',[0,.73],[.24,1],[.43,.82],[.68,1.05],[.83,.91],[1,.73])]}));
ocean('silk-tentacles',235,1.21,curl('ffc3fe 55beff',77,1.76,61,-142,.61,{offset:43,life:4,spread:.21,trail:.66}),
  orbit('b797ff 68f4ff',43,.46,36,2.21,{life:4,height:26,offset:24,trail:.48,spread:.22}));
ocean('blue-plankton',280,1.27,drift('36efdf 2380ef',396,1.86,104,188,{life:4,spread:.99,turns:.66}),
  drift('67fafe 27bcef',39,5.43,93,173,{...star,turns:-.24,life:4}));
ocean('darting-shoal',259,1.54,glow('shoal','a8fffd 2c83cb',103,1.14,{shape:'star',depth:.89,turns:-.44}),
  orbit('68f2ff 348dea',86,.89,37,3.8,{...shard,height:97,spread:.42,life:4}));
ocean('kelp-fronds',249,1.16,curl('19b27d a2e839',116,6.7,84,175,.52,{...leaf,life:4,spread:.51}),
  curl('56bc62 a7f7a1',96,2.08,82,157,.48,{life:4,trail:.38,spread:.39}));
ocean('bubble-train',269,1.36,arc('aefffc 278ec9',99,4.72,61,365,-116,{life:2,offset:-96,spread:.41}),
  drift('e5fdff 3ce4ff',125,2.18,86,168,{life:4,trail:.098,turns:.19}));
ocean('coral-fan',241,1.57,glow('reefFan','ff7664 ff47a2',103,1.27,{...petals,depth:.91,turns:.08}),
  spire('feb776 b12e81',17,9,61,88,{offset:-68,life:4,spread:.93}));
ocean('anemone',275,1.29,arc('e5478e ffd28a',83,2.41,89,323,-163,{offset:-75,trail:.44,spread:.82}),
  drift('ffc494 f63364',76,4.7,68,98,{...leaf,offset:-36,life:4,turns:.26}));
ocean('reef-spawn',259,1.48,drift('ff9668 ffcda1',215,3.74,85,183,{life:4,turns:.27,spread:.41}),
  orbit('ff7174 7342f0',72,.49,59,17,{...mist,life:4,glow:.086,height:44,offset:-53,spread:.81}));
ocean('moon-pearl',175,1.65,glow('nacre','86f5fa d9afff',59,.88,{turns:-.25,depth:1}),
  orbit('ffbbf2 61fefa',68,.68,64,2.32,{...star,height:58,spread:.17,life:4}));
ocean('shell-folds',250,1.37,glow('swell','55b5fc de81ff',101,.92,{...petals,shape:'star',depth:.78,turns:.09}),
  orbit('76ceff 7672cc',76,-.48,61,2.09,{life:4,trail:.51,offset:-36,height:21,spread:.14}));
ocean('sinking-gem',248,1.27,stone('quartz','bbd8e0 35dcf7',32,{offset:-63,height:126,life:3.12,turns:1.03,spread:.36,glow:1.52,
  keys:smoothKeys('scale',[0,.04],[.23,1],[.73,1],[1,.04])}),
  cloud('mist','86f3ff 326cb4',16,.98,{count:449,trigger:0,event:'follow',linger:.36,spread:.67}));
ocean('surface-swell',278,1.42,glow('swell','86fbff 276de5',115,1.08,{shape:'star',depth:.8,turns:-.44}),
  orbit('a2f9ff 326cdd',91,.56,125,1.64,{height:67,spread:.51,life:4,trail:.31}));
ocean('foam-caps',287,.95,arc('e4ffff a0ceff',373,2.7,103,289,-179,{life:2,offset:-49,spread:.95}),
  arc('c6ecff 4d9af6',66,17,96,281,-165,{...mist,life:2,offset:-58,spread:.97,glow:.072}));
ocean('undertow',282,1.14,l('Pull','surge','7ffce6 175bab',{count:197,radius:114,height:-146,offset:76,
  size:2.1,trail:.24,spread:.71,life:2.45,turns:-1.42}),curl('4bafff 3f83ed',65,2.44,89,-156,.75,{life:2.45,trail:.36}));

const festival=pack('festival');
festival('paper-lantern',217,1.37,glow('lantern','ff522b fc9746',69,1.06,{shape:'star',depth:1.19,turns:.08,offset:12}),
  rain('ffd486 e43c28',42,1.84,29,52,{offset:-88,life:2,trail:.17}));
festival('floating-lights',284,1.53,drift('ffac5d ff4424',58,6.37,98,214,{life:4,turns:.23,spread:.63}),
  drift('fff5bb ff9233',64,2.39,75,192,{life:4,turns:.21,trail:.33}));
festival('gold-flakes',257,1.23,rain('fff7ac ef892b',149,4.19,92,182,{...leaf,life:4,spread:.93,turns:-.26}),
  rain('ffdd60 ff8836',81,2.17,89,178,{...star,life:2,turns:.25}));
festival('victory-wreath',258,1.37,glow('wreath','ffd240 ff8628',102,1.19,{...petals,depth:.69,turns:.22}),
  orbit('fff8cb ffac1f',92,.75,61,3.18,{...star,height:32,life:4}));
festival('reward-rays',284,1.22,burst('fff9be ffca33',91,109,103,2.38,{size:2.5,trail:.56,offset:5,spread:.24}),
  nova('fffadb ffb629',136,2.2,102,{delay:.3,life:2.24,trail:.18,spread:.72}));
festival('coin-shower',274,1.34,arc('fffb88 f89124',141,5.71,97,373,-183,{...leaf,offset:-72,spread:.77}),
  arc('ffeca9 ffa52e',96,2.9,86,383,-186,{...star,offset:-76,spread:.63}));
festival('ribbon-knot',222,1.19,glow('knot','ff495b ff97da',92,1.23,{...petals,depth:.95,turns:.43}));
festival('paper-streamers',271,1.43,curl('ef426a ff8ecc',48,2.7,107,-175,-1.51,{life:4,trail:.48,spread:.77}),
  curl('65eaff 368dff',44,2.5,88,-184,1.72,{life:4,spread:.62,trail:.37}));
festival('confetti-pop',325,1.07,arc('e84a69 ffe25a',126,5.81,106,371,-238,{...leaf,life:1.82,offset:-71,spread:.85}),
  arc('61fff9 8c58ff',116,4.93,100,351,-229,{...leaf,life:1.82,offset:-64,spread:.92}),
  burst('fff6b9 ff8256',133,117,125,1.78,{size:1.82,offset:-16,gravity:-96,trail:.12}));
festival('mirror-ball',209,1.11,glow('foil','f762e3 5595f9',77,1.13,{depth:1,turns:.74}),
  orbit('a8f6fb d15cff',84,-1.7,46,2.66,{...star,life:4,height:63,spread:.22}));
festival('prism-fountain',298,1.13,arc('ffa4ee ff41ae',116,2.2,82,375,-179,{trail:.31,offset:-83,spread:.49}),
  arc('9bfaff 3158e6',126,2.14,98,342,-165,{trail:.22,offset:-79,spread:.58}));
festival('magenta-sparks',261,1.26,nova('ffb6cd ff358a',219,2.8,96,{...star,life:2.34,gravity:-31,spread:.54}),
  nova('fffadc 84ccff',87,2.17,93,{delay:.29,life:1.84,trail:.32,spread:.36}));
festival('firework-flower',266,1.07,glow('chrysanthemum','ffad36 fe3771',111,1.25,{...petals,depth:.97,life:2.28,
  keys:[...fade(),...smoothKeys('scale',[0,.03],[.33,.84],[.8,1],[1,1.12])]}));
festival('golden-willow',305,1.13,nova('fff8bc ff9734',314,1.9,116,{life:2.24,offset:38,gravity:-63,trail:.47,spread:.22}),
  nova('ffe1c0 d86725',167,2.13,91,{...star,offset:35,life:2.18,gravity:-61,delay:.16,spread:.37}));
festival('triple-bloom',284,1.28,nova('ffdd90 f45846',184,1.78,106,{trail:.19,life:1.93,spread:.17,gravity:-32}),
  nova('fff6b5 60edf6',145,2.43,89,{trail:.15,life:1.61,delay:.37,offset:22,spread:.26}),
  nova('ffd4f2 e74fe2',97,3.16,64,{...star,life:1.35,delay:.72,offset:-14,spread:.21}));

const alchemy=pack('alchemy');
alchemy('bubbling-flask',212,1.58,glow('distill','c747ff 6236cb',76,1.15,{shape:'star',depth:.97,turns:.14}),
  orbit('e1a4ff 994bec',53,1.14,59,2.08,{offset:47,life:4,spread:.13,height:9,trail:.24}));
alchemy('violet-vapor',235,1.34,cloud('mist','ca99ff 533599',27,.93,{offset:-24,life:3.2,spread:.4,turns:1.32}),
  curl('ecb7ff 8d69ed',79,2.11,61,128,.89,{life:3.2,offset:-27,trail:.18,spread:.68}));
alchemy('reagent-drops',269,1.09,arc('cb84fd 5af2de',94,4.28,75,309,-153,{offset:-54,spread:.91}),
  burst('95ffff 3ccfc6',136,81,84,1.54,{delay:.55,offset:-24,trail:.12,gravity:-76}));
alchemy('transmute-seal',268,1.42,glow('triad','f2bd43 fffbb0',113,1.23,{...flatRing,depth:.52,turns:-.68}),
  orbit('ffea68 e6ae3d',96,-1.14,46,3.19,{height:28,spread:.08,...shard,life:4}));
alchemy('raw-ore',197,.85,stone('ore','d98d3b fce088',61,{spread:.84,turns:.59,life:3.04,glow:1.73,
  keys:smoothKeys('scale',[0,.1],[.19,.88],[.54,1],[.86,.66],[1,.03])}));
alchemy('gold-crystals',284,.83,spire('ffb338 ffdf89',21,17,86,137,{life:2.67,offset:-66,spread:.86}),
  burst('fff2a4 ffc91f',154,89,85,1.74,{delay:.23,gravity:-52,offset:-8,size:1.95,trail:.21}));
alchemy('molten-alloy',221,.72,glow('alloy','fe7e12 e83220',84,.95,{...petals,depth:1.11,life:3.3,turns:.48}),
  gas('ffdd80 f04819',14,42,26,53,{life:2.4,offset:-31,glow:.46}));
alchemy('slag-spray',293,.53,chip('ffb033 d62d11',61,9,132,93,{offset:-18,life:1.89,gravity:-650,turns:2.31,spread:.69,glow:2.68}),
  burst('ffe997 ff4a13',189,97,95,1.54,{offset:7,gravity:-66,trail:.13}));
alchemy('quench-steam',282,1.01,cloud('mist','e4e5eb 6c8b9c',36,.94,{life:2.43,offset:-52,spread:.67,turns:.37,linger:.4}),
  arc('bcecff ffd8ae',131,1.97,86,351,-180,{trail:.16,offset:-64,spread:.88}));
alchemy('gem-setting',232,1.17,glow('filigree','ffdb6c f89a4a',95,1.18,{...petals,shape:'star',depth:.86,turns:.41}),
  glow('compass','e6992a ffea95',62,.77,{...flatRing,offset:-30}));
alchemy('opal-heart',192,1.56,stone('opal','45ffc8 7e52e3',51,{life:4,turns:1,spread:.38,glow:1.36}),
  orbit('b8ffee 6263ff',67,-.67,56,3.67,{...star,height:76,life:4,spread:.19}));
alchemy('polish-glint',239,.93,glow('flare','bbfffb fffffa',72,1.52,{life:1.63,shape:'shard',turns:-.25,depth:1.2}),
  nova('dcfff8 52d3ff',143,2.6,91,{...star,life:1.66,delay:.19,spread:.56}));
alchemy('equal-exchange',248,1.31,glow('balance','40deff ef54b1',98,1.16,{depth:.98,turns:.54,shape:'star'}));
alchemy('twin-essence',260,1.39,curl('33e6ff 6954fb',81,2.37,84,171,1.47,{trail:.32,spread:.29,life:4}),
  curl('ff6d88 ff7fe3',76,2.7,83,-175,-1.47,{trail:.27,spread:.31,life:4}));
alchemy('catalyst',202,1.06,stone('quartz','ff97ca ff4164',41,{life:1.28,turns:.61,spread:.6,glow:1.61,
  keys:smoothKeys('scale',[0,.17],[.34,1],[.78,.92],[1,.02])}),
  nova('ffdecf ff6d96',231,2.16,78,{trigger:0,event:'end',trail:.16,spread:.61,life:1.16}));

const rhythm=pack('rhythm');
// A two-second bar at 120 BPM. Each accent is editable as a scale key.
const fourBeats=()=>smoothKeys('scale',[0,.71],[.04,1.07],[.23,.71],[.29,.96],[.48,.71],
  [.54,1.02],[.73,.71],[.79,.94],[1,.71]);
rhythm('equalizer-bars',235,1.07,glow('equalizer','62fcad 23bde6',89,1.26,{shape:'star',depth:1.1,turns:.23,life:2}));
rhythm('meter-ticks',229,.83,orbit('7fffce 0bd888',74,.57,81,5.41,{...shard,height:33,spread:.08,life:2,keys:fourBeats()}),
  orbit('b5ffff 42cbea',72,-.78,39,2.1,{height:36,trail:.37,life:2,spread:.13,offset:-36}));
rhythm('sync-sparks',268,1.09,curl('6beaff c4ff81',167,1.91,94,174,1.51,{trail:.16,spread:.92,life:2,keys:fourBeats()}),
  drift('51fdb3 3898fb',124,3.31,96,171,{...star,life:2}));
rhythm('bass-cone',250,1.11,glow('bass','fa479e 7f5bea',95,1.02,{life:2,turns:0,depth:.79,keys:[...fade(),...fourBeats()]}));
rhythm('kick-rings',258,.79,wave('ff70c7 9225ec',103,.72,{life:1.5,glow:2.4}),
  wave('bc66ff 3f9cfc',107,.93,{life:1.5,glow:1.83,delay:.5}),
  wave('fc72ee 7048fc',86,.69,{life:1,glow:1.71,delay:1}));
rhythm('sub-burst',264,1.37,nova('ff8cdc 7838f6',191,2.1,104,{trail:.24,life:1.26,spread:.52}),
  nova('82cfff 8c4cf9',163,3.3,97,{...star,life:1.22,delay:.5,spread:.44}),
  nova('ff93d9 7d4ede',104,2.21,101,{life:1,delay:1,trail:.13,spread:.34}));
rhythm('wave-trace',247,.84,glow('oscilloscope','4afae3 35aef9',99,1.06,{shape:'star',depth:1.13,life:2,turns:-.37}));
rhythm('stereo-bands',244,1.23,orbit('ff4f8f f373ff',87,-1.73,51,1.96,{height:48,offset:28,trail:.23,life:2,spread:.27}),
  orbit('63ecff 3e86ff',87,1.73,51,1.96,{height:48,offset:-28,trail:.23,life:2,spread:.27}));
rhythm('treble-dust',264,1.24,drift('8cd3ff e679fd',344,1.72,103,181,{life:2,turns:.62,spread:.76}),
  rain('b9ffff 57b5ef',57,3.64,89,173,{...star,life:2,keys:fourBeats()}));
rhythm('resonant-sand',229,1.47,glow('resonance','ffd365 f18646',94,1.08,{...petals,shape:'star',depth:.83,turns:.25,life:4}));
rhythm('bell-pulse',236,.81,wave('ffe389 ffbb39',93,.91,{life:1.46,glow:2.5}),
  glow('lens','fff7ac ffb644',63,1.23,{life:1.91,delay:.09,depth:1.27,shape:'star'}));
rhythm('chime-fall',251,.95,rain('fff8e0 ffcd6b',167,2.24,77,181,{life:2,trail:.11,spread:.68}),
  orbit('ffe4a7 ffe961',63,.97,82,2.08,{life:2,height:57,trail:.27,spread:.29,keys:fourBeats()}));
rhythm('pendulum-dial',242,1.29,glow('metronome','ef7e4b f7dc86',95,1.06,{life:4,turns:0,depth:.7}));
rhythm('tap-flash',219,.63,glow('flare','ffda94 ff6935',73,1.32,{life:.56}),
  burst('ffac4b f33963',125,78,72,.86,{trigger:0,event:'start',delay:.22,trail:.18,offset:-16,size:2.51,gravity:-49}));
rhythm('offbeat-stars',249,1.31,orbit('ff915d fa4652',86,.72,61,5.43,{...star,height:74,life:2,spread:.21,keys:fourBeats()}),
  orbit('ffe497 d043ac',53,-1.6,23,2.43,{height:51,life:2,spread:.3,trail:.45}));

// A beam keeps both endpoints in the scene. The first four entries expose
// the profiles individually. The others demonstrate aiming and layering.
const beams=pack('beams');
const ray=(name,palette,shape,size,opts)=>l(name,'beam',palette,{shape,size,radius:224,life:2,...opts});
beams('crimson-laser',264,.63,
  ray('Laser','fa092c ff5507','spark',3.2,{height:20,turns:0,spread:.25,trail:.04,glow:1.24}));
beams('helix-beam',276,.74,
  ray('Helix','084fff 29ffff','star',5.5,{height:32,turns:3,spread:.9,trail:.22}));
beams('plasma-beam',280,.88,
  ray('Plasma','8e12f8 fe47bf','mist',8,{height:12,turns:1,spread:1,trail:.18,life:2.4}));
beams('pulse-rail',265,.7,
  ray('Pulse','ffa31a ff4917','shard',6,{height:-22,turns:2,spread:.8,trail:.12,life:1.75}));
beams('orbital-lance',306,.52,
  ray('Lance','fff6bd ff740b','mist',8.6,{radius:0,height:-204,turns:-2,spread:.85,trail:.16,life:1.39,
    keys:smoothKeys('scale',[0,.14],[.12,1.31],[.26,.85],[.66,.63],[1,.06])}),
  wave('ffe4a3 ff631c',96,.47,{offset:-102,trigger:0,event:'start',delay:.16,life:1.03,glow:2.65}),
  burst('fff6c0 f7420b',164,102,92,1.3,{offset:-102,trigger:0,event:'start',delay:.16,trail:.16,gravity:-68}));
beams('crossfire-lasers',285,.76,
  ray('Magenta','ff0787 ffbacc','spark',4.5,{height:-116,spread:.5,turns:-3,trail:.13}),
  ray('Cyan','1b5bff 35fafc','spark',4.5,{delay:.14,spread:.5,turns:3,trail:.13,
    travel:{x:-107,y:-52,z:-60,toX:107,toY:52,toZ:60,lift:0}}));
beams('jade-arc',268,1.02,
  ray('Arc','0bdbc3 bcff42','star',5.2,{turns:-4,spread:.78,trail:.48,life:2.6,
    travel:{x:-104,y:30,z:-47,toX:101,toY:-32,toZ:-48,lift:99}}));
beams('prism-cannon',308,.85,
  ...[['Ruby','ff142b ff7885',0,-51],['Azure','005fff 0bfffd',-44,25],
    ['Gold','ffae04 fff452',44,25]].map(([name,palette,y,z],i)=>
    ray(name,palette,'star',3.6,{delay:.08*i,trail:.42-.08*i,spread:.67,turns:2,life:2.2-.08*i,
      travel:{x:-115,y,z,toX:99,toY:0,toZ:0,lift:-z*.45}})),
  burst('ffffee 3ebeff',98,49,54,.87,{delay:.42,trail:.14,size:1.4,
    travel:{x:99,y:0,z:0,toX:99,toY:0,toZ:0,lift:0}}));

// A sweep is a strip between the moving grip and tip. Each entry has a
// different swing path, so hue changes alone never create another part.
const blades=pack('blades');
const sweep=(name,palette,shape,turns,height,opts={})=>
  l(name,'blade',palette,{shape,turns,height,radius:98,life:1.1,trail:.44,glow:1.75,...opts});
blades('silver-fang',272,.67,
  sweep('Slash','dafdff 1474ff','spark',.65,72,{gravity:-155,spread:.91,trail:.53}));
blades('ember-cleave',290,.68,
  sweep('Cleave','fff382 fd2306','mist',-.66,-142,{size:6.1,spread:.89,gravity:45}));
blades('jade-sickle',268,.73,
  sweep('Hook','aaffcd 02be74','star',.73,46,{radius:105,trail:.59,spread:.52,gravity:122}));
blades('violet-feint',265,.66,
  sweep('Pulse','ffccf9 8b17ec','shard',-.77,-106,{size:4.1,spread:.97,gravity:108}));
blades('twin-fangs',307,.72,
  sweep('North','86e4ff 145aff','spark',.54,155,{trail:.57,offset:0}),
  sweep('South','ffdbef ff177e','star',-.53,154,{delay:.04,trail:.53,offset:-3}));
blades('gale-wheel',280,.87,
  sweep('Wheel','bffefa 148be4','star',1.27,-26,{radius:95,life:1.53,trail:.71,spread:.38,gravity:-29}),
  sweep('Echo','efffff 23ddee','mist',1.27,-26,{radius:69,delay:.12,life:1.53,trail:.56,spread:.64,size:2.4}));
blades('dusk-scythe',314,.86,
  sweep('Blade','fa95ee 5a06e7','mist',.86,-165,{radius:113,gravity:99,life:1.4,trail:.68,spread:.48,glow:2.45}),
  sweep('Rim','ffc1fe e63293','spark',.86,-165,{radius:121,gravity:99,life:1.4,trail:.54,spread:.12,size:2}));
blades('sun-combo',294,.96,
  sweep('First','ffffd0 ff5813','shard',.46,113,{size:3.5,life:1,trail:.52}),
  sweep('Second','fffbc7 ff9713','spark',-.57,-117,{delay:.31,life:1,trail:.56}),
  sweep('Third','ffe6a4 ff3412','star',.63,-3,{radius:93,delay:.56,life:.95,trail:.37}));
