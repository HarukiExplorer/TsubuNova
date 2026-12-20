// Travel, launch character and impact geometry are authored separately.
// Distances are cm and all times are seconds. The project stores the actual
// editable layers, so it never depends on this catalog after creation.
export const styles={
  'thunder-lance':{
    seed:80532,colors:['#f3ffff','#47e8ff','#6859ff','#ffb5ff'],
    time:1.1,flight:.34,arc:13,reach:286,weight:.88,shape:'shard',field:'fracture',
    sound:['charge','electric','thunder','steel','explosion','swirl'],pitch:1,kind:'lightning'
  },
  'rime-arrow':{
    seed:77209,colors:['#eaffff','#65cfff','#4773f6','#8effee'],
    time:.88,flight:.59,arc:42,reach:264,weight:.84,shape:'star',field:'crystal',
    sound:['sparkle','flight','ice','glass','stone','wind'],pitch:3,kind:'ice'
  },
  'flare-seed':{
    seed:49883,colors:['#fff6b9','#ff8726','#ee273a','#ffcd5e'],
    time:1.42,flight:.76,arc:68,reach:249,weight:1.19,shape:'spark',field:'flare',
    sound:['embers','flame','fireball','impact','explosion','embers'],pitch:-3,kind:'flame'
  },
  'gale-crescent':{
    seed:35243,colors:['#ebffe6','#77ffb8','#218d99','#ebf999'],
    time:.64,flight:.42,arc:9,reach:296,weight:.91,shape:'star',field:'slit',
    sound:['leaves','rush','wind','steel','wood','leaves'],pitch:4,kind:'wind'
  },
  'tide-bell':{
    seed:74254,colors:['#dcfff6','#21d3f1','#2657ee','#73ffcd'],
    time:1.19,flight:1.04,arc:95,reach:241,weight:1.04,shape:'spark',field:'ripple',
    sound:['water','wind','water','glass','rain','sparkle'],pitch:-2,kind:'water'
  },
  'prism-rail':{
    seed:63889,colors:['#fff6fd','#ff69af','#665aff','#46eaff'],
    time:1.46,flight:.23,arc:0,reach:314,weight:.79,shape:'shard',field:'crystal',
    sound:['electric','steel','glass','electric','impact','flight'],pitch:5,kind:'rail'
  },
  'lotus-bloom':{
    seed:35849,colors:['#fff8d8','#26ed93','#067cbe','#ffa1ce'],
    time:1.65,flight:.93,arc:76,reach:224,weight:1,shape:'star',field:'petal',
    sound:['bloom','leaves','bloom','wood','leaves','sparkle'],pitch:2,kind:'flower'
  },
  'fault-hammer':{
    seed:13032,colors:['#fff3c2','#ff9834','#ac4621','#fdd187'],
    time:1.78,flight:.91,arc:110,reach:230,weight:1.18,shape:'star',field:'fracture',
    sound:['stone','swirl','stone','steel','explosion','wood'],pitch:-6,kind:'rock'
  },
  'echo-ring':{
    seed:90144,colors:['#ffffdf','#ffca45','#fc5584','#b38dff'],
    time:1.28,flight:.7,arc:4,reach:283,weight:1,shape:'shard',field:'ripple',
    sound:['orbit','charge','nova','sparkle','impact','bloom'],pitch:-1,kind:'sound'
  },
  'night-rift':{
    seed:12749,colors:['#f8e5ff','#cc5fff','#522deb','#ff5b98'],
    time:1.06,flight:.31,arc:27,reach:250,weight:1.04,shape:'spark',field:'slit',
    sound:['swirl','rush','electric','glass','thunder','orbit'],pitch:-5,kind:'rift'
  }
};

// Aperture, sphere height, turns, trail duration, angular spread, lattice.
export const charges={
  lightning:[89,106, .49,.13,.9,'fracture'],
  ice:      [74, 86,-.25,  0,.7,'crystal'],
  flame:    [91, 62,1.36,.22,.9,'flare'],
  wind:     [98, 41,-1.8,.29,.6,'slit'],
  water:    [86, 73, .55,.11,.96,'ripple'],
  rail:     [77, 93, .06,.13,1,'seal'],
  flower:   [88, 51,-.68,  0,.8,'petal'],
  rock:     [73, 91, .21,  0,.93,'fracture'],
  sound:    [97, 30, 1.1,.24,.51,'ripple'],
  rift:     [76,112,-.83,.31,.87,'slit']
};


// Tail and spray. Width, length along the flight, angular spread,
// number of strands and the silhouette of falling fragments.
export const wakes={
  lightning:[2.18,.85,.21,19,2.2,.71,'spark'],
  ice:      [2.24,.57,.31,19,4.4,.85,'shard'],
  flame:    [4.8,.61,.61,25,9,.7,'mist'],
  wind:     [2.58,.86,.82,12,2.15,.8,'star'],
  water:    [2.88,.44,.45,26,3.8,.99,'spark'],
  rail:     [2.42,.97,.019,19,1.36,.21,'shard'],
  flower:   [2.75,.55,.66,19,5.9,.92,'star'],
  rock:     [4.63,.31,.88,15,7.27,.71,'shard'],
  sound:    [1.88,.77,.13,19,3.45,.71,'star'],
  rift:     [3.4,.32,.74,11,2.75,.91,'spark']
};
