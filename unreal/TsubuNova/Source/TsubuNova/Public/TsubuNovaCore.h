#pragma once

// No engine or C++ standard library dependency in the WebAssembly build.
#if defined(__wasm__)
extern "C" float tsubunovaSin(float);
extern "C" float tsubunovaCos(float);
#else
#include <cmath>
#endif

namespace TsubuNova
{
constexpr int MaxLayers = 24;
constexpr int MaxParticles = 8192;
constexpr int TrailSteps = 8;
constexpr float Tau = 6.28318530718f;

inline float Sin(float X) {
#if defined(__wasm__)
    return tsubunovaSin(X);
#else
    return std::sin(X);
#endif
}
inline float Cos(float X) {
#if defined(__wasm__)
    return tsubunovaCos(X);
#else
    return std::cos(X);
#endif
}
inline float Root(float X) {
#if defined(__wasm__)
    return __builtin_sqrtf(X);
#else
    return std::sqrt(X);
#endif
}
inline float Clamp01(float X) { return X < 0 ? 0 : (X > 1 ? 1 : X); }
inline float Fract(float X) { return X - static_cast<int>(X); }
inline float Fade(float X) { X = Clamp01(X); return X * X * (3.f - 2.f * X); }
inline float Random(unsigned X) {
    X ^= X >> 16;
    X *= 0x7feb352du;
    X ^= X >> 15;
    X *= 0x846ca68bu;
    X ^= X >> 16;
    return float(X >> 8) * (1.f / 16777216.f);
}
struct Vec {
    float X, Y, Z;
    Vec operator+(Vec B) const { return {X+B.X, Y+B.Y, Z+B.Z}; }
    Vec operator-(Vec B) const { return {X-B.X, Y-B.Y, Z-B.Z}; }
    Vec operator*(float K) const { return {X*K, Y*K, Z*K}; }
    float Dot(Vec B) const { return X*B.X + Y*B.Y + Z*B.Z; }
};
enum class Motion : int { Vortex, Orbit, Burst, Fountain, Rain, Drift, Infall, Horizon, Wave, Nova,
                          Fireball, Ground, Ice, Bolt, Arc, Surge, Shader, Rock, Volume, Debris };
enum class Shape : int { Spark, Star, Mist, Shard, Dust };
struct Key { int Channel; float At,Value; int Smooth; };
struct Layer {
    Motion Path;
    Shape Sprite;
    int Count;
    Vec Start, End;
    float Size, Glow, Life, Radius, Height, Turns, Spread, Trail, Gravity, Offset, Delay;
    float Linger=0.f, Detail=0.f, Obstacle=0.f;
    float Depth=1.f;
    int Profile=0; // 0 shell, 1 petals, 2 plane
    const Key* Keys=nullptr;
    int KeyCount=0;
    float Scale=1.f,Thermal=1.f;
    // BEGIN GENERATED ANIMATION
    // Normalized layer clock. End keys hold; a key's easing controls its
    // outgoing segment. Playback time is warped without changing the seed.
    float Curve(int channel,float t,float fallback) const {
        int previous=-1;
        for(int i=0;i<KeyCount;i++) {
            Key point=Keys[i];
            if(point.Channel!=channel) continue;
            if(point.At>t) {
                if(previous<0) return point.Value;
                Key a=Keys[previous];
                float f=(t-a.At)/(point.At-a.At);
                if(a.Smooth!=0) f=f*f*(3.0f-2.0f*f);
                return a.Value+(point.Value-a.Value)*f;
            }
            previous=i;
        }
        return previous<0?fallback:Keys[previous].Value;
    }
    Layer Animated(float& time) const {
        Layer l=*this;
        if(KeyCount==0||time<Delay) return l;
        float t=(time-Delay)/Life;
        int path=static_cast<int>(Path);
        int cycle=(path<=5&&path!=2)?(int)t:0;
        t=t-cycle;
        if(t>1.0f) t=1.0f;
        float progress=Curve(3,t,-1.0f);
        if(progress>=0.0f&&time<Delay+(cycle+1)*Life) time=Delay+(cycle+progress)*Life;
        l.Glow*=Curve(0,t,1.0f);
        if(path==17 && l.Glow==0.0f) l.Glow=0.000001f;
        l.Scale=Curve(1,t,1.0f);
        if(path==7||path==8||path==11||path==16) l.Radius*=l.Scale;
        else if(path!=18) l.Size*=l.Scale;
        float mix=Curve(2,t,-1.0f);
        if(mix>=0.0f) l.Start=l.End=Start*(1.0f-mix)+End*mix;
        l.Thermal=Curve(4,t,1.0f);
        return l;
    }
    // END GENERATED ANIMATION
};
struct View { Vec Right, Up; };
constexpr Vec DiskAxis{-.2471f,-.1224f,.9612f};
inline float DiskSlope(View camera) {
    float x=camera.Right.Dot(DiskAxis),y=camera.Up.Dot(DiskAxis);
    return Root(Clamp01(1.f-x*x-y*y));
}
struct Vertex {
    Vec Position;
    float U, V;
    Vec Color;
    float Energy, Style;
};
    // BEGIN GENERATED SURFACES
    // Two hemispheres use the same disc chart. The petals profile folds each
    // chart from its root, so a single azimuth can have several depths. There
    // is no camera input. Closing the seam at angle zero keeps the edges exact.
    constexpr int SurfaceSectors = 96;
    constexpr int SurfaceRings = 12;
    constexpr int SurfaceQuads = 2*SurfaceSectors*SurfaceRings;

    inline Vertex SurfacePoint(Vec center,Vec axisX,Vec axisY,Vec axisZ,Vec tint,
            float energy,float style,int profile,float depth,float phase,float spin,
            float side,int sector,int ring,bool shader) {
        float a=sector==SurfaceSectors?0.0f:Tau*sector/SurfaceSectors;
        float f=(float)ring/SurfaceRings;
        float h,r,uv,angle=a+spin;
        if(profile==1) {
            float wave=Cos(3.0f*(a+0.50f*f)+phase+0.18f*Sin(6.0f*f+phase)+side*0.58f);
            float tilt=depth*(0.55f+0.62f*wave+0.06f*f)*(0.23f+0.77f*Fade(f*3.4f));
            uv=f;
            h=side*f*Sin(tilt);
            r=f*Cos(tilt);
            angle+=side*(0.04f+0.22f*f);
        } else {
            float latitude=Tau*0.25f*f;
            uv=r=ring==SurfaceRings?1.0f:Sin(latitude);
            h=ring==SurfaceRings?0.0f:side*depth*Cos(latitude);
        }
        // A pressure wave rolls out in three dimensions. Displace both
        // halves together to keep a continuous equator at the shock front.
        if(!shader&&profile==0)
            h+=depth*r*r*(0.23f*Sin(3.0f*a+phase)+0.12f*Cos(5.0f*a-phase));
        Vec position=center+axisX*(r*Cos(angle))+axisY*(r*Sin(angle))+axisZ*h;
        // Red carries signed depth in [0,1] on the same channel as a rock's
        // local Z. Blue carries the animated tint blend. Wave uses normal RGB.
        if(shader) tint.X=0.5f+0.25f*h;
        float u=uv*Cos(a),v=uv*Sin(a);
        if(!shader&&style>=14.0f) {
            // The legacy veil shader reads a skewed ellipse. Undo that
            // projection in its chart so the *mesh* sets its silhouette.
            float x=u,y=v/3.65f;
            u=0.946f*x-0.324f*y;
            v=0.324f*x+0.946f*y;
        }
        return {position,u,v,tint,energy*0.5f,style};
    }

    template<class Sink> inline void SurfaceMesh(Vec center,Vec axisX,Vec axisY,Vec axisZ,Vec tint,float energy,float style,
            int profile,float depth,float phase,float spin,bool shader,Sink& Emit) {
        if(!shader&&style>=14.0f) {
            Vec originalX=axisX;
            axisX=originalX*0.946f+axisY*0.324f;
            axisY=(axisY*0.946f-originalX*0.324f)*0.73f;
        }
        for(int side=-1;side<=1;side+=2) {
            for(int sector=0;sector<SurfaceSectors;sector++) {
                Vertex a=SurfacePoint(center,axisX,axisY,axisZ,tint,energy,style,profile,depth,phase,spin,side,sector,0,shader);
                Vertex b=a;
                for(int ring=1;ring<=SurfaceRings;ring++) {
                    Vertex d=SurfacePoint(center,axisX,axisY,axisZ,tint,energy,style,profile,depth,phase,spin,side,sector,ring,shader);
                    Vertex c=SurfacePoint(center,axisX,axisY,axisZ,tint,energy,style,profile,depth,phase,spin,side,sector+1,ring,shader);
                    Emit(a,b,c,d);
                    a=d;b=c;
                }
            }
        }
    }
    // END GENERATED SURFACES

struct Particle {
    float Phase, Direction, Radial, Noise, Bright, Band;

    Vec At(const Layer& L, float T, View Camera, float Scale, float Clock) const {
        const float S = L.Spread;
        const float D = L.Life * T;
        const float Angle = Tau * (Direction + T * L.Turns);
        float A = Angle;
        float R = L.Radius * (1.f - S * Radial);
        float Z = L.Height * T;
        switch (L.Path) {
        case Motion::Vortex:
            // Three interleaved filaments, with individual turbulence.
            A = Tau * (Band + (Direction-.5f)*S + L.Turns*T)
                + S*.52f * Sin(11.f*T + Noise*4.f);
            R *= .22f + .92f * Sin(2.3f*T) + S*.16f*Sin(14.f*T + Phase*Tau);
            Z += S * L.Height * .09f * Noise;
            break;
        case Motion::Orbit:
            Z = Noise * L.Height + S * L.Height * Sin(A*2.f);
            break;
        case Motion::Burst:
            R *= (1.f - (1.f-T)*(1.f-T)*(1.f-T));
            Z = L.Height * Noise * (2.f*T - T*T);
            break;
        case Motion::Nova: {
            const float Range=(1.f-S*Radial)*(1.f-(1.f-T)*(1.f-T)*(1.f-T));
            R=L.Radius*Range*Root(1.f-Noise*Noise);
            // Vary the drag and lateral curl per ember, anchored to its seed.
            A+=S*Range*(.18f*Sin(7.f*T+Tau*Phase)+.28f*T*Noise);
            Z=L.Height*Range*(Noise+.085f*S*Sin(T*12.f+Direction*Tau));
            break;
        }
        case Motion::Fountain:
            R *= T;
            Z *= 1.f + S*.6f*Noise;
            break;
        case Motion::Rain:
            R = L.Radius * Root(Radial);
            Z = L.Height*(1.f-T);
            break;
        case Motion::Drift:
            R = L.Radius * (Root(Radial) + S * .14f * Sin(T*9.f + Noise*4.f));
            Z += Noise * L.Height * S * .2f;
            break;
        case Motion::Infall: {
            // Project an inclined spiral through a point lens. The outer image
            // bends around the Einstein radius instead of crossing the origin.
            const float Phi = Tau * (Direction + L.Turns*T*(.42f+.58f*T));
            const float Dist = L.Radius*(1.f-.985f*T*T)*(.69f+.31f*Radial);
            // A fixed, inclined orbit projected into the current lens plane.
            const Vec A0{.894f,.36f,.268f}, B0{-.134f,-.352f,.926f}, E0{-.428f,.863f,.267f};
            const Vec P=(A0*Cos(Phi)+B0*(S*Sin(Phi)+.021f*Noise)+E0*(Sin(Phi)*Root(1.f-S*S)))*Dist;
            const float X=P.Dot(Camera.Right),Y=P.Dot(Camera.Up);
            const float H = L.Height*(1.f+.024f*Noise);
            const float M = Scale*.5f*(1.f+Root(1.f+4.f*H*H/(X*X+Y*Y+.001f)));
            const float Tilt = .025f*Noise;
            return Camera.Right*((X*Cos(Tilt)-Y*Sin(Tilt))*M)
                 + Camera.Up*((X*Sin(Tilt)+Y*Cos(Tilt))*M) + Vec{0,0,L.Offset};
        }
        case Motion::Debris:
        case Motion::Rock:
        case Motion::Volume:
        case Motion::Shader:
        case Motion::Horizon:
        case Motion::Wave:
        case Motion::Fireball:
        case Motion::Ground:
        case Motion::Ice:
            break; // Sampled separately.
        case Motion::Bolt: {
            const float B=Clamp01((T-.04f-.32f*Phase)*1.63f);
            const float J=float(int(Clock*9.f));
            const float Fork=L.Radius*S*Noise*B;
            const float Jitter=L.Radius*T*(1.17f-T);
            const float Jag=L.Radius*(.16f*S+.014f)*Sin(81.f*T+Direction*17.f+J*3.f)*Fade(T*4.f);
            return {Fork+Jitter*(.74f*Sin(9.f*T+J)+.38f*Sin(37.f*T+J))+Jag,
                    Fork*Cos(Direction*Tau)+.29f*Jitter*Cos(19.f*T-J),L.Offset+L.Height*T*(1.f-S*Radial*.85f)+.65f*Jag};
        }
        case Motion::Arc:
            return {L.Radius*(T-1.f),L.Radius*S*Noise*.17f,
                    L.Offset+4.f*T*(1.f-T)*L.Height*(1.f+.26f*Noise*S)};
        case Motion::Surge:
            A=Tau*(Band+.08f*S*Noise+T*L.Turns);
            R*=(1.f-.94f*T*T);
            Z=L.Height*(.072f*Sin(T*12.f+Direction*2.f)+T*T*T+.22f*Sin(3.14f*T)*Radial);
            break;
        }
        float FinalZ=Z+L.Offset+.5f*L.Gravity*D*D;
        if (L.Path==Motion::Nova && L.Gravity<0 && L.Offset>=0 && FinalZ<0) FinalZ=-FinalZ*.14f*(1.f-T);
        return {R * Cos(A), R * Sin(A), FinalZ};
    }
};
inline Vec Side(Vec Delta, View Camera) {
    const float X = Delta.Dot(Camera.Right), Y = Delta.Dot(Camera.Up);
    return (Camera.Up*X - Camera.Right*Y) * (1.f/Root(X*X + Y*Y + 1.e-10f));
}

// A fixed number of vertices per layer lets the UE renderer reuse the index buffer.
// U spans the width. V is [-1,1] for billboards or [0,1] for the whole ribbon.
template<class Sink>
inline void Sample(const Layer& source, unsigned Seed, float Time, View Camera, Sink&& Emit) {
    const float TimeBeforeKeys=Time;
    const Layer L=source.Animated(Time);
    const bool Ribbon = L.Trail > 0.f;
    const bool Burst = L.Path == Motion::Burst || L.Path == Motion::Nova;
    const bool Infall = L.Path == Motion::Infall;
    const float Local = Time-L.Delay;
    const float Clock = Clamp01(Local/L.Life);
    const float Mass = Fade(Clock*6.f)*(1.f-Fade((Clock-.745f)/.255f));
    const bool Custom = L.Path == Motion::Shader;
    const bool Horizon = L.Path == Motion::Horizon;
    const bool Wave = L.Path == Motion::Wave;
    const bool Curved = (Custom || Wave) && L.Profile != 2;
    const int Quads = Curved && L.Count>0 ? SurfaceQuads : L.Count*(Ribbon?TrailSteps:1);
    if (!Quads) return;
    const bool Ground=L.Path==Motion::Ground, Fire=L.Path==Motion::Fireball, Ice=L.Path==Motion::Ice;
    const bool Bolt=L.Path==Motion::Bolt, Flight=L.Path==Motion::Arc || L.Path==Motion::Surge;
    if (Local<0.f || ((Infall||Custom||Horizon||Wave||Ground||Fire||Ice||Bolt||Flight) && Clock>=1.f)) {
        for(int Q=0;Q<Quads;++Q) Emit(Vertex{},Vertex{},Vertex{},Vertex{});
        return;
    }
    if (Custom || Horizon || Wave || Ground) {
        const float D = 1.f-Clock;
        const float R = L.Radius*(Custom ? 1.f : Horizon ? 3.95f*Mass : Ground ? .52f+.48f*Fade(Clock*6.f) : 1.12f*(1.f-D*D*D));
        const int Mount=Custom?static_cast<int>(L.Sprite)/32:0;
        Vec X{R,0,0}, Y{0,0,R}, C{0,0,L.Offset};
        if(Ground||Mount==1||(Wave&&L.Sprite!=Shape::Mist)) Y=Vec{0,R,0};
        if(Mount==3) X=Vec{0,R,0};
        if(Mount==2 && !Curved) {X=Camera.Right*R;Y=Camera.Up*R;}
        if(Horizon) {
            float x=Camera.Right.Dot(DiskAxis), y=Camera.Up.Dot(DiskAxis);
            if(x*x+y*y<1.e-6f) {x=0;y=1;}
            float scale=R/Root(x*x+y*y);
            X=(Camera.Right*y-Camera.Up*x)*scale;
            Y=(Camera.Up*y+Camera.Right*x)*scale;
        }
        const float E = L.Glow*(Custom ? 1.f : Horizon ? Fade(Mass*8.f) : Ground ? Fade(Clock*9.f)*Fade(D*1.6f) : Fade(Clock*45.f)*D*D);
        const float TintTime = Custom ? L.Curve(2,Clamp01((TimeBeforeKeys-L.Delay)/L.Life),Clock) : Clock;
        const Vec Tint = Custom ? Vec{.5f,0,TintTime} : L.Start*D+L.End*Clock;
        // Shader layers store their compiled program index in the sprite slot.
        const float Style = (Custom ? 16.f+float(static_cast<int>(L.Sprite)%32) : Horizon ? 8.f : Ground ? 11.f : L.Sprite==Shape::Mist ? 14.f : 9.f)+Clock*.875f*(Horizon?Clamp01(L.Life*.29f):1.f);
        if(Curved) {
            const Vec Z = Mount==3 ? Vec{R,0,0} : (Mount==1 || (Wave&&L.Sprite!=Shape::Mist)) ? Vec{0,0,R} : Vec{0,R,0};
            SurfaceMesh(C,X,Y,Z,Tint,E,Style,L.Profile,L.Depth,Clock*Tau,Clock*Tau*L.Turns,Custom,Emit);
            return;
        }
        Emit(Vertex{C-X-Y,-1,-1,Tint,E,Style},Vertex{C+X-Y,1,-1,Tint,E,Style},
             Vertex{C+X+Y,1,1,Tint,E,Style},Vertex{C-X+Y,-1,1,Tint,E,Style});
        for(int Q=1;Q<Quads;++Q) Emit(Vertex{},Vertex{},Vertex{},Vertex{});
        return;
    }
    for (int I = 0; I < L.Count; ++I) {
        const unsigned Id = Seed + static_cast<unsigned>(I) * 13u;
        const Particle P{Random(Id), Random(Id+1), Random(Id+2),
            Random(Id+3)*2.f-1.f, Random(Id+4), float(I%3)/3.f};
        if (Fire||Ice) {
            const float T=Clamp01((Clock-.18f*P.Phase*L.Spread)/(1.f-.18f*P.Phase*L.Spread));
            const float A=Tau*P.Direction;
            const float Extent=L.Radius*Root(P.Radial)*(.34f+.66f*L.Spread);
            const float Growth=Fade(T*(Ice?4.5f:3.5f));
            const float R=Extent*(Ice?1.f:Growth);
            const float H=L.Height*(1.f-.54f*P.Radial+.28f*P.Noise);
            const float Width=L.Size*(.55f+.65f*P.Bright);
            const Vec Axis{Cos(A),Sin(A),0};
            const Vec Rise=Ice?(Axis*(R*.45f)+Vec{0,0,H*.5f})*(Growth*Fade((1.f-T)*5.f)):Vec{0,0,0};
            const Vec C=Axis*R+Vec{0,0,L.Offset+(Fire?H*(.24f*Growth+T*T):0.f)}+Rise;
            const Vec X=Ice?Side(Rise,Camera)*Width:Camera.Right*(Width*Root(Growth)*(.82f+.55f*T));
            const Vec Y=Ice?Rise:Camera.Up*(Width*Root(Growth)*(.87f+.64f*T));
            const float E=L.Glow*(.65f+.55f*P.Bright);
            const Vec RGB=(L.Start*(1.f-T)+L.End*T)*(.78f+.22f*P.Bright);
            const float Style=(Fire?10.f:12.f)+T*.875f;
            Emit(Vertex{C-X-Y,-1,-1,RGB,E,Style},Vertex{C+X-Y,1,-1,RGB,E,Style},
                 Vertex{C+X+Y,1,1,RGB,E,Style},Vertex{C-X+Y,-1,1,RGB,E,Style});
            for(int J=1;Ribbon&&J<TrailSteps;++J) Emit(Vertex{},Vertex{},Vertex{},Vertex{});
            continue;
        }
        const float Age = Burst ? Clamp01(Local/L.Life - .085f*P.Phase*L.Spread)
                         : Bolt ? 1.f
                         : Flight ? Clamp01((Clock-P.Phase*L.Spread*.46f)/(1.f-L.Spread*.46f))
                         : Infall ? Fract(P.Phase+Clock*(1.3f+.46f*P.Radial)+.7f*Clock*Clock*Clock*Clock)
                                  : Fract(Local/L.Life + P.Phase);
        const float Envelope = Bolt ? Fade(Clock*100.f)*Fade((1.f-Clock)*2.2f)*(.27f+.73f*Random(Id+unsigned(Clock*20.f))) :
            Fade(Age*(Burst ? 80.f : 9.f))*Fade((1.f-Age)*(Infall||Flight ? 14.f:4.f))
            * (Infall ? Fade(Mass*3.f) : 1.f);
        const float Width = (Bolt ? L.Size+6.f : L.Size) * (.55f+.75f*P.Bright) * (.65f+.35f*Envelope)*(Infall?Root(Mass):1.f);
        const float Energy = L.Glow * Envelope * (.35f+.85f*P.Bright);
        const Vec RGB = L.Start*(1.f-Age) + L.End*Age;
        const auto At=[&](float T){return P.At(L,T,Camera,Mass,Clock);};
        const Vec Head = At(Age);
        if (!Ribbon) {
            const Vec X = Camera.Right*Width;
            const Vec Y = Camera.Up*Width;
            const float Style = static_cast<float>(L.Sprite);
            Emit(Vertex{Head-X-Y,-1,-1,RGB,Energy,Style}, Vertex{Head+X-Y,1,-1,RGB,Energy,Style},
                 Vertex{Head+X+Y,1,1,RGB,Energy,Style}, Vertex{Head-X+Y,-1,1,RGB,Energy,Style});
            continue;
        }
        const float Length = Bolt?1.f:(L.Trail/L.Life < Age ? L.Trail/L.Life : Age);
        Vec Start = Head;
        Vec Ahead = At(Age-Length/TrailSteps);
        Vec Edge = Side(Head-Ahead, Camera)*Width;
        for (int J=0; J<TrailSteps; ++J) {
            const float U = float(J)/TrailSteps, V = float(J+1)/TrailSteps;
            const Vec End = Ahead;
            if (J+1<TrailSteps) Ahead=At(Age-Length*(float(J+2)/TrailSteps));
            const Vec Next = Side(Start-Ahead, Camera)*(Width*(1.f-.68f*V));
            const float Style = Bolt?13.f+.86f*P.Direction:4.f + static_cast<float>(L.Sprite);
            Emit(Vertex{Start-Edge,-1,U,RGB,Energy,Style}, Vertex{Start+Edge,1,U,RGB,Energy,Style},
                 Vertex{End+Next,1,V,RGB,Energy,Style}, Vertex{End-Next,-1,V,RGB,Energy,Style});
            Start = End;
            Edge = Next;
        }
    }
}
} // namespace TsubuNova
