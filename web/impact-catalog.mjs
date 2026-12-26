// Times are fractions of the chosen contact. Angles for the thumbnails and
// camera are radians, span and focus are in cm. The download verifier reads
// the catalog without needing to load the editor or a rendering backend.
const studies={
  'arc-furnace':{
    sample:'thunder-lance',branch:'hit',surface:'fracture',hot:'#ffde70',cold:'#ff491d',
    options:{material:'metal',path:'chain',residue:'fire',normal:[-0.18,0.06,1],distance:148,heading:22},
    portrait:{fraction:0.26,yaw:0.44,pitch:0.29,span:292,focus:17}
  },
  'frost-mirror':{
    sample:'rime-arrow',branch:'guard',surface:'shield',hot:'#c6ffff',cold:'#5595ff',
    options:{material:'water',path:'reflect',residue:'melt',normal:[-0.86,0,0.72],distance:140,heading:0},
    portrait:{fraction:0.218,yaw:0.56,pitch:0.32,span:277,focus:24}
  },
  'cinder-fan':{
    sample:'flare-seed',branch:'ground',surface:null,hot:'#ffce47',cold:'#ff361b',
    options:{material:'metal',path:'split',residue:'fire',normal:[0,0,1],distance:175,heading:-145},
    portrait:{fraction:0.326,yaw:-0.35,pitch:0.56,span:245,focus:26}
  },
  'blade-parry':{
    sample:'gale-crescent',branch:'guard',surface:'slit',hot:'#b5ffe6',cold:'#14e1a9',
    options:{material:'metal',path:'reflect',residue:'smoke',normal:[-0.84,0.5,0.4],distance:140,heading:0},
    portrait:{fraction:0.27,yaw:-0.31,pitch:0.42,span:265,focus:20}
  },
  'storm-pool':{
    sample:'tide-bell',branch:'ground',surface:'ripple',hot:'#73ffef',cold:'#328ffc',
    options:{material:'water',path:'chain',residue:'none',normal:[0,0,1],distance:124,heading:165},
    portrait:{fraction:0.38,yaw:0.25,pitch:0.53,span:259,focus:14}
  },
  'prism-burst':{
    sample:'prism-rail',branch:'hit',surface:'seal',hot:'#ff8eda',cold:'#802cff',
    options:{material:'metal',path:'split',residue:'melt',normal:[-0.85,0.22,0.65],distance:145,heading:10},
    portrait:{fraction:0.284,yaw:0.56,pitch:0.38,span:293,focus:8}
  },
  'jade-spring':{
    sample:'lotus-bloom',branch:'hit',surface:'petal',hot:'#c3ff8d',cold:'#2ae1b7',
    options:{material:'water',path:'split',residue:'melt',normal:[0.12,-0.09,1],distance:125,heading:70},
    portrait:{fraction:0.36,yaw:-0.36,pitch:0.33,span:284,focus:36}
  },
  'magma-fault':{
    sample:'fault-hammer',branch:'ground',surface:'flare',hot:'#ffb640',cold:'#dd180c',
    options:{material:'soil',path:'none',residue:'fire',normal:[0,0,1],distance:105,heading:25},
    portrait:{fraction:0.36,yaw:0.45,pitch:0.32,span:279,focus:31}
  },
  'echo-deflect':{
    sample:'echo-ring',branch:'guard',surface:'shield',hot:'#ffc29d',cold:'#fe54bd',
    options:{material:'metal',path:'reflect',residue:'none',normal:[-0.95,-0.55,0.22],distance:150,heading:0},
    portrait:{fraction:0.24,yaw:-0.21,pitch:0.29,span:249,focus:12}
  },
  'rift-storm':{
    sample:'night-rift',branch:'hit',surface:'fracture',hot:'#c189ff',cold:'#632bfb',
    options:{material:'soil',path:'chain',residue:'smoke',normal:[0.3,-0.3,1],distance:150,heading:-85},
    portrait:{fraction:0.38,yaw:-0.31,pitch:0.33,span:264,focus:20}
  }
};
export const studyIds=Object.freeze(Object.keys(studies));
export const studyInfo=id=>Object.hasOwn(studies,id)?structuredClone(studies[id]):null;
