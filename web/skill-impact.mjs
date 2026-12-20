import {defaultPose} from './pose.mjs';
import {smoothKeys} from './timing.mjs';
import * as fields from './skill-surfaces.mjs';
import {forceDefaults} from './forces.mjs';

const contact=(bounce,drag=.25)=>({...forceDefaults,ground:true,bounce,drag,friction:.42});

// The foreground stroke, silhouette and secondary movement give each hit
// its own shape. Leave the last fraction of the cue clear for dissipation.
export function impactLayers({add,style,fade,pulse,color}) {
  const {kind,colors,shape,sound,weight,pitch}=style;
  const [white,hot,cold,accent]=colors;
  const hit=(...args)=>add(2,...args);
  const pose=(rx,ry,rz)=>({...defaultPose,rx,ry,rz});
  const wave=(radius,delay,depth=.68,life=.64,turn)=>hit('wave','wave',hot,accent,life,
    {radius,glow:1.13,depth,...(turn?{pose:turn}:{})},delay);
  const spray=(count,radius,height,trail,life,delay,form='spark')=>hit('spray','nova',white,hot,life,
    {count,radius,height,trail,size:1.9,spread:.8,glow:1.13,shape:form},delay);
  const cut=(rx,ry,rz,delay,turns,angle)=>hit('skill.slice','blade',white,angle,.52,
    {shape:'star',pose:pose(rx,ry,rz),turns,radius:135,height:71,size:5.9,trail:.28,glow:1.55},delay);
  const ray=(toX,toY,toZ,at,width,tint)=>hit('skill.ray','beam',white,tint,.64,
    {travel:{x:0-toX,y:0-toY,z:0-toZ,toX,toY,toZ,lift:0},size:width,glow:1.32,spread:.46,turns:1.34,
      trail:.14,keys:fade},at);
  const shards=(n,size,at,height,tilt)=>hit('crystals','ice',white,hot,1.29,
    {pose:tilt,count:n,shape:'shard',size,height,radius:76,turns:.36,glow:.98,spread:.89},at);
  const flash=kind==='flower'||kind==='wind';
  hit('flash','shader',white,hot,flash?1.38:.76,{
    shader:color,shape,surface:flash?'petals':'shell',radius:(flash?106:77)*weight,
    glow:1.57,depth:flash?.79:.94,turns:flash?.59:.29,keys:[...fade,...pulse]},0,sound[2]);
  switch(kind) {
    case 'lightning':
      hit('bolts','bolt',white,hot,.58,{radius:136,height:189,size:2.24,count:48,spread:.94,
        trail:.39,glow:1.55});
      hit('bolts','bolt',accent,cold,.76,{radius:112,height:133,size:1.55,count:33,spread:.89,
        trail:.29,pose:pose(69,49,12),glow:1.4},.21,{voice:'electric',gain:-9,pitch:5});
      wave(152,.042,.52);spray(87,135,126,.37,.83,.018);break;
    case 'ice':
      shards(25,12,.014,124,pose(6,0,14));
      shards(13,8,.165,103,pose(127,17,-36));
      spray(99,121,124,.23,1.1,.045,'star');wave(151,.07,.35);break;
    case 'flame':
      hit('fire','fireball',white,cold,1.34,{count:19,shape:'mist',radius:72,height:94,size:46,
        spread:.9,glow:.84,turns:.73});
      hit('skill.plume','fireball',hot,cold,1.16,{count:12,shape:'mist',radius:42,height:158,size:29,
        spread:.68,glow:.71,turns:1.32},.19,{voice:'flame',gain:-6,pitch:-4});
      spray(163,122,110,.31,.93,.06);wave(175,.06,.24);break;
    case 'wind':
      cut(-18,23,-23,0,.58,hot);cut(61,-41,28,.17,-.69,accent);
      wave(158,.1,.19,.84,pose(26,-7,12));spray(60,138,59,.52,.77,.18);break;
    case 'water':
      hit('skill.drops','burst',white,hot,1.37,{count:244,radius:119,height:149,size:4.2,gravity:-152,
        spread:.74,trail:.047,glow:1.15},.055);
      hit('skill.drops','burst',hot,accent,1.26,{count:66,shape:'mist',size:11,radius:76,height:95,
        gravity:-196,glow:.59},.18,{voice:'rain',gain:-8,pitch:4});
      wave(134,.075,.24,.9);wave(157,.32,.56,1.12,pose(14,-21,0));break;
    case 'rail':
      ray(177,0,0,0,4.6,accent);ray(127,64,76,.052,2.6,hot);ray(78,-123,-64,.076,2.3,cold);
      spray(164,107,121,.3,.82,.034,'shard');
      hit('skill.shock','wave',accent,hot,.78,{pose:pose(0,90,0),radius:141,glow:1.49,depth:.25},.037);
      break;
    case 'flower':
      hit('skill.petal','shader',white,accent,1.24,{shader:fields.petal,shape:'spark',surface:'petals',
        radius:85,depth:1,glow:1.36,turns:-.49,keys:[...pulse,...fade]},.13);
      hit('skill.petal','shader',accent,cold,1.18,{shader:fields.petal,shape:'shard',surface:'petals',
        radius:67,depth:.95,glow:1.45,turns:.75,keys:[...pulse,...fade]},.26);
      spray(137,107,78,0,1.27,.16,'star');wave(126,.04,.34,1.28);break;
    case 'rock':
      hit('skill.rock','debris',white,cold,1.42,{count:52,radius:91,height:141,size:11,gravity:-344,
        spread:.94,turns:1.48,glow:1.1});
      hit('skill.dust','burst',hot,cold,1.33,{shape:'mist',count:69,radius:105,height:68,
        size:15,glow:.32,gravity:-77},.07,{voice:'impact',gain:-8,pitch});
      wave(165,.02,.22,.88);spray(87,107,67,.18,.79,.05);break;
    case 'sound':
      for(const [i,angle] of [0,57,119].entries()) {
        const at=.21*i;
        wave(141-i*9,at,.18,.96,pose(angle,35,-7));
        hit('skill.resonance','shader',i===1?white:hot,i===2?cold:accent,.84,{shape:'shard',
          shader:fields.ripple,pose:pose(i*42,angle,14),radius:83-i*12,glow:.97,depth:.36,turns:-.37,
          keys:[...fade,...pulse]},at,{voice:'sparkle',gain:-10,pitch:i*4-4});
      }
      break;
    case 'rift':
      cut(21,-14,87,.03,.83,accent);cut(-52,59,4,.24,-.56,cold);
      hit('skill.rift','shader',hot,cold,1.27,{shader:fields.slit,pose:pose(18,-27,41),shape:'shard',
        radius:109,depth:.19,glow:1.23,turns:.5,
        keys:[...fade,...smoothKeys('scale',[0,.2],[.25,1.14],[.73,.65],[1,0])]},.1);
      ray(59,41,124,.13,2.75,accent);spray(86,119,121,.32,.87,.088);
  }
  hit('flecks','burst',accent,cold,1.26,{count:116,size:1.94,shape:kind==='flower'?'star':'spark',
    radius:131,height:101,spread:.96,gravity:-158,glow:1.16},.147);
}

export function terrainLayer({add,style,fade,pulse,color}) {
  const {kind,pitch,colors:[white,hot,cold,accent]}=style;
  const mark=(name,motion,life,settings,voice,gain=-7)=>add(4,name,motion,white,hot,life,
    settings,.04,{voice,gain,pitch});
  switch(kind) {
    case 'lightning':
      mark('bolts','bolt',.52,{count:36,size:1.88,glow:1.51,radius:128,height:131,trail:.38},'electric');break;
    case 'ice':
      mark('crystals','ice',1.46,{shape:'shard',count:15,radius:87,height:111,size:14,glow:1.11},'glass');break;
    case 'flame':
      mark('fire','fireball',1.38,{shape:'mist',count:21,radius:69,height:93,size:37,glow:.84,endColor:cold},'flame');break;
    case 'rift':case 'wind':
      mark('skill.slice','blade',.76,{radius:116,height:43,turns:kind==='rift'?-.81:.71,trail:.36,size:4.3,
        pose:{...defaultPose,ry:kind==='rift'?61:12},endColor:accent},'rush');break;
    case 'rail':
      mark('skill.ray','beam',.6,{travel:{x:8,y:0,z:0,toX:38,toY:-43,toZ:182,lift:0},
        size:5,keys:fade,turns:1.92,trail:.09},'steel');break;
    case 'flower':
      mark('skill.petal','shader',1.44,{shader:color,surface:'petals',shape:'star',radius:99,depth:.71,
        keys:[...pulse,...fade],turns:.54,glow:1.46},'bloom');break;
    case 'rock':
      mark('skill.rock','debris',1.46,{radius:144,height:105,count:63,size:7.6,gravity:-298,glow:1.11},'stone');break;
    case 'sound':
      mark('skill.resonance','shader',1.29,{shader:color,shape:'shard',radius:75,depth:1.3,turns:1.3,
        glow:1.25,keys:[...fade,...pulse]},'nova');break;
    case 'water':
      mark('skill.drops','burst',1.43,{radius:135,height:97,count:206,size:4.4,glow:1.51,gravity:-171,physics:contact(.08)},'water');
  }
}

// A shared contact time, but a different secondary action on each surface.
// Keep the dust and sparks short enough for the 1.55 second ground cue.
export function groundSpray({add,style}) {
  const {kind,colors:[white,hot,cold,accent]}=style;
  const spray=(motion,lifetime,options,lag=.048)=>{
    const constrained=motion==='burst'||motion==='nova';
    const physics=constrained?{physics:contact(kind==='ice'?.51:.16,kind==='rock'?.83:.23)}:{};
    add(4,'spray',motion,hot,accent,lifetime,{...physics,...options},lag);
  };
  switch(kind) {
    case 'lightning':
      spray('nova',.78,{radius:135,height:76,count:91,size:1.45,trail:.13,glow:1.26,color:white});break;
    case 'ice':
      spray('burst',1.32,{radius:114,height:182,count:134,size:4.35,shape:'shard',gravity:-341,glow:1.57},.12);break;
    case 'flame':
      spray('burst',1.28,{radius:107,height:193,count:246,size:2.43,trail:.071,glow:1.42,gravity:-204,
        color:white,endColor:cold},.09);break;
    case 'wind':
      spray('gather',.91,{radius:134,height:166,count:107,size:1.85,turns:-1.09,trail:.23,spread:.96,glow:1.57,
        pose:{...defaultPose,rx:22,ry:-18}});break;
    case 'water':
      spray('burst',1.14,{radius:107,height:231,count:185,size:2.35,trail:.096,spread:.93,
        color:white,endColor:cold,glow:1.03,gravity:-426});break;
    case 'rail':
      spray('burst',.89,{radius:153,height:67,count:93,size:2.2,trail:.22,shape:'shard',
        gravity:-172,glow:1.28,color:white});break;
    case 'flower':
      spray('burst',1.34,{radius:122,height:165,count:112,size:5.12,shape:'star',gravity:-284,
        glow:1.85,color:accent,endColor:white},.13);break;
    case 'rock':
      spray('burst',1.3,{shape:'mist',radius:119,height:82,count:64,size:18,glow:.31,gravity:-97});break;
    case 'sound':
      spray('wave',.94,{radius:134,shape:'mist',depth:.83,count:1,glow:1.55,color:accent,endColor:cold},.156);break;
    case 'rift':
      spray('gather',1.16,{radius:108,height:145,count:77,size:1.78,turns:.82,trail:.19,spread:.94,glow:1.35,
        endColor:cold,pose:{...defaultPose,ry:-34}},.098);break;
  }
}

// Four layers per reaction keep even the longest signature within the
// 24-layer format. The shield belongs to the target. Debris, reflected
// light and the second audio transient belong to the incoming effect.
export function guardLayers({add,style,fade}) {
  const {colors:[white,hot,cold,accent],sound,pitch,kind}=style;
  const pose=(rx,ry,rz)=>({...defaultPose,rx,ry,rz});
  const shield=['flame','sound','rock'].includes(kind)?'#ffc280':'#80dfff';
  const guard=(...args)=>add(3,...args);
  const spark=(motion,settings,delay=.04)=>guard('spray',motion,white,accent,.79,
    {radius:91,height:112,count:91,size:1.65,trail:.19,glow:1.18,...settings},delay);
  const reply=(name,motion,n,options,voice,delay=.07)=>guard(name,motion,white,cold,n,
    options,delay,{voice,gain:-7,pitch:Math.min(12,pitch+3),pan:-.33});
  guard('skill.shield','shader','#f5fcff',shield,.86,{shape:'shard',depth:.38,shader:fields.shield,
    radius:72,glow:.77,keys:[...fade,...smoothKeys('scale',[0,.46],[.21,1],[1,1.12])]},0,sound[3]);
  guard('wave','wave',accent,hot,.43,{radius:107,depth:.29,shape:'mist',glow:.84,
    pose:pose(0,69,1)},.015);
  switch(kind) {
    case 'lightning':
      spark('nova',{height:152,trail:.39});
      reply('bolts','bolt',.73,{radius:104,height:194,size:2.15,count:41,spread:.53,
        trail:.35,pose:pose(-19,-59,3),glow:1.74},'electric',.026);break;
    case 'ice':
      spark('nova',{shape:'shard',trail:0,size:4,count:175});
      reply('crystals','ice',.91,{radius:97,height:135,size:9,count:15,spread:.68,
        shape:'shard',pose:pose(16,-78,-10),glow:1.4},'ice');break;
    case 'flame':
      spark('burst',{radius:122,trail:.17,gravity:-182,count:132});
      reply('fire','fireball',.87,{shape:'mist',radius:59,height:129,count:18,size:36,
        color:hot,pose:pose(3,-49,0),glow:.78},'embers');break;
    case 'wind':
      spark('gather',{height:76,turns:-.71,shape:'spark',count:37,trail:.31,pose:pose(19,31,1)});
      reply('skill.slice','blade',.72,{radius:126,height:71,size:6.5,trail:.34,turns:-.6,
        pose:pose(47,7,-38),glow:1.58},'rush');break;
    case 'water':
      spark('burst',{size:4.4,trail:.07,count:216,gravity:-288,height:152});
      reply('skill.drops','burst',.87,{shape:'mist',radius:46,height:132,count:68,size:13,
        pose:pose(0,-67,9),glow:.46},'water');break;
    case 'rail':
      spark('nova',{shape:'shard',trail:.43,count:105});
      reply('skill.return','beam',.53,{travel:{x:0,y:0,z:0,toX:-174,toY:45,toZ:103,lift:0},
        shape:'star',size:4.31,glow:1.7,spread:.62,turns:3.5,trail:.16,keys:fade},'steel',.03);break;
    case 'flower':
      spark('burst',{shape:'star',trail:0,count:75,size:6,radius:125,height:129,gravity:-185});
      reply('skill.petal','shader',.87,{shader:fields.petal,surface:'petals',shape:'spark',
        endColor:accent,radius:104,depth:.69,keys:fade,turns:-.72,glow:1.52},'leaves');break;
    case 'rock':
      spark('burst',{shape:'mist',trail:0,size:14,glow:.25});
      reply('skill.rock','debris',.93,{count:54,height:104,size:10,gravity:-242,
        pose:pose(0,-39,0),radius:123,turns:-1.11,glow:1.19},'stone',.025);break;
    case 'sound':
      spark('wave',{count:1,radius:167,pose:pose(-26,28,16),depth:.28,trail:0,glow:1.68});
      reply('skill.resonance','shader',.86,{shader:fields.ripple,shape:'shard',color:hot,endColor:accent,
        pose:pose(51,18,3),radius:122,depth:.36,keys:[...fade,...smoothKeys('scale',[0,.29],[1,1.26])],
        turns:-.4,glow:1.42},'bloom',.13);break;
    case 'rift':
      spark('gather',{turns:-1.28,trail:.31,count:83,height:177,glow:1.32});
      reply('skill.rift','shader',.9,{shader:fields.slit,color:hot,shape:'shard',radius:133,turns:-.45,
        depth:.19,pose:pose(-7,-39,47),glow:1.91,keys:fade},'swirl');break;
  }
}
