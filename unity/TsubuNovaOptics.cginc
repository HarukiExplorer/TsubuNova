// TsubuNova procedural surfaces. Scalar subset shared with the Wasm reference renderer.
// Output is premultiplied light plus fractional coverage (including pure emission).
float fxSat(float a) {return min(1.0f,max(0.0f,a));}
float fxSq(float a) {return a*a;}
float fxS(float a,float b,float x) {
    float t=fxSat((x-a)/(b-a));
    return t*t*(3.0f-2.0f*t);
}
float fxHash(float x,float y) {
    float a=frac(x*.1031f), b=frac(y*.1030f), c=frac(x*.0973f);
    float d=a*(b+33.33f)+b*(c+33.33f)+c*(a+33.33f);
    return frac((a+b+2.0f*d)*(c+d));
}
float fxNoise(float u,float v) {
    float x=floor(u), y=floor(v);
    float a=fxS(0.0f,1.0f,u-x), b=fxS(0.0f,1.0f,v-y);
    return lerp(lerp(fxHash(x,y),fxHash(x+1.0f,y),a),
                lerp(fxHash(x,y+1.0f),fxHash(x+1.0f,y+1.0f),a),b);
}
float fxCloud(float x,float y) {
    float n=0.0f, amp=.51f;
    for(int i=0;i<5;i++) {
        n+=amp*fxNoise(x,y);
        float b=x*1.64f+y*1.26f;
        y=y*1.64f-x*1.26f+6.2f;
        x=b+7.7f;
        amp*=.51f;
    }
    return n;
}
// Advect a continuous annulus in its orbital coordinates. Mixing the coarse
// cloud, sheared streamlines and dust keeps high frequencies phase coherent.
float fxBand(float x,float y,float time,float seed) {
    float r=sqrt(.01f+x*x+y*y);
    float spin=seed+time*3.15f/(.48f+r)+r*1.84f;
    float a=cos(spin),b=sin(spin);
    float inv=1.0f/sqrt(.53f+r*r);
    float p=(x*a-y*b)*inv, q=(x*b+y*a)*inv;
    float w=fxCloud(p*2.1f+r*1.7f+seed,q*2.1f-time*.36f);
    float s=r+.37f*(w-.5f)+.124f*q;
    float body=fxCloud(s*3.6f+q,p*1.8f+seed);
    float ripple=fxNoise(s*13.0f+q*3.6f,p*2.0f+seed+body);
    float filament=fxCloud(s*22.0f+q*2.6f+.68f*body,p*2.6f+seed+time*.25f);
    float braid=.5f+.5f*sin(s*73.0f+q*9.0f+filament*4.0f);
    float strands=fxSq(filament)*(.56f+1.52f*ripple)+.13f*braid*braid;
    float fall=fxS(.87f,1.44f,r)*(.98f-fxS(1.61f,3.94f,r)*.98f);
    return fall*(.23f+fxSq(w)*2.6f)*(.19f+fxSq(body)*1.83f+strands);
}
float4 fxSurface(float u,float v,float kind,float energy,float red,float green,float blue,float slope) {
    if(kind>=61.0f) {
        // Front-to-back optical thickness of a compact 3D parcel integrated
        // along the viewing ray. The draw list itself is far to near.
        float d=fxSat(1.0f-u*u-v*v);
        if(d<.001f || energy<=0.0f) return float4(0.0f,0.0f,0.0f,0.0f);
        float phase=(kind-61.0f)*3.6f;
        float n=fxNoise(3.4f*u+phase,3.4f*v-phase);
        float f=fxNoise(8.3f*u+n+phase,9.7f*v+n);
        float grain=fxSat(.67f*n+.33f*f);
        float optical=energy*d*d*d*(.14f+2.64f*grain*grain);
        float alpha=optical/(1.0f+optical);
        float heat=fxSat((kind-61.0f)/.875f*(.56f+.83f*grain));
        float ember=fxS(.19f,.78f,heat);
        float flame=ember*ember;
        float hot=fxS(.57f,1.0f,heat);
        float soot=.009f+.31f*grain*grain+.058f*heat;
        return float4(alpha*(soot+red*(.41f*ember+flame*2.2f)),
                      alpha*(soot*1.04f+green*flame*(.58f+1.44f*hot)),
                      alpha*(soot*1.16f+blue*flame*(.15f+1.53f*hot*hot)),alpha);
    }
    if(kind>=60.0f) {
        // Interpolated 3D noise coordinates are fixed to the solid. Tint sets
        // the incandescent fissures. Diffuse is computed from the face normal.
        float stone=fxCloud(12.0f*u+1.38f,13.0f*v);
        float grain=fxCloud(44.0f*u+stone*3.2f,51.0f*v+stone*4.8f);
        float crack=abs(u-.51f+.19f*(stone-.5f)+.058f*(grain-.5f));
        float thin=abs(v-.54f+.09f*(stone-.5f)+.026f*(grain-.5f));
        float seam=1.0f/(1.0f+fxSq(128.0f*crack))+.56f/(1.0f+fxSq(232.0f*thin));
        float lava=energy*(.35f+grain)*(.96f*seam+.18f/(1.0f+fxSq(28.0f*crack)));
        float base=(kind-60.0f)*(.037f+.26f*stone*grain+.18f*fxSq(grain));
        return float4(base*.94f+red*lava*1.64f,base+green*lava*(.54f+.76f*seam),
                      base*1.17f+blue*lava*(.32f+.63f*seam),1.0f);
    }
    float d2=u*u+v*v;
    if((kind<12.0f && d2>1.0f) || energy<=0.0f) return float4(0.0f,0.0f,0.0f,0.0f);
    float t=frac(kind)/.875f;
    if(kind<9.0f) {
        float x=3.95f*u, y=3.95f*v;
        float d=sqrt(x*x+y*y);
        float shadow=1.0f-fxS(.993f,1.008f,d);
        float bend=1.0f/(1.0f+.48f*x*x);
        float swirl=t*4.31f+2.65f*t*t*t*t;
        float w=fxCloud(x*.82f+swirl*.48f,y*1.55f+.29f*swirl)-.5f;
        float top=y-1.01f*bend+.19f*w-.06f*x;
        float bot=y+.444f*bend+.185f*w+.072f*x;
        float back=fxBand(x,top*3.34f,swirl,7.67f)*(1.0f-shadow)*fxS(-.24f,.31f,top);
        float front=fxBand(x,bot*3.33f,swirl,1.11f)*(1.0f-fxS(-.24f,.32f,bot));
        float halo=1.0f/(1.0f+fxSq((d-1.079f)*6.1f));
        float fog=fxCloud(x*2.42f+swirl*.25f,y*5.42f+w*2.34f);
        float flow=back*(.82f-.10f*x)+front*(.86f+.134f*x);
        float above=fxS(.26f,.95f,slope);
        if(above>.0f) {
            float overhead=fxBand(x,y/max(.26f,slope),swirl,1.11f)*(1.0f-shadow);
            flow=lerp(flow,overhead,above);
        }
        float core=1.0f-fxS(1.05f,2.98f,d);
        float hot=fxS(-1.7f,1.47f,x)*core;
        float rim=1.0f/(1.0f+fxSq((d-1.0f)*157.0f));
        float fringe=1.0f/(1.0f+fxSq((d-1.031f)*71.0f));
        float lum=energy*((flow*(.43f+.75f*core+.77f*hot)+.48f*halo*fog)*(.64f+.67f*fog)
          +rim*(1.02f+.53f*hot)+.20f*fringe);
        float tint=fxSat(lum*.5f+.18f*hot);
        float r=lerp(red,1.0f,core);
        float g=lerp(green,.23f+.39f*hot,core);
        float b=lerp(blue,.28f+.24f*hot,core);
        return float4(lum*(r+tint*.34f),lum*(g+tint*.49f),lum*(b+tint*.30f),shadow);
    }
    if(kind<10.0f) {
        float d=sqrt(d2)*1.12f;
        float a=1.0f/(1.0f+fxSq((d-1.0f)*162.0f))+.23f/(1.0f+fxSq((d-.98f)*23.0f));
        a*=energy*(1.0f-fxS(1.01f,1.116f,d))*(.32f+fxCloud(u*4.0f+t,v*4.0f));
        return float4(a*red,a*green,a*blue,0.0f);
    }
    if(kind<11.0f) {
        // Buoyant billows with a hot interior and a light-absorbing soot shell.
        float x=u*2.34f+5.51f*red, y=v*2.34f-t*2.48f+8.0f*blue;
        float a=fxCloud(x+t,y+.7f*t);
        float b=fxCloud(x*.82f-3.1f,y*1.06f+a*1.92f);
        float f=fxCloud(x*1.62f+1.89f*b,y*1.82f+a*1.6f);
        float density=.74f-d2+.79f*(a-.5f)+.54f*(f-.5f);
        float cover=fxS(-.02f,.39f,density)*(1.0f-fxS(.53f,.99f,d2))*fxS(0.0f,.075f,t)*(1.0f-fxS(.55f,1.0f,t));
        float heat=fxSat(f*.86f+.65f*b+.24f*density+.25f-2.08f*t);
        float h=fxSq(heat);
        float flare=h*h*energy;
        float ash=.009f+.039f*a+.031f*b;
        return float4(cover*(ash+flare*red*2.4f),cover*(ash*.99f+flare*green*(.18f+1.17f*h)),
                      cover*(ash*1.12f+flare*blue*(.085f+.64f*h*h)),cover*.95f);
    }
    if(kind<12.0f) {
        // Horizontal footprint in world space.
        float a=fxCloud(2.4f*u,2.4f*v);
        float n=fxCloud(5.0f*u+t,5.0f*v+a);
        float lineD=abs(n-.47f);
        float fall=fxSq(1.0f-d2);
        float cracks=(1.0f-fxS(.0f,.021f,lineD))*(1.0f-fxS(.1f,.62f,d2));
        float e=energy*fall*(.09f+.52f*a*n+2.08f*cracks);
        return float4(red*e,green*e,blue*e,0.0f);
    }
    if(kind>=15.2f) {
        float h=.5f+.5f*v;
        float rim=1.0f-fxS(.0f,.11f,1.0f-abs(u));
        float deep=fxNoise(2.1f*u,5.2f*v+blue*12.0f);
        float seam=abs(u*.39f+v*2.2f+deep*.72f);
        float vein=.24f/(1.0f+fxSq(38.0f*(frac(seam)-.52f)));
        float grain=fxNoise(11.0f*u+5.2f*v,14.0f*v-1.2f*u);
        float gleam=fxS(.69f,.93f,grain)*fxS(.43f,.72f,deep);
        float body=.16f+.23f*h+.24f*deep+.31f*h*h*h;
        float cut=rim*.61f+vein+.46f*gleam;
        float e=energy*fxS(.0f,.2f,h);
        float opacity=.49f*fxS(.0f,.68f,e);
        return float4(e*(red*body+.62f*cut),e*(green*body+.88f*cut),
                      e*(blue*(body+.13f)+cut),opacity);
    }
    if(kind>=15.0f) {
        // Curved teardrop with a cleft rim, folded edge and branching veins.
        float x=u-.16f*(1.0f-v*v);
        float y=v+.18f*fxS(.35f,.79f,v)/(1.0f+fxSq(9.0f*x));
        float side=x/(.62f+.21f*y);
        float edge=side*side+fxSq(y*1.14f);
        float mask=1.0f-fxS(.68f,1.0f,edge);
        float mid=1.0f/(1.0f+fxSq(26.0f*x));
        float vein=fxSq(cos(15.0f*(y-.56f*abs(x))));
        float rim=fxS(.25f,.84f,edge);
        float e=energy*mask*(.56f+.27f*y+.33f*rim+.13f*mid+.11f*vein);
        return float4(e*red,e*green*(.82f+.42f*rim),e*blue*(.96f+.16f*mid),0.0f);
    }
    if(kind>=14.0f) {
        // Sheared shock front. Sample in elliptical coordinates so its filaments
        // follow the expanding shell without a seam at the angular origin.
        float x=.946f*u+.324f*v,y=(.946f*v-.324f*u)*3.65f;
        float d=sqrt(x*x+y*y);
        if(d>1.32f) return float4(0.0f,0.0f,0.0f,0.0f);
        float a=1.78f*t+1.53f*d;
        float p=x*cos(a)-y*sin(a),q=x*sin(a)+y*cos(a);
        float fold=fxCloud(p*2.1f,q*2.1f+3.18f*t);
        float s=d+.29f*(fold-.5f)+.14f*p*q;
        float waves=fxCloud(s*5.2f+q,p*2.9f+t);
        float threads=fxCloud(s*23.3f+waves*1.67f+q,p*2.7f+2.6f*t);
        float e=energy*(.18f+fxSq(waves)*2.42f)*(.38f+fxSq(threads)*3.74f);
        e*=fxS(.10f,.78f,s)*(1.0f-fxS(.82f,1.115f,s))*(1.0f-fxS(.77f,1.0f,d2));
        e*=.33f+.67f*abs(x)+.79f/(1.0f+fxSq((s-.867f)*46.0f));
        return float4(e*red*(1.0f+.62f*x),e*green,e*blue*(1.0f-.62f*x),0.0f);
    }
    if(kind>=13.0f) {
        float center=.9f*(fxCloud(v*37.0f,kind*33.7f)-.5f);
        float delta=u-center;
        float e=energy*(1.0f-fxS(.65f,.99f,abs(u)))*(.86f/(1.0f+fxSq(delta*16.0f))+.089f/(1.0f+fxSq(delta*2.6f)));
        return float4(e*red,e*green,e*blue,0.0f);
    }
    // Faceted ice: narrow tip, edge highlights, inclusions and a refractive seam.
    float k=v*.5f+.5f;
    float w=min(.68f+.28f*k,(1.0f-k)*3.6f);
    float edge=w-abs(u);
    float seam=abs(u+.17f-.29f*k);
    float n=fxCloud(4.0f*u+red*6.0f,6.0f*v+green*3.0f);
    float face=fxS(.045f,.0f,edge)+.36f*fxS(.04f,0.0f,seam);
    float a=fxS(0.0f,.04f,edge)*fxS(0.0f,.13f,k);
    float light=.05f+.34f*fxS(-.14f,-.13f,u-k*.29f)+.33f*fxS(.64f,.65f,k-.13f*u);
    light+=.7f*face+fxSq(n)*.56f+.65f*k*k*k;
    float e=energy*a*light;
    return float4(e*red,e*green,e*blue,a*.81f);
}
