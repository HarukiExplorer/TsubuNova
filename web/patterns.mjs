// Hand-authored scalar materials for curved surfaces. They go through the
// same bounded compiler as a material edited in the browser or via MCP.
function light(body) {
  return 'float phase = tau*t;\n'+body.trim()+
    '\nreturn vec4(red*g+0.38*k,green*g+0.52*k,blue*g+0.68*k,0);';
}

export const patterns={
  // Three heated filaments wrap a closed, vertical shell. Drive noise along
  // the filaments, keeping the longitude seam and both poles continuous.
  corona:`float spin = tau*t;
float u = a-2*spin-3.9*z+0.36*sin(4*z-spin);
float v = cos(u)*3+z;
float w = sin(u)*3-z;
float n = fbm(v+2*sin(spin),w+z*4+cos(spin));
float thread = 3*u+2.3*n+0.22*sin(5*u-2*z+spin);
float pinch = 0.5+0.5*cos(6.4*z+2*spin+3*n);
float line = abs(sin(0.5*thread));
float veil = exp(-3.2*line)*(0.6+0.4*pinch);
float core = exp(-34*line)+0.46*exp(-17*abs(line-0.3*pinch));
float grain = noise(14*cos(u)+5*z,14*sin(u)-3*n+z);
float braid = 0.5+0.5*cos(thread*12+8*n+2*grain);
float gain = smoothstep(0.35,0.92,r)*(0.29+0.84*n);
float fire = gain*(core*(0.7+1.2*grain)+veil*(0.48*braid+0.47*n));
return vec4(red*fire+0.19*gain*veil,green*fire+0.24*core*gain,blue*fire+0.11*core*gain,0);`,
  photosphere:`float phase = tau*t;
float n = fbm(3.2*x+2*z+sin(phase),3.2*y+z+cos(phase));
float f = fbm(8*x-4*z+1.4*n,8*y+2*z-1.4*n);
float seam = abs(n+0.32*f-0.68);
float lace = exp(-80*seam)+0.33*exp(-20*seam);
float heat = 0.08+0.7*n*f+0.49*lace;
float rim = exp(-29*abs(z));
return vec4(red*heat+0.64*rim,green*heat+0.45*lace,blue*heat+0.13*lace,0);`,
  // The six ridges bifurcate near the tips. A delayed second ring catches
  // the light through the receding spray of ice.
  frostStar:`float turn = tau*t;
float u = a+0.11*sin(turn+3*z);
float tooth = abs(sin(3*u));
float d = r*(0.075+tooth);
float branch = abs(fract((r-tooth*0.48)*6.0+0.2)-0.5);
float ribs = exp(-12*branch)*smoothstep(0.43,0.04,tooth);
float tips = smoothstep(1,0.46,r+0.28*tooth);
float shaft = exp(-49*tooth)+0.7*exp(-130*abs(d-0.074));
float halo = exp(-48*abs(r-0.66-0.045*cos(6*u)));
float grit = noise(19*x+3*z,19*y-0.25*turn);
float line = tips*(shaft+0.95*ribs)*(0.43+0.87*grit);
float g = line+0.25*halo+0.42*exp(-9*d)*tips;
return vec4(red*g+0.3*line,green*g+0.38*line,blue*g+0.46*halo,0);`,
  // A loose stream of silk follows the petals, with irregular gold edges.
  silk:`float phase = tau*t;
float u = a+2.4*z-phase;
float n = fbm(cos(u)*2.5+z,sin(u)*2.5+0.46*sin(phase));
float f = z-0.36*sin(2*u+1.23*n)-0.11*sin(4*u+phase);
float d = abs(f);
float tail = 0.5+0.5*cos(u+2*n);
float thread = exp(-175*d)+0.48*exp(-108*abs(f+0.073*tail));
float g = smoothstep(0.15,0.68,r)*(0.17+0.83*tail)*n;
float light1 = g*(1.36*thread+0.38*exp(-10*d)+0.18*exp(-31*abs(f-0.13*n)));
return vec4(light1*red+0.21*thread*g,light1*green+0.16*thread*g,light1*blue,0);`,
  seal:`float phase = tau*t;
float angle = a+phase;
float u = 0.5+0.5*cos(9*angle);
float wave = 0.63+0.123*cos(5*angle+2*z);
float star = abs(r-wave);
float inner = abs(r-0.43-0.085*cos(9*angle+phase));
float concentric = exp(-151*abs(r-0.81))+0.45*exp(-174*abs(r-0.93));
float glyph = abs(fract(18*angle/pi)-0.5);
float height1 = abs(r-0.87);
float ticks = smoothstep(0.03+0.024*u,0.009,height1)*exp(-19*glyph);
float diamond = exp(-116*abs(height1+0.052*glyph-0.021))*u;
float net = exp(-118*star)+0.68*exp(-111*inner);
float glow1 = 0.23*exp(-16*star)+0.13*exp(-27*abs(r-0.84));
float g = net+0.71*concentric+ticks+0.65*diamond+glow1;
return vec4(red*g+0.55*ticks,green*g+0.3*net+0.66*ticks,blue*g+0.42*net,0);`,
  fold:`float phase = tau*t;
float u = a+phase+0.62*z;
float noise1 = fbm(3*x-2*z+sin(phase),3*y+cos(phase));
float v = z-0.4*sin(3*u+noise1+phase);
float seam = abs(v);
float knots = 0.5+0.5*cos(12*u-4*noise1);
float twin = abs(z+0.43*sin(3*u+noise1+phase-0.43));
float ribbon = exp(-72*seam)+0.55*exp(-111*twin);
float filaments = 0.5+0.5*cos(105*v+6*noise1);
float dust = smoothstep(0.82,0.99,noise(52*x+17*z,52*y+9*z));
float mist = (0.38*filaments+0.46*knots+0.24)*noise1*exp(-6*seam);
float edge = 0.28*exp(-49*abs(z))+0.24*dust;
float g = (ribbon*(0.44+0.75*knots)+mist+edge)*smoothstep(0.38,0.85,r);
return vec4(red*g+0.14*ribbon,green*g+0.27*ribbon*knots,blue*g+0.31*mist,0);`,
  clinker:`float phase = tau*t;
float grain = fbm(2*x+sin(phase)*0.14,2*y+0.13*cos(phase));
float base = fbm(4*x+grain,4*y-grain);
float ash = noise(24*x+0.6*base,24*y-0.5*grain);
float crack = abs(base+0.084*ash-0.52);
float heat = smoothstep(0.94,0.3,r)*(0.46+0.31*sin(phase*2+4*x+3*y)+0.58*grain);
float glow1 = heat*(exp(-129*crack)+0.26*exp(-23*crack)+0.093*grain);
float cell = glow1*(0.48+0.86*ash);
return vec4(red*cell,green*cell*(0.45+0.8*glow1),blue*cell,0);`,
  drape:`float phase = tau*t;
float u = cos(2*a+1.1*z-phase);
float v = sin(2*a+1.1*z-phase);
float n = fbm(1.7*u+z+sin(phase),1.7*v-2*z+cos(phase));
float curl = fbm(3*u-2.6*n+z,3*v+1.9*n-4*z);
float g = smoothstep(0.12,0.9,r)*smoothstep(0.38,0.86,n);
float streak = exp(-25*abs(curl-0.49));
float e = g*(0.7*curl+0.21*streak+0.14*n);
return vec4(red*e,green*e,blue*e,0);`,
  calyx:`float phase = tau*t;
float u = a+0.55*z+0.07*sin(5*r-phase);
float lobe = 0.5+0.5*cos(7*u+phase);
float blade = 0.22+0.66*pow(lobe,0.63);
float d = r-blade;
float f = fbm(3*x+z+cos(phase),3*y+z+sin(phase));
float ribs = 0.5+0.5*cos(82*d+11*f-2*phase);
float line = exp(-103*abs(d));
float gilt = exp(-139*abs(d+0.045))*(0.38+0.62*ribs);
float body = smoothstep(0.07,-0.31,d)*(0.2+0.38*ribs+0.45*f);
float vein = exp(-92*abs(sin(3.5*u+0.5*phase)))*smoothstep(0.85,0.52,r);
float g = (0.98*line+0.31*body+0.24*vein+0.25*exp(-20*abs(d)))*smoothstep(0.09,0.33,r)*smoothstep(1,0.88,r);
return vec4(red*g+gilt,green*g+0.77*gilt,blue*g+0.39*gilt,0);`,
  compass:light(`
    float u = a+phase;
    float star = max(abs(sin(u*4)),0.05);
    float d = r-0.35-0.47*pow(1-star,3);
    float edge = exp(-90*abs(d));
    float ring = exp(-95*abs(r-0.74))+exp(-110*abs(r-0.86));
    float marks = exp(-65*abs(fract(24*u/pi)-0.5))*smoothstep(0.12,0,abs(r-0.8));
    float k = edge+ring+marks;
    float g = k+0.46*exp(-15*abs(d))+0.38*exp(-9*abs(r-0.77))+0.16*abs(z);
  `),
  runes:light(`
    float c = a*3.82+phase;
    float x1 = abs(fract(c)-0.5);
    float bar = abs(r-0.73)+0.09*x1;
    float mesh = abs(0.065*sin(7*c)+0.24*x1+r-0.82);
    float cut = smoothstep(0.49,0.31,x1);
    float k = cut*(exp(-107*bar)+exp(-96*mesh))+exp(-120*abs(r-0.59));
    float g = k+0.58*exp(-12*abs(r-0.74))+0.27*abs(sin(15*z-2*phase));
  `),
  weave:light(`
    float f = 0.38*sin(a*3+phase)+0.19*cos(a*6-phase*2);
    float d = abs(z-f);
    float s = abs(y+0.36*cos(4*x+phase));
    float k = exp(-94*d)+exp(-82*s);
    float g = k+0.46*exp(-9*d)+0.25*exp(-9*s)+0.42*exp(-40*abs(d-0.09));
  `),
  lotus:light(`
    float p = 0.5+0.5*cos(8*a+0.4*sin(phase)+3*z);
    float u = r-0.34-0.5*sqrt(p);
    float v = r-0.42+0.25*p;
    float k = (exp(-67*abs(u))+exp(-80*abs(v)))*smoothstep(1,0.83,r);
    float g = k+0.56*exp(-8*abs(u))+0.6*exp(-11*abs(v))+0.54*exp(-9*r);
  `),
  ripples:light(`
    float q = r*3.25+0.07*sin(5*a+phase)+0.21*z;
    float f = abs(fract(q-t*2)-0.5);
    float k = exp(-31*f)*smoothstep(0.99,0.63,r);
    float g = k+0.4*exp(-6*f)+0.18*abs(z);
  `),
  aurora:light(`
    float drape = y-0.42*sin(x*3+phase+z)-0.2*z;
    float stria = fbm(x*15+phase,1.4*y+z);
    float beams = pow(stria,3)*smoothstep(-0.32,0.03,drape)*smoothstep(0.76,0.06,drape);
    float k = 0.52*exp(-48*abs(drape));
    float g = (k+4*beams+0.46*exp(-11*abs(drape)))*smoothstep(1,0.74,r);
  `),
  circuit:light(`
    float lat = atan2(z,max(0.001,r));
    float lines = abs(fract(3.1*lat+0.14*sin(5*a+phase))-0.5);
    float mer = abs(sin(8*a+phase+z));
    float k = exp(-42*lines)*exp(-9*mer)*2;
    float g = k+0.48*exp(-40*lines)+0.93*exp(-25*mer)+0.09;
  `),
  spiral:light(`
    float q = 2*a+12*r-phase*2+0.4*sin(phase+z*6);
    float arms = abs(sin(q));
    float knots = pow(fbm(22*x+2*z,21*y+phase),3);
    float k = 0.47*exp(-36*arms)+3*knots*exp(-4*arms);
    float g = k+0.42*exp(-3*arms)+0.39*exp(-12*r);
  `),
  plasma:light(`
    float n = fbm(3.2*x+1.5*z+cos(phase),3.4*y+2.6*z+sin(phase));
    float v = fbm(10*x+6*y+n,7*z-8*y+n);
    float d = abs(n-0.56+0.1*v);
    float k = exp(-140*d);
    float g = k+0.9*exp(-25*d)+0.4*v*v;
  `),
  lace:light(`
    float p = r+0.11*sin(12*a+2*z)+0.06*sin(24*a-phase);
    float s = abs(sin(13*p+phase));
    float k = exp(-23*s)*smoothstep(0.03,0.43,r)*smoothstep(1,0.76,r);
    float g = k+0.43*exp(-6*s)*smoothstep(1,0.6,r)+0.17*abs(z);
  `),
  hex:light(`
    float u = x*4.6+z+0.37*cos(phase);
    float v = y*4.6-z+0.28*sin(phase);
    float px = abs(fract(u)-0.5);
    float py = abs(fract(v/1.732)-0.5)*1.732;
    float p = max(px,0.5*px+0.866*py);
    float q = max(0.5-px,0.5*(0.5-px)+0.866*(0.866-py));
    float d = abs(min(p,q)-0.48);
    float k = exp(-64*d);
    float g = k+0.26*exp(-17*d)+0.18*abs(sin(3*y+phase+2*z));
  `),
  penumbra:light(`
    float h = 0.54+0.28*sin(phase);
    float edge = abs(r-h+0.11*z);
    float rim = 0.22+0.78*abs(sin(7*a+phase+2*z));
    float k = rim*exp(-95*edge);
    float g = k+0.43*exp(-16*edge)+0.25*rim*exp(-3*edge);
  `),
  caustic:light(`
    float w = 2.35*sin(3*x+2*z+phase)+1.57*sin(4*y+z-phase);
    float q = cos(7*x+3*y+phase+w)+cos(8*y+4*z-phase)+cos(6*z+4*x+w);
    float h = abs(q-0.38);
    float k = 0.86*exp(-23*h);
    float g = k+0.38*exp(-5*h)+0.11+0.12*abs(y*z);
  `),
  snow:light(`
    float w = abs(fract(3*a/pi+0.07*sin(phase))-0.5);
    float twig = abs(r-0.43-0.76*w+0.05*z);
    float bud = abs(r-0.65-0.8*w-0.04*z);
    float k = exp(-70*w)+smoothstep(0.28,0.13,w)*(exp(-84*twig)+exp(-96*bud));
    float g = k+0.36*exp(-16*w)+0.26*exp(-15*twig)+0.21*exp(-12*bud);
  `),
  starfield:light(`
    float u = x*13+z*4+cos(phase);
    float v = y*13+z*7+sin(phase);
    float d = length(fract(u)-0.5,fract(v)-0.5);
    float b = noise(floor(u)*4,floor(v)*4);
    float k = 3.2*pow(b,3)*exp(-17*d);
    float g = k+0.32*pow(b,2)*exp(-3*d)+0.03;
  `),
  leaf:light(`
    float u = abs(fract(2.55*a+0.04*sin(phase)+0.23*z)-0.5);
    float v = abs(0.38*sin(3.3*r)-u);
    float h = abs(sin(20*r+7*u+2*z));
    float stem = exp(-51*u);
    float k = (0.67*stem+0.61*exp(-58*v))*smoothstep(1,0.86,r);
    float g = k+(0.21+0.43*exp(-11*h))*smoothstep(1,0.56,r);
  `),
  smoke:light(`
    float f = fbm(3.3*x+2*z+0.58*sin(phase),4*y-z-1.6*t);
    float n = fbm(7*x+4*z+f,5*y+2*z-2.7*t+f);
    float k = 0.27*pow(n,3);
    float g = k+pow(f,3)*(0.4+0.7*n)+0.17*exp(-32*abs(n-0.46));
  `),
  flare:light(`
    float u = abs(sin(a*4+0.12*sin(phase)+z));
    float b = abs(sin(a*12+2*z+phase));
    float k = (exp(-34*u)*1.25+0.5*exp(-21*b))*smoothstep(1,0.11,r);
    float g = k+exp(-4*r)+0.33*exp(-13*abs(y+z*0.1));
  `),
  lens:light(`
    float u = abs(r-0.68+0.13*cos(a*2+phase)+0.08*z);
    float line = abs(y+0.3*z-0.15*sin(phase));
    float k = exp(-130*u)+1.6*exp(-100*line);
    float g = k+0.31*exp(-17*u)+0.33*exp(-17*line);
  `),
  flames:light(`
    float hot = fbm(4*x+3*z+phase,3*y-4*t);
    float d = abs(x+0.15*sin(6*y-2*phase)+0.15*z);
    float fire = hot+0.38-1.1*d-0.38*y;
    float k = 0.84*exp(-19*abs(fire-0.46))*smoothstep(1,0.7,r);
    float g = k+0.85*smoothstep(0.02,0.82,fire)*smoothstep(1,0.63,r);
  `),
  currents:light(`
    float u = y+0.22*sin(4*x+3*z+phase);
    float w = 2*fbm(x*2+3*z+sin(phase),u*4);
    float q = abs(sin(u*10+w+phase));
    float k = 0.77*exp(-27*q);
    float g = k+0.28*exp(-7*q)+0.12*abs(z);
  `),
  turbine:light(`
    float v = abs(fract(a*1.91-0.44*r+0.23*z+t)-0.5);
    float d = abs(v-0.17-0.09*sin(phase+4*r));
    float k = exp(-54*d)*smoothstep(0.96,0.37,r);
    float g = k+0.37*exp(-10*d)+0.18*exp(-4*v);
  `),
  helix:light(`
    float u = a+phase*2+4*z;
    float v = abs(sin(u));
    float d = abs(sin(19*z-phase));
    float k = exp(-50*v)+0.7*exp(-25*d)*exp(-2*v);
    float g = k+0.44*exp(-7*v)+0.06;
  `),
  pulse:light(`
    float ring = abs(z-0.68*sin(phase+0.44*x));
    float line = min(abs(x+0.54*cos(phase)),abs(y+0.3*sin(phase)));
    float k = exp(-70*ring)*exp(-0.8*line)+0.71*exp(-90*line);
    float g = k+0.53*exp(-9*ring)+0.27*exp(-19*line);
  `),
  storm:light(`
    float a1 = fbm(x*4+cos(phase),y*4+z*2+sin(phase));
    float branch = noise(11*x-4*y+2*a1,13*z+a1+3*t);
    float d = abs(y+0.46*z+0.78*a1-0.35+0.22*branch);
    float k = (0.92+1.6*abs(sin(7*phase)))*exp(-130*d);
    float g = k+0.82*exp(-20*d)+0.14*a1;
  `)
};

export const stonePatterns={
  // Keep both fracture fields attached to the rock. Only their heat changes.
  magma:`float ridge=fbm(6*x-3*y+2*z,5*y-4*z);
float grain=fbm(24*x+15*y-4*z,18*z-11*y+ridge);
float q=0.35*(ridge-0.5)+0.075*(grain-0.5);
float u=fbm(1.4*x-2*y+q,2*z+0.65*x);
float v=fbm(1.8*x+1.1*z,2*y-z+q);
float vein=abs(u-0.5+q);
float split=abs(v-0.5-0.56*q);
float d=min(vein,split+0.16*abs(u-0.5));
float heat=glow*(0.32+1.2*pow(sin(pi*t),2))*(0.44+0.86*ridge);
float rim=heat*(0.39*exp(-23*d)+1.16*exp(-106*d));
float core=heat*exp(-177*d);
float stone=light*(0.05+0.28*grain*grain+0.17*ridge)*smoothstep(0,0.04,d);
return vec4(stone+red*rim+0.45*core,0.9*stone+0.68*green*rim+0.6*core,0.93*stone+0.39*blue*rim+0.24*core,1);`,
  strata:`float n=fbm(6*x+2*z,4*y-z);
float line=abs(sin(z*15+n*6+y*2));
float rim=glow*exp(-17*line);
float dust=light*(0.09+0.43*n*n);
return vec4(dust+red*rim,0.86*dust+green*rim,0.74*dust+blue*rim,1);`,
  quartz:`float h=abs(fract(3*x+2*z)-0.5);
float v=abs(fract(4*y-2*z+x)-0.5);
float ice=0.18*light+glow*(0.24*fbm(7*x+3*z,7*y)+0.77*exp(-35*min(h,v)));
return vec4(red*ice+0.06*light,green*ice+0.09*light,blue*ice+0.16*light,1);`,
  spots:`float n=fbm(4*x+7*z,6*y-2*x);
float crust=light*(0.17+0.24*n);
float spot=glow*smoothstep(0.52,0.72,n);
return vec4(0.7*crust+red*spot,crust+green*spot,0.8*crust+blue*spot,1);`,
  fault:`float q=fbm(2*x-7*y,4*z+3*y);
float n=fbm(21*y+q,18*x-3*z);
float rift=glow*exp(-47*abs(z+q-0.5+0.11*n));
float base=light*(0.05+0.43*n*n);
return vec4(base+red*rift,base+green*rift,base+blue*rift,1);`
};
