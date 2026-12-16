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
  // Healing
  mend:light(`
    float u = abs(fract(6*a/tau+0.5)-0.5);
    float v = abs(z-0.12*sin(3*a+phase));
    float d = min(max(u-0.075,v-0.32),max(u-0.27,v-0.094));
    float k = exp(-90*abs(d)) + 0.48*exp(-79*abs(v-0.48));
    float g = 0.66*k+0.44*smoothstep(0.08,-0.04,d)+0.27*exp(-6*v);
  `),
  sap:light(`
    float stem = abs(sin(3*a+2*z+0.6*sin(phase)));
    float twig = abs(fract(3*z-0.33*stem+0.5)-0.5);
    float mask = smoothstep(0.96,0.23,stem)*smoothstep(1,0.5,abs(z));
    float k = mask*(exp(-17*stem)+0.69*exp(-34*twig));
    float g = k+mask*(0.19+0.32*pow(0.5+0.5*cos(12*z-phase*3),3));
  `),
  chalice:light(`
    float cup = abs(z+0.34*cos(7*a+0.38*sin(phase))+0.11);
    float bead = length(0.2*sin(7*a),z-0.47);
    float lip = abs(z+0.39);
    float k = exp(-74*cup)+0.8*exp(-45*bead)+0.74*exp(-113*lip);
    float g = k+0.43*exp(-8*cup)+0.38*exp(-6*lip)+0.11*r;
  `),
  suture:light(`
    float u = z+0.36*sin(2*a-phase);
    float loop = abs(u-0.093*cos(16*a+phase));
    float thread = abs(u+0.093*cos(16*a+phase));
    float k = exp(-72*loop)+0.8*exp(-86*thread);
    float g = k+0.48*exp(-4*abs(u))+0.23*exp(-21*abs(abs(u)-0.3));
  `),
  feather:light(`
    float u = abs(sin(4*a-1.7*z+0.18*sin(2*phase)));
    float v = abs(z+0.16);
    float d = abs(fract(6*z-0.7*u+t)-0.5);
    float w = smoothstep(0.84,0.24,u+0.55*v);
    float k = w*(exp(-16*u)+0.86*exp(-26*d));
    float g = k+0.38*w+0.19*exp(-9*abs(z+0.47));
  `),
  // Status effects
  toxin:light(`
    float q = 0.16*sin(phase+3*x-2*z);
    float u = abs(fract(7*a/tau+0.15*sin(5*z+phase))-0.5);
    float v = abs(fract(1.84*z+q-t)-0.5);
    float d = abs(length(u,v)-0.24-0.07*sin(phase+6*a));
    float k = 0.78*exp(-31*d);
    float g = k+0.32*exp(-8*d)+0.23*fbm(4*y+q,3*x+4*z+t);
  `),
  drowsy:light(`
    float u = sin(3*a-phase);
    float v = z+0.18*cos(3*a-phase);
    float disk = length(0.62*u,v);
    float bite = length(0.62*u-0.18,v-0.14);
    float moon = max(disk-0.39,0.38-bite);
    float k = exp(-69*abs(moon));
    float g = k+0.53*smoothstep(0.06,-0.055,moon)+0.19*exp(-3*disk);
  `),
  snare:light(`
    float u = 4*a+phase;
    float v = 3.3*z;
    float d = min(abs(sin(v+u)),abs(sin(v-u)));
    float pin = length(sin(2*v),sin(2*u));
    float k = exp(-22*d)+1.21*exp(-7*pin);
    float g = k+0.32*exp(-3*d)+0.11*r;
  `),
  refrain:light(`
    float u = abs(fract(5*a/tau-0.5)-0.5);
    float v = z+0.06*cos(phase);
    float rim = abs(length(u,v)-0.33);
    float bar = abs(v+u-0.26);
    float k = exp(-68*rim)+0.87*exp(-90*bar)*smoothstep(0.35,0.24,length(u,v));
    float g = k+0.36*exp(-12*rim)+0.34*exp(-11*bar-6*abs(v));
  `),
  haste:light(`
    float u = abs(fract(8*a/tau)-0.5);
    float v = abs(fract(1.5*z-0.67*u-2*t)-0.5);
    float w = smoothstep(0.42,0.25,u);
    float k = w*(exp(-57*v)+0.42*exp(-73*abs(v-0.15)));
    float g = k+0.44*w*exp(-5*v)+0.12*exp(-4*abs(z));
  `),
  // Movement & portals
  threshold:light(`
    float u = 5*a-1.5*z+phase;
    float v = abs(r-0.74-0.085*cos(u));
    float e = abs(r-0.87);
    float c = abs(sin(13*a-2*phase));
    float k = exp(-91*v)+exp(-120*e)+0.94*exp(-17*c-15*v);
    float g = k+0.58*exp(-10*v)+0.39*exp(-24*e);
  `),
  parallax:light(`
    float d = abs(fract(2.6*z-t+0.24*sin(3*a+phase))-0.5);
    float v = max(0,cos(8*a-2*phase+2*z));
    float k = v*exp(-28*d)+0.42*exp(-40*abs(d-0.19));
    float g = k+0.44*v*exp(-6*d)+0.1*r;
  `),
  horizonBand:light(`
    float u = 2*a-phase+0.62*sin(7*z-phase);
    float s = abs(sin(u));
    float v = abs(z-0.54*cos(u));
    float k = exp(-57*v-1.3*s)+0.6*exp(-100*abs(v-0.11));
    float g = k+0.58*exp(-8*v)+0.15*exp(-8*s);
  `),
  compassRose:light(`
    float u = abs(sin(4*a+0.23*sin(phase)));
    float d = abs(r-0.28-0.58*pow(1-u,2));
    float rim = abs(r-0.8);
    float dash = smoothstep(0.6,0.2,abs(sin(16*a-phase)));
    float k = exp(-84*d)+dash*exp(-92*rim);
    float g = k+0.45*exp(-11*d)+0.36*exp(-15*rim)+0.15*abs(z);
  `),
  unfold:light(`
    float u = abs(fract(10*a/tau-2*t)-0.5);
    float v = abs(z+0.7*cos(phase+4*a));
    float d = abs(u-0.25*v);
    float hold = smoothstep(0.92,0.34,v);
    float k = exp(-48*d)*hold+0.5*exp(-40*abs(v-0.71));
    float g = k+0.45*hold*exp(-7*d)+0.09*r;
  `),
  // Machines & signals
  encoder:light(`
    float ring = abs(z+0.45*sin(phase));
    float v = abs(fract(36*a/tau)-0.5);
    float tick = smoothstep(0.18,0.04,v)*smoothstep(0.29,0.08,ring);
    float line = min(abs(ring-0.31),abs(ring-0.37));
    float k = 0.79*tick+exp(-96*line);
    float g = k+0.47*exp(-9*ring)+0.089*r;
  `),
  wireframe:light(`
    float u = abs(sin(8*a-0.5*sin(phase)));
    float v = abs(sin(10*z));
    float scan = abs(z-0.83*cos(phase));
    float grid = min(u,v);
    float k = exp(-27*grid)*(0.45+1.2*exp(-6*scan))+exp(-72*scan);
    float g = k+0.53*exp(-9*scan)+0.16*exp(-4*grid);
  `),
  binary:light(`
    float row = floor((z+1)*9);
    float cell = 24*a/tau+0.25*row;
    float bit = noise(floor(cell)+cos(phase),row+sin(phase));
    float u = abs(fract(cell)-0.5);
    float v = abs(fract(9*z)-0.5);
    float box = max(u-0.33,v-0.29);
    float k = smoothstep(0.52,0.75,bit)*smoothstep(0.08,-0.03,box);
    float g = 1.07*k+0.29*exp(-13*abs(box))*bit+0.11*abs(z);
  `),
  ratchet:light(`
    float u = cos(14*a-phase);
    float d = abs(r-0.72-0.062*smoothstep(-0.28,0.23,u));
    float v = min(abs(r-0.57),abs(r-0.45));
    float bridge = abs(sin(7*a-0.5*phase));
    float k = exp(-108*d)+0.81*exp(-95*v)+0.72*exp(-23*bridge)*smoothstep(0.29,0.16,abs(r-0.51));
    float g = k+0.37*exp(-9*d)+0.4*exp(-16*v);
  `),
  echoScan:light(`
    float bearing = a-2*phase+0.7*z;
    float sweep = pow(0.5+0.5*cos(bearing),28);
    float d = abs(fract(3.65*r)-0.5);
    float target = length(0.36*sin(4*a),r-0.67-0.08*sin(phase));
    float k = 0.51*exp(-37*d)+sweep+1.37*exp(-63*target);
    float g = k+0.47*exp(-12*target)+0.37*sweep+0.12*abs(z);
  `),
  // Underwater
  jelly:light(`
    float wave = 0.13*cos(8*a+phase);
    float hem = abs(z+0.04+wave);
    float rib = abs(sin(6*a+0.23*sin(phase+5*z)));
    float dome = smoothstep(-0.1,0.21,z+wave);
    float k = 1.1*exp(-68*hem)+0.69*dome*exp(-18*rib);
    float g = k+0.58*exp(-12*hem)+dome*(0.14+0.3*exp(-3*rib));
  `),
  shoal:light(`
    float u = abs(fract(8*a/tau+0.38*z-t)-0.5);
    float v = abs(fract(1.51*z-0.14*sin(4*a+phase))-0.5);
    float body = length(0.74*u,2.4*v);
    float fin = abs(u-0.24-0.68*v);
    float k = smoothstep(0.17,0.04,body)+0.62*exp(-34*fin-13*v);
    float g = k+0.37*exp(-4*body)+0.16*exp(-11*abs(z));
  `),
  reefFan:light(`
    float s = 9*a+0.7*sin(4*z+phase);
    float stem = abs(sin(s));
    float vein = abs(sin(19*z-2.4*stem+0.5*cos(phase)));
    float mask = smoothstep(0.93,0.34,abs(z));
    float bud = abs(stem-0.71);
    float k = mask*(exp(-21*stem)+0.73*exp(-16*vein-5*bud));
    float g = k+0.44*mask*exp(-3*stem)+0.18*exp(-9*bud);
  `),
  nacre:light(`
    float ridge = 3*y-2*x+0.91*sin(4*z+phase);
    float grain = fbm(2.7*x+0.42*sin(phase),4*y+z+0.36*cos(phase));
    float glint = abs(sin(1.8*ridge+2.7*grain));
    float shell = abs(y+0.39*z-0.32*sin(phase));
    float k = 0.62*exp(-18*glint)+exp(-55*shell);
    float g = k+0.16+0.36*exp(-4*shell)+grain*0.19;
  `),
  swell:light(`
    float u = 1.4*cos(4*a-phase)+0.73*sin(6*x+phase+3*y);
    float v = abs(z-0.26*u);
    float mist = abs(sin(16*v+0.64*sin(12*a-phase)));
    float k = exp(-58*v)+0.9*exp(-21*mist-6*v);
    float g = k+0.56*exp(-7*v)+0.25*exp(-17*abs(v-0.23));
  `),
  // Festival & rewards
  lantern:light(`
    float rib = abs(sin(6*a+0.24*sin(3*z+phase)));
    float lid = abs(abs(z)-0.63);
    float paper = smoothstep(0.71,0.49,abs(z));
    float warm = 0.6+0.25*sin(2*phase+z)+0.12*sin(5*phase);
    float k = exp(-71*lid)+0.58*paper*exp(-20*rib);
    float g = k+0.46*paper*warm+0.28*exp(-9*lid);
  `),
  wreath:light(`
    float blade = abs(sin(7*a-1.5*z-0.26*sin(phase)));
    float border = abs(z-0.29*cos(14*a-phase));
    float cut = abs(z+0.37);
    float d = abs(r-0.76-0.18*blade);
    float k = exp(-75*d)+0.74*exp(-56*border-3*blade)+0.85*exp(-69*cut);
    float g = k+0.38*exp(-9*d)+0.26*exp(-4*border);
  `),
  knot:light(`
    float u = sin(3*a+phase+2.4*z);
    float v = cos(5*a-phase-1.8*z);
    float d = abs(0.54*u*v-z);
    float w = abs(0.54*u*v+z);
    float k = exp(-72*d)+0.68*exp(-66*w);
    float g = k+0.4*exp(-9*d)+0.32*exp(-7*w)+0.08*r;
  `),
  foil:light(`
    float u = 5*x+4*y+z+0.32*cos(phase);
    float v = 7*z-4*x+0.65*sin(phase);
    float edge = min(abs(fract(u)-0.5),abs(fract(v)-0.5));
    float spot = noise(floor(u),floor(v));
    float k = exp(-42*edge)*smoothstep(0.23,0.86,spot);
    float g = k+0.44*pow(spot,3)+0.31*exp(-9*edge);
  `),
  chrysanthemum:light(`
    float u = 0.5+0.5*cos(16*a+phase+2*z);
    float s = abs(r-0.28-0.63*sqrt(u));
    float v = abs(fract(3.4*r+0.32*z-t)-0.5);
    float k = exp(-69*s)+0.81*exp(-31*v-3*s);
    float g = k+0.46*exp(-7*s)+0.24*exp(-15*v);
  `),
  // Alchemy & crafting
  distill:light(`
    float v = 0.18*sin(3*a+phase)+0.08*cos(5*a-2*phase);
    float line = abs(z-v);
    float bubbles = abs(fract(5*a/tau+0.16*sin(7*z+phase))-0.5);
    float d = abs(length(bubbles,fract(2.4*z-2*t)-0.5)-0.17);
    float fill = smoothstep(v+0.02,v-0.09,z);
    float k = exp(-84*line)+fill*0.81*exp(-41*d);
    float g = k+0.31*exp(-7*line)+0.28*fill+0.14*r;
  `),
  triad:light(`
    float u = a+phase;
    float p = abs(fract(3*u/tau+0.5)-0.5);
    float q = abs(fract(3*u/tau)-0.5);
    float d = min(abs(r*cos(p*tau/3)-0.43),abs(r*cos(q*tau/3)-0.43));
    float rim = abs(r-0.91);
    float k = exp(-99*d)+exp(-97*rim);
    float g = k+0.4*exp(-12*d)+0.27*exp(-16*rim);
  `),
  alloy:light(`
    float grain = fbm(3*x+2*z+sin(phase),5*y+0.41*cos(phase));
    float band = abs(fract(2.7*grain+0.36*z-0.2*cos(phase))-0.5);
    float shard = abs(z-0.47*sin(3*a-phase));
    float k = 0.8*exp(-26*band)+0.91*exp(-49*shard);
    float g = k+0.38*exp(-5*band)+0.13*grain;
  `),
  filigree:light(`
    float petal = abs(fract(6*a/tau+0.08*sin(phase))-0.5);
    float v = r-0.57-0.14*cos(12*a-phase);
    float d = abs(length(petal,v)-0.27);
    float loop = abs(length(petal,v)-0.18);
    float k = exp(-67*d)+0.57*exp(-88*loop);
    float g = k+0.48*exp(-9*d)+0.21*exp(-8*abs(v));
  `),
  balance:light(`
    float u = z+0.53*cos(2*a-phase);
    float v = z-0.53*cos(2*a-phase);
    float ring = abs(r-0.86);
    float dot = length(u,v);
    float k = exp(-86*abs(u))+0.82*exp(-86*abs(v))+exp(-18*dot);
    float g = k+0.34*exp(-7*min(abs(u),abs(v)))+0.21*exp(-19*ring);
  `),
  // Rhythm & sound
  equalizer:light(`
    float channel = floor(32*a/tau);
    float u = abs(fract(32*a/tau)-0.5);
    float bar = 0.47+0.19*sin(phase*4+channel*3)+0.24*cos(phase*3-channel*0.98);
    float d = abs(z)-bar;
    float cell = abs(fract(9*z)-0.5);
    float on = smoothstep(0.47,0.28,u)*smoothstep(0.42,0.24,cell);
    float k = on*(0.51*smoothstep(0.02,-0.07,d)+exp(-35*abs(d)));
    float g = k+0.27*exp(-6*abs(d))+0.12*r;
  `),
  bass:light(`
    float u = r-0.55-0.17*cos(4*phase);
    float v = abs(fract(5*r-4*t+0.16*sin(4*a))-0.5);
    float rim = abs(r-0.87);
    float k = exp(-66*abs(u))+0.6*exp(-29*v-1.5*r)+exp(-92*rim);
    float g = k+0.44*exp(-8*abs(u))+0.32*exp(-13*rim)+0.15*abs(z);
  `),
  oscilloscope:light(`
    float c = a+phase;
    float v = sin(5*c)+0.55*sin(9*c)+0.26*sin(18*c+3*phase);
    float d = abs(z-0.34*v);
    float e = abs(z+0.31*v);
    float k = exp(-74*d)+0.55*exp(-64*e);
    float g = k+0.48*exp(-8*d)+0.24*exp(-7*e)+0.14*exp(-21*abs(z));
  `),
  resonance:light(`
    float u = 0.5+0.5*cos(3*phase);
    float p = cos(6*x)*cos(11*y)-cos(6*y)*cos(11*x);
    float q = sin(7*x+4*z)*cos(9*y)+sin(9*y)*cos(7*x-4*z);
    float d = abs(mix(p,q,u));
    float k = 0.76*exp(-34*d);
    float g = k+0.46*exp(-6*d)+0.18*exp(-21*abs(z));
  `),
  metronome:light(`
    float u = 0.84*sin(4*phase);
    float hand = abs(sin(a-u));
    float rim = abs(r-0.83);
    float mark = smoothstep(0.64,0.1,abs(sin(20*a)));
    float k = exp(-26*hand)+exp(-74*rim)+0.82*mark*exp(-23*abs(r-0.72));
    float g = k+0.42*exp(-7*hand)+0.19*exp(-14*rim);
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
  // Mineral inclusions stay attached to the rotating mesh.
  ore:`float grain=fbm(8*x-3*z,9*y+4*z);
float base=light*(0.07+0.31*grain);
float band=abs(0.68*x+0.48*z+0.44*sin(4*y)-0.52+0.62*grain);
float fleck=pow(smoothstep(0.33,0.79,noise(x*19+y*7,z*24+grain)),4);
float seam=abs(y+0.36*z+0.53*grain-0.26);
float lode=glow*(0.78*exp(-14*band)+0.57*exp(-18*seam)+0.69*fleck*exp(-4*min(band,seam)));
return vec4(base+red*lode,0.78*base+green*lode,0.63*base+blue*lode,1);`,
  opal:`float grain=fbm(3*x+2*y+z,5*z-3*y);
float vein=abs(sin(6*z+4*x+11*grain));
float fire=glow*(0.2+0.55*exp(-13*vein)+0.29*light);
float redShift=0.5+0.5*sin(13*grain+2.1*z);
float tint=0.5+0.5*cos(8*grain-4.4*x);
return vec4(fire*(0.24+0.74*redShift+0.13*red),fire*(0.23+0.79*tint+0.21*green),fire*(1.12-0.58*redShift+0.18*blue),1);`,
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
