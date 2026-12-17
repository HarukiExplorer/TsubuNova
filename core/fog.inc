// Portable volume fallback and reference ray integrator. The GPU produces
// the same RGBA8 density/light field, so image capture and baking share optics.
namespace Fog {
using V=Vec;
struct Cell { V tint; float d; V velocity; float heat; };
struct RGBA {float r,g,b,a;};
#ifdef TSUBUNOVA_HD_BAKE
constexpr int N=64;
#else
constexpr int N=32;
#endif
constexpr int Num=N*N*N;
Cell cells[Num];
float pressure[Num],scratch[Num];
RGBA cloud[Num];
unsigned char field[128*128*128*4];
float params[28];
float rowDepth[4096];
RGBA row[4096];
constexpr int Lut=32;
unsigned char lut[Lut*Lut*Lut];
bool ready=false;

inline float Pos(float a){return a>0.f?a:0.f;}
inline float Max(float a,float b){return a>b?a:b;}
inline float Min(float a,float b){return a<b?a:b;}
inline int Limit(int i){return i<0?0:(i>=N?N-1:i);}
inline int Coord(int x,int y,int z){return Limit(x)+N*(Limit(y)+N*Limit(z));}
inline V P(float x,float y,float z){return {x,y,z};}
inline V Location(int x,int y,int z) {
    return P(params[0],params[1],params[2])+P(x+.5f,y+.5f,z+.5f)*params[3];
}
inline int Round(float x){return int(__builtin_floorf(x+.5f));}
inline float Attenuate(float a) {
    // (1+x/16)^-16, a monotone approximation without a runtime libm import.
    float k=1.f/(1.f+.0625f*a);
    k*=k;k*=k;k*=k;
    return k*k;
}
inline unsigned char Pack(float v){return (unsigned char)(255.f*Root(Clamp01(v))+.5f);}
inline float Mix(float a,float b,float f){return a+(b-a)*f;}
inline RGBA Mix4(RGBA a,RGBA b,float f) {
    return {Mix(a.r,b.r,f),Mix(a.g,b.g,f),Mix(a.b,b.b,f),Mix(a.a,b.a,f)};
}
// Filter the shadow rays in voxel space. Interpolate radiance and density
// together at cell edges, keeping the unfiltered path for existing projects.
inline RGBA ShadowTap(int x,int y,int z,V offset,float soft) {
    const RGBA nearCell=cloud[Coord(x+Round(offset.X),y+Round(offset.Y),z+Round(offset.Z))];
    if(soft<=0.f) return nearCell;
    int u=int(__builtin_floorf(offset.X)),v=int(__builtin_floorf(offset.Y)),w=int(__builtin_floorf(offset.Z));
    float a=offset.X-u,b=offset.Y-v,c=offset.Z-w;
    x+=u;y+=v;z+=w;
    auto rowAt=[&](int j,int k) {return Mix4(cloud[Coord(x,j,k)],cloud[Coord(x+1,j,k)],a);};
    RGBA lower=Mix4(rowAt(y,z),rowAt(y+1,z),b);
    RGBA upper=Mix4(rowAt(y,z+1),rowAt(y+1,z+1),b);
    return Mix4(nearCell,Mix4(lower,upper,c),soft);
}
inline RGBA Read(int i) {
    const unsigned char* a=field+4*i;
    return {float(a[0]),float(a[1]),float(a[2]),float(a[3])};
}
inline RGBA Sample3(V q,int n) {
    int x=(int)q.X, y=(int)q.Y, z=(int)q.Z;
    const float a=q.X-x,b=q.Y-y,c=q.Z-z;
    int i=x+n*(y+n*z),j=i+n*n;
    RGBA lower=Mix4(Mix4(Read(i),Read(i+1),a),Mix4(Read(i+n),Read(i+n+1),a),b);
    RGBA upper=Mix4(Mix4(Read(j),Read(j+1),a),Mix4(Read(j+n),Read(j+n+1),a),b);
    return Mix4(lower,upper,c);
}
inline float Noise(V p) {
    const float x=__builtin_floorf(p.X),y=__builtin_floorf(p.Y),z=__builtin_floorf(p.Z);
    const float a=p.X-x,b=p.Y-y,c=p.Z-z;
    int x0=int(x)&31,y0=(int(y)&31)*32,z0=(int(z)&31)*1024;
    int x1=(int(x)+1)&31,y1=((int(y)+1)&31)*32,z1=((int(z)+1)&31)*1024;
    auto sample=[&](int k){return Mix(float(lut[x0+k]),float(lut[x1+k]),a);};
    return Mix(Mix(sample(y0+z0),sample(y1+z0),b),Mix(sample(y0+z1),sample(y1+z1),b),c)*(1.f/255.f);
}
inline void Deposit(const GasSample& a) {
    V c=(a.Center-P(params[0],params[1],params[2]))*(1.f/params[3])-P(.5f,.5f,.5f);
    float r=Max(1.55f,a.Radius/params[3]);
    const V v=a.Velocity*(.012f/params[3]);
    const float gain=Min(3.f,a.Weight*.89f/r);
    for(int z=Limit(int(c.Z-r));z<=Limit(int(c.Z+r));z++)
    for(int y=Limit(int(c.Y-r));y<=Limit(int(c.Y+r));y++)
    for(int x=Limit(int(c.X-r));x<=Limit(int(c.X+r));x++) {
        V dv=(P(float(x),float(y),float(z))-c)*(1.f/r);
        float d=1.f-dv.Dot(dv);
        if(d<=0.f) continue;
        const float w=gain*d*d*d;
        Cell& m=cells[Coord(x,y,z)];
        m.d+=w;m.tint=m.tint+a.Color*w;
        m.heat+=w*a.Heat;m.velocity=m.velocity+v*w;
    }
}
void Rebuild() {
    for(int k=0;k<Num;k++) {
        cells[k]={};pressure[k]=scratch[k]=0.f;cloud[k]={};
    }
    for(int k=0;k<GasCount;k++) Deposit(Gas[k]);
    const float t=params[6],turbulence=params[7];
    for(int k=0;k<Num;k++) {
        Cell& m=cells[k];
        if(m.d<=.00001f) continue;
        float inv=1.f/m.d;m.tint=m.tint*inv;m.heat*=inv;
        V s=Location(k%N,(k/N)%N,k/(N*N))*params[14];
        V curl=P(Sin(s.Y*1.31f-t*2.3f)+Cos(s.Z*1.81f+t*1.3f),
                 Sin(s.Z*1.31f+t*1.7f)+Cos(s.X*1.81f-t*2.7f),
                 Sin(s.X*1.31f+t*2.1f)+Cos(s.Y*1.81f-t*1.1f));
        m.velocity=m.velocity*inv+(curl*(.13f*turbulence)+P(0,0,.235f*m.heat-.0325f))*(N/32.f);
    }
    for(int pass=0;pass<N/8;pass++) {
        const float* in=pass%2?scratch:pressure;
        float* out=pass%2?pressure:scratch;
        for(int z=1;z<N-1;z++) for(int y=1;y<N-1;y++) for(int x=1;x<N-1;x++) {
            int j=Coord(x,y,z);
            float div=.5f*(cells[j+1].velocity.X-cells[j-1].velocity.X+cells[j+N].velocity.Y-
                cells[j-N].velocity.Y+cells[j+N*N].velocity.Z-cells[j-N*N].velocity.Z);
            out[j]=(in[j-1]+in[j+1]+in[j-N]+in[j+N]+in[j-N*N]+in[j+N*N]-div)/6.f;
        }
    }
    for(int z=1;z<N-1;z++) for(int y=1;y<N-1;y++) for(int x=1;x<N-1;x++) {
        int j=Coord(x,y,z);
        Cell& m=cells[j];if(m.d<.0001f) continue;
        V grad=P(pressure[j+1]-pressure[j-1],pressure[j+N]-pressure[j-N],pressure[j+N*N]-pressure[j-N*N]);
        V projected=m.velocity-grad*.5f;
        V src=P(float(x),float(y),float(z))-projected;
        float d=.22f*m.d,h=m.heat*d;
        V ink=m.tint*d;
        int a=int(__builtin_floorf(src.X)),b=int(__builtin_floorf(src.Y)),c=int(__builtin_floorf(src.Z));
        for(int k=0;k<8;k++){
            Cell& sample=cells[Coord(a+(k&1),b+((k>>1)&1),c+((k>>2)&1))];
            float w=.78f*sample.d*Spatial::Basis(src-P(float(a),float(b),float(c)),k);
            d+=w;ink=ink+sample.tint*w;h+=sample.heat*w;
        }
        ink=ink*(1.f/d);
        V domain=(Location(x,y,z)-projected*(params[3]*.7f))*params[14]+P(params[15],-t*.25f,-t*1.32f);
        float fold=Noise(domain*.67f+P(3.2f,3.2f,3.2f))*1.67f;
        float n=Noise(domain+P(fold,fold,fold)),k=2.77f-n*1.23f;
        float n2=Noise(domain*2.18f+P(k,k,k));
        float detail=(.51f*n+.31f*n2+.18f*Noise(domain*4.74f)-.5f)*turbulence;
        float heat=Clamp01((h/d)*(.985f+1.39f*detail));
        float ember=Fade((heat-.155f)/.625f),fire=ember*ember,hot=Fade((heat-.61f)/.39f);
        float soot=(.81f+.48f*n2)*(1.f-.8f*fire);
        cloud[j]={ink.X*(.26f*ember+fire*2.67f)+soot*(.063f+.065f*ink.X),
            ink.Y*fire*(.52f+1.66f*hot)+soot*(.068f+.065f*ink.Y),ink.Z*fire*(.13f+1.23f*hot*hot)+soot*(.079f+.065f*ink.Z),Pos(d*(1.f+3.48f*detail))};
    }
    for(int j=0;j<Num;j++) {
        const RGBA& v=cloud[j];
        unsigned char* dst=field+j*4;
        if(v.a<.00005f) {dst[0]=dst[1]=dst[2]=dst[3]=0;continue;}
        int x=j%N,y=j/N%N,z=j/(N*N);
        V ray=P(params[8],params[9],params[10])-Location(x,y,z);
        float dist=Root(ray.Dot(ray))+.001f;
        float stride=Min(2.7f,dist/(6.f*params[3]));
        V dir=ray*(stride/dist),halo{};
        float tau=0,sun=0;
        float soft=Pos(params[27]);
        V sunlight=P(params[16],params[17],params[18]);
        for(int a=1;a<=6;a++) {
            sun+=ShadowTap(x,y,z,sunlight*float(a),soft).a*1.68f;
            RGBA g=ShadowTap(x,y,z,dir*float(a),soft);
            tau+=g.a*stride;
            halo=halo+P(g.r,g.g,g.b)*(g.a/(1.f+g.a)*Attenuate(tau*.55f*params[13]));
        }
        float e=dist*params[14]*.48f;
        float key=params[11]*params[12]/(1.f+e*e)*Attenuate(tau*.53f*params[13]);
        float transmission=Attenuate(sun*.78f*params[13]),self=Fade((v.r-.05f)/.67f);
        float diffuse=.29f*params[24]+.93f*params[19]*transmission;
        // Approximate light returning to partially shadowed wisps.
        diffuse+=soft*.25f*params[19]*(1.f-transmission)*Root(transmission);
        V lit=P(v.r,v.g,v.b)*Mix(diffuse,1.f,self)+(P(1,.39f,.134f)*key+halo*(.32f*params[12]))*(1.f-self);
        if(params[23]>0.f) {
            V toLamp=P(params[20],params[21],params[22])-Location(x,y,z);
            float q=Clamp01(1.f-toLamp.Dot(toLamp)*params[25]*params[25]);
            if(q>0.f) {
                float d=Root(toLamp.Dot(toLamp))+.001f;
                float step=Min(3.f,d/(6.f*params[3]));
                V march=toLamp*(step/d);
                float optical=0.f;
                for(int a=1;a<=6;a++)
                    optical+=ShadowTap(x,y,z,march*float(a),soft).a*step;
                lit=lit+P(.98f,.72f,.48f)*(params[23]*q*q*Attenuate(optical*.53f*params[13])*(1.f-self));
            }
        }
        float cool=Pos(-params[26])*(1.f-self),warm=Pos(params[26])*(1.f-self);
        lit.X*=1.f-.69f*cool+.62f*warm;
        lit.Y*=1.f-.18f*cool-.31f*warm;
        lit.Z*=1.f+1.52f*cool-.75f*warm;
        dst[0]=Pack(lit.X*.25f);dst[1]=Pack(lit.Y*.25f);dst[2]=Pack(lit.Z*.25f);dst[3]=Pack(1.f-Attenuate(v.a));
    }
}
}
extern "C" {
    int volumeSize(){return Fog::N;}
    float* volumeSettings(){return Fog::params;}
    unsigned char* volumeField(){return Fog::field;}
    float* volumeDepth(){return Fog::rowDepth;}
    unsigned char* volumeNoise(){
        if(!Fog::ready) {
            for(unsigned i=0;i<Fog::Lut*Fog::Lut*Fog::Lut;i++) Fog::lut[i]=(unsigned char)(Random(i+151u)*255.f+.5f);
            Fog::ready=true;
        }
        return Fog::lut;
    }
    void solveVolume(){volumeNoise();Fog::Rebuild();}
    Fog::RGBA* rayRow(int width,int height,int y,float rx,float ry,float rz,float ux,float uy,float uz,
           float ex,float ey,float ez,float span,float focus,float perspective) {
        using namespace Fog;
        if(width>4096||width<1||height<1) return row;
        const V eye=P(ex,ey,ez),lower=P(params[0],params[1],params[2]),target=P(0,0,focus);
        const int n=int(params[4]);
        if(n<2||n>128) return row;
        const float cell=params[3],scale=1.f/cell;
        const V base=P(ux,uy,uz)*((.5f*height-y-.5f)/height);
        const float nearT=perspective>0.f?-.938f*span/perspective:-1.e6f;
        for(int x=0;x<width;x++) {
            RGBA& out=row[x];out={};
            const V side=base+P(rx,ry,rz)*((x+.5f-.5f*width)/height);
            const V origin=(target+side*span-lower)*scale;
            const V dir=side*perspective-eye;
            float from=nearT*scale,to=-rowDepth[x]*scale;
            auto clip=[&](float pos,float axis){
                const float inv=1.f/(__builtin_fabsf(axis)<1.e-7f?1.e-7f:axis);
                float a=(.5f-pos)*inv,b=(n-.501f-pos)*inv;
                from=Max(from,Min(a,b));to=Min(to,Max(a,b));
            };
            clip(origin.X,dir.X);clip(origin.Y,dir.Y);clip(origin.Z,dir.Z);
            if(from>=to) continue;
            float delta=.76f/Root(dir.Dot(dir));
            V q=origin+dir*(from+.5f*delta)-P(.5f,.5f,.5f);
            for(float t=from+.5f*delta;t<to&&out.a<.996f;t+=delta,q=q+dir*delta) {
                if(q.X<0||q.Y<0||q.Z<0||q.X>=n-1||q.Y>=n-1||q.Z>=n-1) continue;
                RGBA gas=Sample3(q,n);
                if(gas.a<2.f) continue;
                V world=lower+(q+P(.5f,.5f,.5f))*cell;
                V f=world*(params[14]*3.7f)+P(params[15],-.73f*params[6],-2.25f*params[6]);
                float m=Noise(f)-.5f;
                float b=Noise(P(f.Y,f.Z,f.X)*2.39f+P(m,m,m)*1.27f)-.5f;
                float c=Noise(P(f.Z,f.X,f.Y)*5.73f+P(b,b,b)*.83f)-.5f;
                float r=(1.26f*m+1.12f*b+.64f*c)*params[7];
                V v=q+P(m+b,b-c,c+m)*(params[7]*.19f/(params[14]*cell));
                if(v.X<0||v.Y<0||v.Z<0||v.X>=n-1||v.Y>=n-1||v.Z>=n-1) continue;
                gas=Sample3(v,n);
                float detail=Min(2.3f,Pos(.85f+1.38f*r));
                float alpha=gas.a*gas.a*(1.f/65025.f);
                float w=Clamp01(.76f*alpha*detail)*(1.f-out.a);
                float heat=Fade((gas.r*(1.f/255.f)-.24f)/.42f);
                float gain=Max(.1f,Min(2.35f,1.f+r*(.82f+heat*.45f)));
                float brightness=gain*4.f*w*(1.f/65025.f);
                out.r+=brightness*gas.r*gas.r;
                brightness*=1.f+heat*.54f*r;
                out.g+=brightness*gas.g*gas.g;
                out.b+=brightness*gas.b*gas.b;
                out.a+=w;
            }
        }
        return row;
    }
}
