// Every field is evaluated on a closed, lit volume or a folded petal
// surface. A small shared set keeps a full ten-skill library below 32 slots.
export const seal=`float v = 2*z+.4*sin(5*a+tau*t);
float cuts = .18+.82*smoothstep(.18,.35,abs(sin(6*a+tau*t)));
float arc = exp(-18*abs(v))*cuts;
float band = exp(-22*abs(abs(z)-.36-.09*cos(8*a-tau*t)));
float ring = pow(1-facing,3);
float k = (.026+.3*ring+.42*band+1.03*arc)*(.83+.17*cos(2*tau*t));
return vec4(red*k,green*k,blue*k,0);`;
export const shield=`float turn = 6*a+.41*sin(7*z-tau*t);
float d = abs(fract(3*z+.1*cos(turn)+.1*t)-.5);
float mesh = exp(-36*d)+exp(-15*abs(cos(turn)))*.62;
float edge = pow(1-facing,3);
float flash = exp(-23*abs(z+1.14-2.5*t));
float k = .012+.52*edge+.26*mesh+.84*flash;
return vec4(red*k,green*k,blue*k,.08*edge);`;
export const fracture=`float cell = 2*abs(noise(x*5+2*z+.3*t,y*5-2*z-t)-.5);
float seams = exp(-26*cell);
float axis = exp(-27*abs(z-.2*sin(5*a+4*t)-.24*cell));
float k = .021+.27*pow(1-facing,3)+.87*seams*seams+.83*axis;
return vec4(red*k,green*k,blue*k,0);`;
export const flare=`float billow = fbm(3*x-1.2*t+3*z,3*y+2*t-2*z);
float h = .6*billow+.25*cos(4*a+5*z-8*t);
float k = .042+.73*exp(-20*abs(h-.25-t*.17))+.5*exp(-30*abs(z+h-.31))+.16*(1-facing);
return vec4(red*k,green*k,blue*k,0);`;
export const petal=`float rays = .5+.5*cos(9*a+2*z+4*t);
float mid = .19+.39*rays+.07*cos(19*a);
float ribs = exp(-31*abs(r-mid))+.5*pow(rays,7);
float rim = 1-smoothstep(.63,1,r);
float k = rim*(.1+.58*ribs+.51*pow(1-facing,3)+.29*exp(-22*r));
return vec4(red*k,green*k,blue*k,0);`;
export const ripple=`float swell = sin(8*z+2*a+6*t)*.045+.12*sin(4*a-3*t);
float edge = 1-facing;
float k = .022+.56*edge*edge+.49*exp(-28*abs(z+swell))+.39*exp(-22*abs(abs(z)-.3+swell));
return vec4(red*k,green*k,blue*k,.08*edge);`;
export const crystal=`float facets = abs(sin(3*a+2*z-2*t));
float vein = sin(12*z-7*t)+.6*cos(6*a);
float k = .04+.14*facets+.72*pow(1-facing,4)+.37*exp(-7*abs(vein))+.6*pow(1-facets,8);
return vec4(red*k,green*k,blue*k,.1);`;
export const slit=`float rail = exp(-34*abs(z-.12*cos(3*a+t*3)));
float streak = exp(-24*abs(x+.2*z+.08*sin(6*y-9*t)));
float arc = pow(1-facing,5);
float k = .024+.98*rail+.4*streak+.65*arc;
return vec4(red*k,green*k,blue*k,.21);`;

// Traveling shells. X is the launch axis, with a pulsed seam along the
// shaft. The looser plasma filaments mark the spear and the opposing
// facets and notches form the arrowhead.
export const spear=`float jitter = .21*(noise(9*x+3*t,3*z-4*t)-.5);
float lead = max(0,1-x);
float strand = abs(y+jitter*lead+.084*sin(15*x-14*t+z));
float tip = exp(-35*abs(abs(y)-.31*lead))*(smoothstep(-.4,.42,x));
float fire = exp(-37*strand)+.26*exp(-6*strand);
float hot = exp(-7*abs(x-.82))*exp(-7*abs(y));
float k = .006+.12*pow(1-facing,4)+1.62*tip+1.51*fire+1.79*hot;
return vec4(red*k,green*k,blue*k,0);`;
export const arrow=`float flank = abs(y)+.37*abs(z);
float wing = x+.91*flank;
float rim = exp(-28*abs(wing-.9));
float tip = smoothstep(-.48,.36,x)*(1-smoothstep(.87,1,wing));
float shaft = exp(-17*abs(y))*(1-smoothstep(-.15,.84,x));
float facet = pow(abs(cos(8*x+9*abs(y)+4*z-5*t)),5);
float k = .021+.86*rim+.79*shaft+tip*(.21+.85*facet)+.36*pow(1-facing,4);
return vec4(red*k,green*k,blue*k,.09*tip);`;
