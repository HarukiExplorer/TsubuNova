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
// BEGIN GENERATED RUNTIME
// Generated from web/runtime-schema.mjs.
enum class Motion : int { Vortex, Orbit, Burst, Fountain, Rain, Drift, Infall, Horizon, Wave, Nova, Fireball, Ground, Ice, Bolt, Arc, Surge, Shader, Rock, Volume, Debris, Beam, Blade, Gather };
enum class Shape : int { Spark, Star, Mist, Shard, Dust, Petal };
namespace ProfileId {
    constexpr int Shell = 0;
    constexpr int Petals = 1;
    constexpr int Plane = 2;
}
namespace ChannelId {
    constexpr int Glow = 0;
    constexpr int Scale = 1;
    constexpr int Color = 2;
    constexpr int Progress = 3;
    constexpr int Heat = 4;
}
constexpr int BladeHistory = 96;
constexpr int BladeSteps = 48;
constexpr int BladeQuads = 144;
constexpr int BeamSections = 32;
constexpr int BeamSides = 16;
constexpr int BeamRings = 3;
constexpr int BeamSparks = 24;
constexpr int BeamQuads = 573;
constexpr int MaxLayers = 24;
constexpr int MaxParticles = 8192;
constexpr int MaxKeys = 32;
constexpr int MaxSpatial = 6;
constexpr int MaxTextures = 3;
constexpr int MaxSpatialQuads = 3072;
constexpr int RockQuads = 1536;
constexpr int TrailSteps = 8;
constexpr int SurfaceSectors = 96;
constexpr int SurfaceRings = 12;
constexpr int TextureSteps = 64;
constexpr int ShaderSlots = 32;
constexpr int RockShaderBase = 128;
constexpr int FacingFlag = 256;
constexpr int ProfileStride = 4;
constexpr int MediumSectors = 72;
constexpr int MediumRings = 12;
constexpr int LowSectors = 64;
constexpr int LowRings = 8;
constexpr int GridMedium = 1;
constexpr int GridLow = 2;
constexpr int GridAuto = 3;
constexpr int GridCompact = 4;
// END GENERATED RUNTIME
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
struct Key { int Channel; float At,Value; int Smooth; };
struct LightRig {
    float X, Y, Z, Key, Fill, Rim, Power, Px, Py, Pz, Reach, Pulse;
};
struct ForceField {
    float WindX, WindY, WindZ, Drag, Pull, Spin, Gust, Range, X, Y, Z, FloorZ, Sphere, Bounce, Friction, Ground;
    const float* Surface=nullptr;
    int SurfaceSize=0;
};
struct Travel {
    bool Active;
    Vec From, To;
    float Lift;
    bool AimedArc=false;
    Vec Outgoing{},Incoming{};
};
struct BladeMark { float Time; Vec Grip, Tip; };
struct BladePath { const BladeMark* Marks=nullptr; int Count=0; };
struct LayerPose {
    bool Active=false;
    Vec Center{};
    float Scale=1.f;
    Vec X{},Y{},Z{};
    Vec Local(Vec D) const { return {D.Dot(X),D.Dot(Y),D.Dot(Z)}; }
    Vec Vector(Vec D) const { return (X*D.X+Y*D.Y+Z*D.Z)*Scale; }
    Vec World(Vec P,float Offset) const {
        P.Z-=Offset;
        P=Center+Vector(P);
        P.Z+=Offset;
        return P;
    }
};
struct TextureFlow {
    int Tiles=0,SpeedU=0,SpeedV=0;
    float Ripple=0.f;
    bool Mirror=false;
};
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
    ForceField Forces{};
    LightRig Lights{};
    float Scale=1.f,Thermal=1.f;
    const float* MeshPoints=nullptr;
    const int* MeshIndices=nullptr;
    int MeshSize=0, MeshFaces=0;
    const unsigned char* Texture=nullptr;
    Travel Route{};
    LayerPose Pose{};
    TextureFlow Flow{};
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
                if(a.Smooth==1) f=f*f*(3.0f-2.0f*f);
                else if(a.Smooth>1 && f>0.0f && f<1.0f) {
                    // A packed cubic segment uses four unsigned percentage
                    // controls in the existing integer easing slot.
                    int bits=a.Smooth-2;
                    float x1=(bits&127)*0.01f,y1=((bits>>7)&127)*0.01f;
                    float x2=((bits>>14)&127)*0.01f,y2=((bits>>21)&127)*0.01f;
                    float lo=0.0f,hi=1.0f,u=0.5f;
                    for(int j=0;j<22;j++) {
                        u=(lo+hi)*0.5f;
                        float x=3.0f*u*(1.0f-u)*((1.0f-u)*x1+u*x2)+u*u*u;
                        if(x==f) break;
                        if(x<f) lo=u;else hi=u;
                    }
                    f=3.0f*u*(1.0f-u)*((1.0f-u)*y1+u*y2)+u*u*u;
                }
                return a.Value+(point.Value-a.Value)*f;
            }
            previous=i;
        }
        return previous<0?fallback:Keys[previous].Value;
    }
    // Travel moves the whole emitter. Keep it on the unwarped event clock
    // so a progress curve on a spark cannot move the point of contact.
    Vec Translation(float time) const {
        float u=(time-Delay)/Life;
        u=u<0.0f?0.0f:u>1.0f?1.0f:u;
        Vec p=Route.From*(1.0f-u)+Route.To*u;
        p.Z+=4.0f*Route.Lift*u*(1.0f-u);
        float d=1.0f-u;
        return p+Route.Outgoing*(3.0f*d*d*u)+Route.Incoming*(3.0f*d*u*u);
    }
    Layer Animated(float& time) const {
        Layer l=*this;
        if(KeyCount==0||time<Delay) return l;
        float t=(time-Delay)/Life;
        int path=static_cast<int>(Path);
        int cycle=(path<=static_cast<int>(Motion::Drift)&&path!=static_cast<int>(Motion::Burst))?(int)t:0;
        t=t-cycle;
        if(t>1.0f) t=1.0f;
        float progress=Curve(ChannelId::Progress,t,-1.0f);
        if(progress>=0.0f&&time<Delay+(cycle+1)*Life) time=Delay+(cycle+progress)*Life;
        l.Glow*=Curve(ChannelId::Glow,t,1.0f);
        if(path==static_cast<int>(Motion::Rock) && l.Glow==0.0f) l.Glow=0.000001f;
        l.Scale=Curve(ChannelId::Scale,t,1.0f);
        if(path==static_cast<int>(Motion::Horizon)||path==static_cast<int>(Motion::Wave)||path==static_cast<int>(Motion::Ground)||path==static_cast<int>(Motion::Shader)) l.Radius*=l.Scale;
        else if(path!=static_cast<int>(Motion::Volume)) l.Size*=l.Scale;
        float mix=Curve(ChannelId::Color,t,-1.0f);
        if(mix>=0.0f) l.Start=l.End=Start*(1.0f-mix)+End*mix;
        l.Thermal=Curve(ChannelId::Heat,t,1.0f);
        return l;
    }
    // END GENERATED ANIMATION
};
// Local centimetres, with Z pointing up. Never mutate the shared library.
// A targeted Cast starts at the instance origin. Its impact and the focus
// of any other effect follow the target even when the radius changes.
enum class CastBinding { Fixed, Origin, Projectile, Trail };
#if !defined(__wasm__)
// Indices match web/skill.mjs. Bindings are immutable clip data. Each
// actor owns a separate state, even if its flight has already ended.
struct SkillState {
    int Stage=0;
    float Power=0.f, Intensity=1.f, Radius=1.f, Volume=1.f;
    bool Waiting() const {return Stage==2;}
};
struct SkillBinding {
    float Seconds=0.f, Intensity=1.f, Radius=1.f, Volume=1.f;
    int Routes[6]{};
    void Mix(SkillState& State,float Held) const {
        State.Power=Clamp01(Held/Seconds);
        State.Intensity=Intensity*(.52f+.48f*State.Power);
        State.Radius=Radius*(.72f+.28f*State.Power);
        State.Volume=Volume*(.48f+.52f*State.Power);
    }
    bool Update(SkillState& State,float Held) const {
        if (State.Stage!=1 || Seconds<=0.f || !std::isfinite(Held) || Held<0.f) return false;
        Mix(State,Held);
        return true;
    }
    int Enter(SkillState& State,const char* Signal,float Held,int Count) const {
        if (!Signal || Seconds<=0.f || Held<0.f || !std::isfinite(Held)) return -1;
        const char* Names[]={"charge","release","hit","guard","ground","cancel"};
        int Stage=0;
        for (int I=0;I<6;++I) {
            int J=0;
            while (Names[I][J] && Signal[J]==Names[I][J]) ++J;
            if (!Names[I][J] && !Signal[J]) {Stage=I+1;break;}
        }
        const int Prev=State.Stage;
        const bool Valid=Stage==1 ? Prev==0||Prev>=3 :
            Prev==1 ? Stage==2||Stage==6 : Prev==2&&Stage>=3;
        if (!Valid) return -1;
        const int Index=Routes[Stage-1];
        if (Index<0 || Index>=Count) return -1;
        if (Stage==1 || Prev==1) Mix(State,Stage==1?0.f:Held);
        State.Stage=Stage;
        return Index;
    }
};
#endif

struct Placement {
    float Radius, Pivot;
    Vec Offset, Launch{}, Side{};
    bool Aim, AimBeam;
    Placement(float Scale,float Focus,bool Cast,bool Targeted,Vec Target)
        : Radius(Scale), Pivot(Focus), Aim(Cast&&Targeted), AimBeam(!Cast&&Targeted) {
        Offset=Targeted?Target-Vec{0,0,Focus*Scale}:Vec{0,0,Focus*(1.f-Scale)};
        if(Targeted) Launch=Target*(-1.f/Scale);
        if(Aim) {
            const float D=Root(Target.X*Target.X+Target.Y*Target.Y);
            Side=D>.001f?Vec{-Target.Y/D,Target.X/D,0}:Vec{0,1,0};
        }
    }
    Vec Point(Vec P) const {return P*Radius+Offset;}
    Vec Unplace(Vec P) const {return (P-Offset)*(1.f/Radius);}
    Layer Bind(Layer L,CastBinding Binding) const {
        // Only a standalone beam spans origin to target. Beams attached
        // to a Cast impact stay in the impact's local coordinate system.
        if(AimBeam&&L.Path==Motion::Beam) {
            if(L.Pose.Active) L.Size*=L.Pose.Scale;
            L.Pose={};
            L.Offset=Pivot;
            L.Route={true,Launch,Vec{},0.f};
            return L;
        }
        if(!Aim||Binding==CastBinding::Fixed) return L;
        // A targeted emitter is attached to the game instance.
        L.Pose={};
        if(Binding!=CastBinding::Trail) {
            L.Route.From=Launch;
            L.Route.To=Binding==CastBinding::Origin?Launch:Vec{};
        } else {
            // Trail samples each have their own age. Bend the centreline
            // before building camera-facing edges to keep their width.
            L.Route={false,Launch,Side,0.f,true};
        }
        return L;
    }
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
inline void PlaceQuad(const Layer& L,Vertex& A,Vertex& B,Vertex& C,Vertex& D) {
    if(!L.Pose.Active) return;
    if(A.Energy==0.f&&B.Energy==0.f&&C.Energy==0.f&&D.Energy==0.f) return;
    A.Position=L.Pose.World(A.Position,L.Offset); B.Position=L.Pose.World(B.Position,L.Offset);
    C.Position=L.Pose.World(C.Position,L.Offset); D.Position=L.Pose.World(D.Position,L.Offset);
}
    // BEGIN GENERATED SURFACES
    // Two hemispheres use the same disc chart. The petals profile folds each
    // chart from its root, so a single azimuth can have several depths. There
    // is no camera input. Closing the seam at angle zero keeps the edges exact.
    constexpr int SurfaceQuads = 2*SurfaceSectors*SurfaceRings;

    // The low two profile bits preserve the existing shape ID. A fixed
    // grid uses fewer slots in exported clips. Auto morphs the intermediate
    // vertices into their neighbours and keeps the clip's offsets stable.
    inline int SectorsFor(int grid) {
        return grid==GridCompact?SurfaceSectors/2:
               grid==GridLow?LowSectors:
               grid==GridMedium?MediumSectors:SurfaceSectors;
    }
    inline int RingsFor(int grid) {
        return grid==GridCompact?SurfaceRings/2:
               grid==GridLow?LowRings:
               grid==GridMedium?MediumRings:SurfaceRings;
    }
    inline int QuadsForSurface(int profile) {
        int grid=profile/ProfileStride;
        return 2*SectorsFor(grid)*RingsFor(grid);
    }

    // Vertex colours carry the premultiplied drawing so one small RGB grid
    // works in every player without extra samplers, file IO or image codecs.
    constexpr int TextureQuads = TextureSteps*TextureSteps;

    // Use one grid period in repeating mode. Mirroring takes a round trip.
    // Pixel coordinates stay bounded by the public tile and speed limits.
    inline float FlowPosition(float x,bool mirror) {
        int last=TextureSteps;
        int period=mirror?2*last:last+1;
        if(!(x>-4096.0f&&x<4096.0f)) return 0.0f;
        x-=period*(int)(x/period);
        if(x<0.0f) x+=period;
        if(x>=period) return 0.0f;
        return mirror&&x>last?period-x:x;
    }
    inline Vec GridPixel(const unsigned char* pixels,int row,int column) {
        int p=(row*(TextureSteps+1)+column)*3;
        return Vec{(float)pixels[p],(float)pixels[p+1],(float)pixels[p+2]};
    }
    inline Vec FlowPixel(const unsigned char* pixels,TextureFlow flow,int row,int column,float phase) {
        if(flow.Tiles==0) return GridPixel(pixels,row,column);
        int width=TextureSteps;
        float distance=(flow.Mirror?width*2:width+1)*phase/Tau;
        float x=(float)column*flow.Tiles-flow.SpeedU*distance;
        float y=(float)row*flow.Tiles+flow.SpeedV*distance;
        if(flow.Ripple>0.0f) {
            float displacement=0.0625f*width*flow.Ripple*(1.0f-Cos(phase));
            x+=displacement*Sin(2.0f*Tau*row/width+phase);
            y+=displacement*Cos(Tau*column/width+phase);
        }
        x=FlowPosition(x,flow.Mirror);
        y=FlowPosition(y,flow.Mirror);
        int x0=(int)x,y0=(int)y;
        int x1=x0==width?0:x0+1,y1=y0==width?0:y0+1;
        float u=x-x0,v=y-y0;
        Vec a=GridPixel(pixels,y0,x0)*(1.0f-u)+GridPixel(pixels,y0,x1)*u;
        Vec b=GridPixel(pixels,y1,x0)*(1.0f-u)+GridPixel(pixels,y1,x1)*u;
        return a*(1.0f-v)+b*v;
    }

    inline Vertex TexturePoint(Vec center,Vec axisX,Vec axisY,Vec axisZ,Vec tint,
            float energy,float style,int profile,float depth,float phase,
            const unsigned char* pixels,TextureFlow flow,float side,int column,int row) {
        float u=2.0f*column/TextureSteps-1.0f,v=1.0f-2.0f*row/TextureSteps;
        Vec sampleColor=FlowPixel(pixels,flow,row,column,phase);
        Vec rgb=Vec{tint.X*sampleColor.X,tint.Y*sampleColor.Y,tint.Z*sampleColor.Z};
        float x=u,y=v,h=0.0f;
        if(profile!=ProfileId::Plane) {
            // Map the square to two hemispheres with a shared equator.
            x*=Root(1.0f-0.5f*v*v);
            y*=Root(1.0f-0.5f*u*u);
            h=depth*side*Root((1.0f-u*u)*(1.0f-v*v));
            if(profile==ProfileId::Petals) h*=0.65f+0.35f*Cos(7.0f*x+phase)*Sin(6.0f*y+phase);
        }
        Vec position=center+axisX*x+axisY*y+axisZ*h;
        return Vertex{position,u,v,rgb,energy,style};
    }
    template<class Sink> inline void TextureMesh(Vec center,Vec axisX,Vec axisY,Vec axisZ,Vec tint,float energy,float style,
            int profile,float depth,float phase,float spin,const unsigned char* pixels,TextureFlow flow,Sink& Emit) {
        Vec hor=axisX*Cos(spin)+axisY*Sin(spin),ver=axisY*Cos(spin)-axisX*Sin(spin);
        tint=tint*(1.0f/255.0f);
        if(profile!=ProfileId::Plane) energy*=0.5f;
        for(int side=profile==ProfileId::Plane?1:-1;side<=1;side+=2) {
            for(int row=0;row<TextureSteps;row++) {
                Vertex a=TexturePoint(center,hor,ver,axisZ,tint,energy,style,profile,depth,phase,pixels,flow,side,0,row+1);
                Vertex d=TexturePoint(center,hor,ver,axisZ,tint,energy,style,profile,depth,phase,pixels,flow,side,0,row);
                for(int column=1;column<=TextureSteps;column++) {
                    Vertex b=TexturePoint(center,hor,ver,axisZ,tint,energy,style,profile,depth,phase,pixels,flow,side,column,row+1);
                    Vertex c=TexturePoint(center,hor,ver,axisZ,tint,energy,style,profile,depth,phase,pixels,flow,side,column,row);
                    Emit(a,b,c,d);
                    a=b;d=c;
                }
            }
        }
    }

    inline Vertex SurfacePoint(Vec center,Vec axisX,Vec axisY,Vec axisZ,Vec tint,
            float energy,float style,int profile,float depth,float phase,float spin,
            float side,int sector,int ring,bool shader,int sectors,int rings,float morph,Vec eye,bool facing) {
        float uGrid=sector-(sector%2)*morph;
        float vGrid=ring-(ring%2)*morph;
        float a=sector==sectors?0.0f:Tau*uGrid/sectors;
        float f=vGrid/rings;
        float h,r,uv,angle=a+spin;
        float radial=0.0f,tangent=0.0f,axial=0.0f;
        if(profile==ProfileId::Petals) {
            float wave=Cos(3.0f*(a+0.50f*f)+phase+0.18f*Sin(6.0f*f+phase)+side*0.58f);
            float tilt=depth*(0.55f+0.62f*wave+0.06f*f)*(0.23f+0.77f*Fade(f*3.4f));
            uv=f;
            h=side*f*Sin(tilt);
            r=f*Cos(tilt);
            angle+=side*(0.04f+0.22f*f);
            if(facing) {
                // Analytic tangents of the folded sheet in the radial,
                // angular and axial basis. Divide the angle derivative by
                // f before crossing so it stays defined at the center.
                float bend=6.0f*f+phase;
                float dw=-Sin(3.0f*(a+0.50f*f)+phase+0.18f*Sin(bend)+side*0.58f);
                float ramp=0.23f+0.77f*Fade(f*3.4f);
                float k=f*3.4f;
                float slope=k>=1.0f?0.0f:0.77f*3.4f*6.0f*k*(1.0f-k);
                float phiA=side*depth*1.86f*dw*ramp;
                float phiF=side*depth*((0.62f*dw*(1.5f+1.08f*Cos(bend))+0.06f)*ramp
                             +(0.55f+0.62f*wave+0.06f*f)*slope);
                float twist=f*(phiF-side*0.22f*phiA);
                float c=Cos(tilt),s=side*Sin(tilt);
                radial=-c*(s+twist*c);
                tangent=-phiA;
                axial=c*(c-twist*s);
            }
        } else {
            float latitude=Tau*0.25f*f;
            uv=r=ring==rings?1.0f:Sin(latitude);
            h=ring==rings?0.0f:side*depth*Cos(latitude);
            if(facing) {radial=r*depth;axial=ring==rings?0.0f:side*Cos(latitude);}
        }
        // A pressure wave rolls out in three dimensions. Displace both
        // halves together to keep a continuous equator at the shock front.
        if(!shader&&profile==ProfileId::Shell)
            h+=depth*r*r*(0.23f*Sin(3.0f*a+phase)+0.12f*Cos(5.0f*a-phase));
        Vec position=center+axisX*(r*Cos(angle))+axisY*(r*Sin(angle))+axisZ*h;
        // Red carries signed depth in [0,1] on the same channel as a rock's
        // local Z. Blue carries the animated tint blend. Wave uses normal RGB.
        if(shader) tint.X=0.5f+0.25f*h;
        if(facing) {
            // Keep the signed dot until after raster interpolation. Taking
            // the absolute value here would split the rim at the silhouette.
            float ca=Cos(angle),sa=Sin(angle);
            Vec normal=axisX*(ca*radial-sa*tangent)+axisY*(sa*radial+ca*tangent)+axisZ*axial;
            float nn=normal.Dot(normal);
            tint.Y=nn>0.00000001f?0.5f+0.5f*normal.Dot(eye)/Root(nn):1.0f;
        }
        float u=uv*Cos(a),v=uv*Sin(a);
        if(!shader&&style>=14.0f) {
            // The legacy veil shader reads a skewed ellipse. Undo that
            // projection in its chart so the *mesh* sets its silhouette.
            float x=u,y=v/3.65f;
            u=0.946f*x-0.324f*y;
            v=0.324f*x+0.946f*y;
        }
        return Vertex{position,u,v,tint,energy*0.5f,style};
    }

    template<class Sink> inline void SurfaceMesh(Vec center,Vec axisX,Vec axisY,Vec axisZ,Vec tint,float energy,float style,
            int profile,float depth,float phase,float spin,bool shader,float lod,Vec eye,bool facing,Sink& Emit) {
        int grid=profile/ProfileStride;
        int sectors=SectorsFor(grid),rings=RingsFor(grid);
        int allocated=2*sectors*rings;
        profile%=ProfileStride;
        float morph=grid==GridAuto?Fade(lod):0.0f;
        if(morph>=1.0f) {
            sectors/=2;rings/=2;morph=0.0f;
        }
        if(!shader&&style>=14.0f) {
            Vec originalX=axisX;
            axisX=originalX*0.946f+axisY*0.324f;
            axisY=(axisY*0.946f-originalX*0.324f)*0.73f;
        }
        for(int side=-1;side<=1;side+=2) {
            for(int sector=0;sector<sectors;sector++) {
                Vertex a=SurfacePoint(center,axisX,axisY,axisZ,tint,energy,style,profile,depth,phase,spin,side,sector,0,shader,sectors,rings,morph,eye,facing);
                Vertex b=a;
                for(int ring=1;ring<=rings;ring++) {
                    Vertex d=SurfacePoint(center,axisX,axisY,axisZ,tint,energy,style,profile,depth,phase,spin,side,sector,ring,shader,sectors,rings,morph,eye,facing);
                    Vertex c=SurfacePoint(center,axisX,axisY,axisZ,tint,energy,style,profile,depth,phase,spin,side,sector+1,ring,shader,sectors,rings,morph,eye,facing);
                    Emit(a,b,c,d);
                    a=d;b=c;
                }
            }
        }
        int padding=allocated-2*sectors*rings;
        if(padding>0) {for(int i=0;i<padding;i++) Emit(Vertex{},Vertex{},Vertex{},Vertex{});}
    }

    // Four tapered faces and four cut tips use the same eight-quad
    // allocation as a trail. The mesh is independent of the camera.
    template<class Sink> inline void IceCrystal(Vec basePoint,Vec rise,Vec axis,float width,float phase,Vec tint,float energy,Vec right,Vec up,Sink& Emit) {
        Vec across=Vec{-axis.Y,axis.X,0.0f};
        float length=Root(rise.Dot(rise)+0.000001f);
        float tilt=rise.Dot(axis)/length;
        Vec along=Vec{axis.X*rise.Z/length,axis.Y*rise.Z/length,-tilt};
        float twist=Tau*phase;
        float shoulder=0.52f+0.16f*Sin(11.0f*phase);
        Vec tip=basePoint+rise*2.0f;
        Vec neck=basePoint+rise*(1.0f+shoulder);
        Vec source=Vec{-0.46f,0.41f,0.79f};
        for(int i=0;i<4;++i) {
            float a=twist+Tau*0.25f*i;
            Vec p=across*Cos(a)+along*Sin(a);
            Vec q=along*Cos(a)-across*Sin(a);
            Vec normal=(p+q)*0.70710678f;
            float incidence=normal.Dot(source);
            float viewX=normal.Dot(right),viewY=normal.Dot(up);
            float grazing=Fade(2.3f*(viewX*viewX+viewY*viewY-0.55f));
            float light=energy*(0.48f+0.31f*incidence+0.28f*grazing);
            Vec bottomA=basePoint+p*(0.58f*width),bottomB=basePoint+q*(0.58f*width);
            Vec topA=neck+p*width,topB=neck+q*width;
            Vertex v0=Vertex{bottomA,-1.0f,-1.0f,tint,light,15.25f};
            Vertex v1=Vertex{bottomB,1.0f,-1.0f,tint,light,15.25f};
            Vertex v2=Vertex{topB,1.0f,shoulder,tint,light,15.25f};
            Vertex v3=Vertex{topA,-1.0f,shoulder,tint,light,15.25f};
            Emit(v0,v1,v2,v3);
            float flash=energy*(0.87f-0.33f*incidence+0.26f*grazing);
            v0=Vertex{topA,-1.0f,shoulder,tint,flash,15.25f};
            v1=Vertex{topB,1.0f,shoulder,tint,flash,15.25f};
            v2=Vertex{tip,0.0f,1.0f,tint,flash,15.25f};
            v3=v2;
            Emit(v0,v1,v2,v3);
        }
    }

    // Keep the particle centres in emitter space as the camera moves.
    // Age samples the same path for a sprite and every section of its tail.
    inline Vec GatherPoint(float age,float life,float radius,float height,float offset,float spread,
                         float turns,float gravity,float direction,float radial,float noise,float phase) {
        float inward=1.0f-age*age;
        float range=(0.64f+0.36f*radial)*inward;
        float spin=turns*age*(0.29f+0.71f*age);
        float wobble=0.17f*spread*Sin(Tau*(phase+age));
        float angle=Tau*(direction+spin)+wobble;
        float latitude=noise*spread;
        float distance=radius*range*Root(1.0f-latitude*latitude);
        float z=height*range*(latitude+0.24f*Sin(2.0f*angle+phase*Tau));
        z+=0.5f*gravity*life*life*age*(1.0f-age);
        return Vec{Cos(angle)*distance,Sin(angle)*distance,z+offset};
    }

    // Use a common trunk, then separate toward persistent 3D fork endpoints.
    // All movement is continuous in time, even during a bright return stroke.
    inline Vec BoltPoint(float t,float clock,float radius,float height,float offset,float spread,
                       float phase,float heading,float reach,float noise) {
        float drift=0.49f*Sin(5.6f*clock)+0.11f*Sin(14.7f*clock);
        float bend=t*(1.0f-t);
        float fork=Fade((t-0.09f-0.32f*phase)*1.95f);
        float arc=Tau*heading+0.12f*Sin(7.1f*clock+phase*Tau);
        float branch=spread*(0.22f+0.68f*reach)*fork;
        float jag=fork*(0.025f+0.093f*spread)*Sin(41.0f*t+17.0f*phase+drift);
        float x=bend*(0.64f*Sin(10.7f*t+drift)+0.27f*Sin(29.6f*t-drift));
        float y=bend*(0.54f*Cos(12.5f*t-drift)+0.25f*Sin(23.8f*t+drift));
        float z=offset+height*t*(1.0f-0.43f*spread*fork*(noise+1.0f));
        return Vec{radius*(x+branch*Cos(arc)+jag),radius*(y+branch*Sin(arc)-0.58f*jag),z};
    }
    inline float BoltLight(float clock,float phase) {
        float flare=0.5f+0.5f*Cos(27.0f*clock+0.9f*phase+0.6f*Sin(13.0f*clock));
        float residual=0.31f+0.13f*Sin(12.0f*clock+Tau*phase);
        return Fade(clock*45.0f)*Fade((1.0f-clock)*2.6f)*(residual+0.67f*flare*flare);
    }

    // A petal slips sideways as it rolls. Its two local axes are perpendicular
    // even when viewed edge on, independently of the observer's camera.
    inline Vec PetalSlip(float age,float phase,float noise,float size,float spread) {
        float sway=Tau*(age*(1.7f+0.42f*noise)+phase);
        float a=Tau*phase+0.37f*Sin(0.72f*sway);
        float slip=size*spread*(2.45f*Sin(sway)+0.63f*Sin(2.1f*sway));
        return Vec{slip*Cos(a),slip*Sin(a),size*spread*0.48f*Cos(2.0f*sway)};
    }
    inline Vec PetalAxis(float age,float phase,float noise,float heading,float width,bool across) {
        float flutter=Tau*(phase+age*(1.55f+0.52f*noise));
        float yaw=Tau*heading+1.76f*age*noise+0.54f*Sin(flutter);
        float tilt=0.71f+0.87f*Sin(flutter+0.53f)+0.28f*Sin(2.63f*flutter);
        if(across) return Vec{-Sin(yaw)*width,Cos(yaw)*width,0.0f};
        return Vec{Cos(yaw)*Cos(tilt)*width,Sin(yaw)*Cos(tilt)*width,Sin(tilt)*width};
    }

    // Stable particle indices keep phases and force trajectories identical across
    // distances. Fade one sixth of the transition at a time, retiring the tail
    // first. Small accents, authored meshes, surfaces and gas are preserved.
    inline float ParticleWeight(int path,int count,int index,float lod) {
        if(!(lod>0.0f)||count<=12||!(path<=static_cast<int>(Motion::Infall)||path==static_cast<int>(Motion::Nova)||path==static_cast<int>(Motion::Gather)||path==static_cast<int>(Motion::Arc)||path==static_cast<int>(Motion::Surge))) return 1.0f;
        int floorCount=(count+3)/4;
        if(floorCount<12) floorCount=12;
        if(index<floorCount) return 1.0f;
        float rank=((float)(index-floorCount)+0.5f)/(count-floorCount);
        return Fade(6.0f*(1.0f-lod)-5.0f*rank);
    }

    // A beam joins two positions at the same instant. Travel provides
    // endpoints and an optional parabolic bend, never a second translation.
    inline Vec BeamCross(Vec a,Vec b) {
        return Vec{a.Y*b.Z-a.Z*b.Y,a.Z*b.X-a.X*b.Z,a.X*b.Y-a.Y*b.X};
    }
    inline Vec BeamUnit(Vec v,Vec fallback) {
        float d=v.Dot(v);
        return d>0.0000001f?v*(1.0f/Root(d)):fallback;
    }
    inline Vec BeamSide(Vec tangent,Vec right,Vec up) {
        return BeamUnit(up*tangent.Dot(right)-right*tangent.Dot(up),right);
    }
    inline Vec BeamPoint(Vec start,Vec span,Travel route,float t) {
        float d=1.0f-t;
        Vec p=start+span*t;
        p.Z+=4.0f*route.Lift*t*d;
        return p+route.Outgoing*(3.0f*d*d*t)+route.Incoming*(3.0f*d*t*t);
    }
    inline Vec BeamAxis(Vec span,Travel route,float t) {
        float d=1.0f-t;
        Vec tangent=span;
        tangent.Z+=4.0f*route.Lift*(1.0f-2.0f*t);
        tangent=tangent+route.Outgoing*(3.0f*d*(1.0f-3.0f*t))+route.Incoming*(3.0f*t*(2.0f-3.0f*t));
        return BeamUnit(tangent,BeamUnit(span,span));
    }
    // Project the previous radial direction onto the next tangent plane.
    // This avoids a pinched tube when the beam curves out of its initial plane.
    inline Vec BeamRadial(Vec axis,Vec preferred) {
        float z=axis.Z;
        Vec basis=Vec{0.0f,0.0f,1.0f};
        if(z>0.9f||z< -0.9f) basis=Vec{0.0f,1.0f,0.0f};
        Vec alt=BeamUnit(BeamCross(axis,basis),preferred);
        return BeamUnit(preferred-axis*preferred.Dot(axis),alt);
    }
    // The longitudinal coordinate is continuous across all sections. A
    // physical tube carries the spirals. Only the soft core faces the lens.
    template<class Sink> inline void BeamMesh(const Layer& l,int mode,float clock,float seed,Vec right,Vec up,Sink& Emit) {
        Vec from=Vec{-0.5f*l.Radius,0.0f,-0.5f*l.Height};
        Vec to=Vec{0.5f*l.Radius,0.0f,0.5f*l.Height};
        Travel route=l.Route;
        if(l.Route.Active) {
            from=route.From;to=route.To;
        }
        Vec span=to-from;
        from.Z+=l.Offset;
        float energy=l.Glow*Fade(32.0f*clock)*Fade(9.0f*(1.0f-clock));
        if(span.Dot(span)<0.000001f||energy<=0.0f||l.Size<=0.0f) {
            int padding=BeamQuads;
            for(int i=0;i<padding;i++) Emit(Vertex{},Vertex{},Vertex{},Vertex{});
            return;
        }
        float run=l.Trail>0.0f&&l.Trail<l.Life*0.75f?l.Trail:l.Life*0.75f;
        float reach=l.Trail<=0.0f?1.0f:Fade(clock*l.Life/run);
        float power=energy*(0.97f+0.03f*Sin(clock*Tau*11.0f));
        float size=l.Size*(0.76f+0.24f*Fade(clock*18.0f));
        float phase=0.875f*clock;
        float spread=l.Spread;
        Vec horizontal=Vec{-span.Y,span.X,0.0f};
        Vec east=Vec{1.0f,0.0f,0.0f};
        Vec xAxis=BeamUnit(horizontal,east);
        Vec p=from,dir=BeamAxis(span,route,0.0f);
        bool cubic=route.Outgoing.Dot(route.Outgoing)+route.Incoming.Dot(route.Incoming)>0.0f;
        if(cubic) xAxis=BeamRadial(dir,xAxis);
        Vec refAxis=xAxis;
        Vec yAxis=BeamCross(dir,xAxis);
        Vec edge=BeamSide(dir,right,up)*(size*4.0f);
        float r0=0.0f;
        for(int i=0;i<BeamSections;i++) {
            float s0=(float)i/BeamSections;
            float s1=(float)(i+1)/BeamSections;
            float t0=s0*reach,t1=s1*reach;
            Vec q=BeamPoint(from,span,route,t1);
            Vec forward=BeamAxis(span,route,t1);
            Vec next=BeamSide(forward,right,up)*(size*4.0f);
            Vec nextAxis=cubic?BeamRadial(forward,xAxis):xAxis;
            Vec normal=BeamCross(forward,nextAxis);
            float blend=0.5f*(t0+t1);
            Vec tint=l.Start*(1.0f-blend)+l.End*blend;
            float style=48.0f+mode+phase;
            Vertex a=Vertex{p-edge,-1.0f,s0,tint,power,style};
            Vertex b=Vertex{p+edge,1.0f,s0,tint,power,style};
            Vertex c=Vertex{q+next,1.0f,s1,tint,power,style};
            Vertex d=Vertex{q-next,-1.0f,s1,tint,power,style};
            Emit(a,b,c,d);

            float taper=Root(4.0f*s1*(1.0f-s1));
            float ripple=Sin(Tau*(2.0f*t1-3.0f*clock));
            float r1=size*taper*(0.45f+spread*(mode==0?0.7f:2.1f)+0.14f*ripple);
            float helix=power*spread*(mode==0?0.4f:1.0f);
            style=52.0f+mode+phase;
            Vec inner=p+xAxis*r0,outer=q+nextAxis*r1;
            for(int j=0;j<BeamSides;j++) {
                float u=(float)j/BeamSides,v=(float)(j+1)/BeamSides;
                float angle=v==1.0f?0.0f:Tau*v;
                float co=Cos(angle),si=Sin(angle);
                Vec innerNext=p+(xAxis*co+yAxis*si)*r0;
                Vec outerNext=q+(nextAxis*co+normal*si)*r1;
                a=Vertex{inner,u+t0*l.Turns,t0,tint,helix,style};
                b=Vertex{innerNext,v+t0*l.Turns,t0,tint,helix,style};
                c=Vertex{outerNext,v+t1*l.Turns,t1,tint,helix,style};
                d=Vertex{outer,u+t1*l.Turns,t1,tint,helix,style};
                Emit(a,b,c,d);
                inner=innerNext;outer=outerNext;
            }
            p=q;dir=forward;edge=next;xAxis=nextAxis;yAxis=normal;r0=r1;
        }

        // Both ends remain readable when the shaft foreshortens to a point.
        for(int i=0;i<2+BeamRings;i++) {
            bool ring=i>=2;
            float t=ring?(float)(i-2)/BeamRings+clock*2.0f:(float)i;
            if(ring) t=t-(int)t;
            float at=t*reach;
            Vec center=BeamPoint(from,span,route,at);
            float radius=size*(ring?(1.8f+spread*3.4f)*(0.7f+t*0.47f):i==0?6.2f:8.0f);
            Vec tangent=BeamAxis(span,route,at);
            Vec radial=cubic?BeamRadial(tangent,refAxis):refAxis;
            Vec x=(ring?radial:right)*radius;
            Vec y=(ring?BeamCross(tangent,radial):up)*radius;
            Vec tint=l.Start*(1.0f-at)+l.End*at;
            float e=ring?power*spread*Fade(t*6.0f)*Fade((1.0f-t)*4.0f)*(mode==0?0.14f:mode==3?1.25f:0.58f):power*(i==0?0.74f:1.0f);
            float style=(ring?57.0f:56.0f)+phase;
            Vertex a=Vertex{center-x-y,-1.0f,-1.0f,tint,e,style};
            Vertex b=Vertex{center+x-y,1.0f,-1.0f,tint,e,style};
            Vertex c=Vertex{center+x+y,1.0f,1.0f,tint,e,style};
            Vertex d=Vertex{center-x+y,-1.0f,1.0f,tint,e,style};
            Emit(a,b,c,d);
        }

        // Deterministic impact spray, sampled analytically for scrubbing.
        for(int i=0;i<BeamSparks;i++) {
            float age=clock*(3.0f+(i%5)*0.37f)+seed+0.618034f*i;
            age=age-(int)age;
            float theta=i*2.399963f+seed*Tau+clock*1.7f;
            Vec radial=xAxis*Cos(theta)+yAxis*Sin(theta);
            float speed=size*spread*(4.5f+1.4f*(i%7));
            Vec velocity=(radial-dir*(0.3f+0.24f*(i%6)))*speed;
            Vec end=p+velocity*(age*(1.0f-0.36f*age));
            Vec tail=end-velocity*(0.12f*Fade(age*9.0f));
            Vec width=BeamSide(velocity,right,up)*(size*0.24f);
            float e=power*spread*Fade(age*14.0f)*Fade(1.0f-age)*Fade((reach-0.93f)*15.0f);
            Vertex a=Vertex{end-width,-1.0f,0.0f,l.End,e,58.0f};
            Vertex b=Vertex{end+width,1.0f,0.0f,l.End,e,58.0f};
            Vertex c=Vertex{tail+width,1.0f,1.0f,l.End,e,58.0f};
            Vertex d=Vertex{tail-width,-1.0f,1.0f,l.End,e,58.0f};
            Emit(a,b,c,d);
        }
    }

    // Base and tip at one instant of a preview swing, in local centimetres.
    // The surface spans both points at each sample, independent of the eye.
    inline Vec BladePoint(const Layer& l,float age,float radial) {
        float u=age/l.Life;
        float t=u*u*(3.0f-2.0f*u);
        float angle=Tau*l.Turns*(t-0.5f);
        float x=Sin(angle),y=Cos(angle);
        float arm=l.Radius*radial;
        float rise=l.Height*(t-0.5f);
        float arc=0.5f*l.Gravity*age*(age-l.Life);
        float z=l.Offset+rise+arc+arm*(0.31f*y+0.13f*Sin(angle*2.0f));
        return Vec{arm*x,arm*y*0.95f-l.Radius*0.31f,z};
    }

    // Bind the same 3D cross-section to a history of world-space sockets.
    // History is measured on the game clock, independently of time remapping.
    inline Vec BladePosition(const Layer& l,BladePath path,float age,float radial) {
        if(path.Count==0) return BladePoint(l,age,radial);
        float at=l.Delay+age;
        int lo=0,hi=path.Count-1;
        while(hi-lo>1) {
            int mid=(lo+hi)/2;
            if(path.Marks[mid].Time<at) lo=mid;
            else hi=mid;
        }
        BladeMark a=path.Marks[lo],b=path.Marks[hi];
        float dt=b.Time-a.Time;
        float blend=dt>0.000001f?(at-a.Time)/dt:0.0f;
        if(blend<0.0f) blend=0.0f;
        if(blend>1.0f) blend=1.0f;
        Vec root=a.Grip+(b.Grip-a.Grip)*blend;
        Vec tip=a.Tip+(b.Tip-a.Tip)*blend;
        return root+(tip-root)*radial;
    }

    // One continuous sheet and two soft edge strips. The latter remain
    // visible at grazing angles and use the same tangent as the moving edge.
    template<class Sink> inline void BladeMesh(const Layer& l,int mode,float clock,Vec right,Vec up,BladePath path,float time,Sink& Emit) {
        float head=path.Count>0?time-l.Delay:clock*l.Life;
        float span=l.Trail>0.0f?l.Trail:0.25f*l.Life;
        float strength=l.Glow*Fade(clock*14.0f)*Fade(6.0f*(1.0f-clock));
        float inner=0.92f-l.Spread*0.84f;
        float phase=clock*0.875f;
        Vec oldRoot=BladePosition(l,path,head,inner);
        Vec oldTip=BladePosition(l,path,head,1.0f);
        Vec oldSide=right;
        for(int i=0;i<BladeSteps;i++) {
            float v=(float)i/BladeSteps;
            float w=(float)(i+1)/BladeSteps;
            float age=head-span*w;
            Vec root=BladePosition(l,path,age>0.0f?age:0.0f,inner);
            Vec tip=BladePosition(l,path,age>0.0f?age:0.0f,1.0f);
            Vec motion=oldTip-tip;
            Vec handle=oldRoot-root;
            if(path.Count>0&&handle.Dot(handle)>motion.Dot(motion)) motion=handle;
            Vec side=BeamSide(motion,right,up);
            if(i==0) oldSide=side;
            if(side.Dot(oldSide)<0.0f) side=side*(-1.0f);
            float power=motion.Dot(motion)>0.0000001f?strength:0.0f;
            float fade=1.0f-Fade(v);
            Vec tint=l.Start*fade+l.End*(1.0f-fade);
            float style=59.0f+phase;
            float body=power*(mode==0?0.75f:mode==2?1.28f:1.0f);
            Vertex a=Vertex{oldRoot,0.0f,v,tint,body,style};
            Vertex b=Vertex{oldTip,1.0f,v,tint,body,style};
            Vertex c=Vertex{tip,1.0f,w,tint,body,style};
            Vertex d=Vertex{root,0.0f,w,tint,body,style};
            Emit(a,b,c,d);
            for(int j=0;j<2;j++) {
                float drift=mode==1?0.15f*Sin(Tau*(3.0f*v-clock)):0.0f;
                float driftNext=mode==1?0.15f*Sin(Tau*(3.0f*w-clock)):0.0f;
                float radius=l.Size*(j==0?3.6f:1.8f);
                Vec p=oldTip+(oldRoot-oldTip)*(j==0?0.0f:0.29f+drift);
                Vec q=tip+(root-tip)*(j==0?0.0f:0.29f+driftNext);
                Vec edge=oldSide*(radius*(1.0f-v));
                Vec next=side*(radius*(1.0f-w));
                float energy=power*fade*(j==0?1.16f:mode==0?0.16f:0.65f);
                style=48.0f+mode+phase;
                a=Vertex{p-edge,-1.0f,v,tint,energy,style};
                b=Vertex{p+edge,1.0f,v,tint,energy,style};
                c=Vertex{q+next,1.0f,w,tint,energy,style};
                d=Vertex{q-next,-1.0f,w,tint,energy,style};
                Emit(a,b,c,d);
            }
            oldSide=side;oldRoot=root;oldTip=tip;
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
        case Motion::Gather:
            return GatherPoint(T,L.Life,L.Radius,L.Height,L.Offset,S,L.Turns,L.Gravity,Direction,Radial,Noise,Phase);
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
        case Motion::Blade:
        case Motion::Beam:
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
        case Motion::Bolt:
            return BoltPoint(T,Clock,L.Radius,L.Height,L.Offset,S,Phase,Direction,Radial,Noise);
        case Motion::Arc:
            if(L.Route.AimedArc) {
                return L.Route.From*(1.f-T)+L.Route.To*(L.Radius*S*Noise*.17f)+
                    Vec{0,0,L.Offset+4.f*T*(1.f-T)*L.Height*(1.f+.26f*Noise*S)};
            }
            return {L.Radius*(T-1.f),L.Radius*S*Noise*.17f,
                    L.Offset+4.f*T*(1.f-T)*L.Height*(1.f+.26f*Noise*S)};
        case Motion::Surge:
            A=Tau*(Band+.08f*S*Noise+T*L.Turns);
            R*=(1.f-.94f*T*T);
            Z=L.Height*(.072f*Sin(T*12.f+Direction*2.f)+T*T*T+.22f*Sin(3.14f*T)*Radial);
            break;
        }
        float FinalZ=Z+L.Offset+.5f*L.Gravity*D*D;
        if (L.Forces.Range==0.f && L.Path==Motion::Nova && L.Gravity<0 && L.Offset>=0 && FinalZ<0) FinalZ=-FinalZ*.14f*(1.f-T);
        return {R * Cos(A), R * Sin(A), FinalZ};
    }
        // BEGIN GENERATED FORCES
        static Vec XYZ(float x,float y,float z) {return {x,y,z};}
        // Every sample starts at the particle's own birth. Fixed steps and
        // interpolation keep scrubbing and eight-segment trails on one path.
        static Vec Deflect(Vec v,Vec n,ForceField f) {
            float speed=v.Dot(n);
            if(speed>=0.0f) return v;
            float restitution=speed<-6.0f?f.Bounce:0.0f;
            return (v-n*speed)*(1.0f-f.Friction)-n*(speed*restitution);
        }
        static Vec Outside(Vec p,Vec center,ForceField f) {
            Vec d=p-center;
            float radius2=f.Sphere*f.Sphere;
            if(f.Sphere>0.0f&&d.Dot(d)<radius2) {
                float r=Root(d.Dot(d));
                p=center+(r>0.0001f?d*(f.Sphere/r):XYZ(0.0f,0.0f,f.Sphere));
            }
            if(f.Ground>0.0f&&p.Z<f.FloorZ) {
                p.Z=f.FloorZ;
                d=p-center;
                float planar=d.X*d.X+d.Y*d.Y,limit=radius2-d.Z*d.Z;
                if(planar<limit) {
                    float radius=Root(limit);
                    Vec axis=planar>0.00001f?XYZ(d.X,d.Y,0.0f)*(1.0f/Root(planar)):XYZ(1.0f,0.0f,0.0f);
                    p=XYZ(center.X,center.Y,f.FloorZ)+axis*radius;
                }
            }
            return p;
        }
        static Vec CollisionCross(Vec a,Vec b) {
            return XYZ(a.Y*b.Z-a.Z*b.Y,a.Z*b.X-a.X*b.Z,a.X*b.Y-a.Y*b.X);
        }
        static Vec SurfaceVector(ForceField f,int k) {
            return XYZ(f.Surface[k],f.Surface[k+1],f.Surface[k+2]);
        }
        // Traverse the editor's flat BVH. Sweep the complete step, including
        // its start, so fast sparks can hit either side of an open triangle.
        static float SurfaceHit(ForceField f,Vec pos,Vec step,float hit,Vec& normal) {
            Vec end=pos+step*hit;
            int i=0;
            while(i+8<=f.SurfaceSize) {
                int next=(int)f.Surface[i+6],count=(int)f.Surface[i+7];
                if(next<=i||next>f.SurfaceSize||count<0||count>4) break;
                Vec lo=SurfaceVector(f,i),hi=SurfaceVector(f,i+3);
                if((pos.X<lo.X&&end.X<lo.X)||(pos.X>hi.X&&end.X>hi.X)||
                   (pos.Y<lo.Y&&end.Y<lo.Y)||(pos.Y>hi.Y&&end.Y>hi.Y)||
                   (pos.Z<lo.Z&&end.Z<lo.Z)||(pos.Z>hi.Z&&end.Z>hi.Z)) {
                    i=next;
                    continue;
                }
                i+=8;
                if(count==0) continue;
                for(int face=0;face<count&&i+9<=next;face++,i+=9) {
                    Vec a=SurfaceVector(f,i),u=SurfaceVector(f,i+3),v=SurfaceVector(f,i+6);
                    Vec h=CollisionCross(step,v),s=pos-a;
                    float det=u.Dot(h);
                    if(det>-0.00000001f&&det<0.00000001f) continue;
                    float b=s.Dot(h)/det;
                    if(b< -0.00001f||b>1.00001f) continue;
                    Vec q=CollisionCross(s,u);
                    float c=step.Dot(q)/det;
                    if(c< -0.00001f||b+c>1.00001f) continue;
                    float at=v.Dot(q)/det;
                    if(at<0.0f||at>=hit) continue;
                    Vec n=CollisionCross(u,v);
                    float scale=Root(n.Dot(n));
                    if(scale<=0.00000001f) continue;
                    normal=n*((det<0.0f?-1.0f:1.0f)/scale);
                    hit=at;
                }
                i=next;
            }
            return hit;
        }

        void Trace(const Layer& l,float age,float length,View camera,float mass,float clock,Vec* points) const {
            ForceField f=l.Forces;
            Vec center=XYZ(f.X,f.Y,f.Z),wind=XYZ(f.WindX,f.WindY,f.WindZ);
            Vec basePoint=At(l,0.0f,camera,mass,clock);
            if(l.Sprite==Shape::Petal) basePoint=basePoint+PetalSlip(0.0f,Phase,Noise,l.Size,l.Spread);
            Vec pos=Outside(basePoint,center,f),drift=XYZ(0.0f,0.0f,0.0f);
            int steps=24+(int)(l.Life*14.0f);
            if(steps>72) steps=72;
            float dt=l.Life/steps;
            int sample=l.Trail>0.0f?8:0;
            float invDt=1.0f/dt,drag=1.0f/(1.0f+f.Drag*dt);
            for(int s=1;s<=steps;s++) {
                float t=(float)s/steps;
                Vec goal=At(l,t,camera,mass,clock);
                if(l.Sprite==Shape::Petal) goal=goal+PetalSlip(t,Phase,Noise,l.Size,l.Spread);
                Vec natural=(goal-basePoint)*invDt;
                basePoint=goal;
                Vec force=wind;
                Vec relative=pos-center;
                float dist2=relative.Dot(relative);
                if(dist2<f.Range*f.Range) {
                    float dist=Root(dist2);
                    float q=1.0f-dist/f.Range;
                    float strength=q*q*(3.0f-2.0f*q)/Root(dist2+0.0064f*f.Range*f.Range);
                    Vec tangent=XYZ(-relative.Y,relative.X,0.0f);
                    force=force+(tangent*f.Spin-relative*f.Pull)*strength;
                }
                if(f.Gust>0.0f) {
                    // A smooth divergence-free wind. Each component depends on
                    // the other axes so nearby sparks travel in coherent eddies.
                    float u=t*l.Life*2.5f+Phase*0.35f;
                    Vec curl=XYZ(Sin(pos.Y*0.031f+pos.Z*0.012f+u),
                        Cos(pos.X*0.024f-pos.Z*0.019f-u*1.3f),
                        Sin(pos.X*0.016f+pos.Y*0.028f+u*0.8f));
                    force=force+curl*f.Gust;
                }
                Vec v=(natural+drift+force*dt)*drag;
                // Legacy layers still take a single sweep. Mesh layers can
                // strike a wall, a floor and another face in the same step.
                float began=0.0f;
                for(int pass=0;pass<3;pass++) {
                    Vec step=v*(dt*(1.0f-began));
                    float hit=1.0f;
                    Vec normal=XYZ(0.0f,0.0f,1.0f);
                    if(f.Ground>0.0f&&step.Z<0.0f&&pos.Z+step.Z<f.FloorZ)
                        hit=(f.FloorZ-pos.Z)/step.Z;
                    if(pass!=0) {relative=pos-center;dist2=relative.Dot(relative);}
                    float a=step.Dot(step),b=relative.Dot(step);
                    if(f.Sphere>0.0f&&a>0.000001f&&b<0.0f) {
                        float disc=b*b-a*(dist2-f.Sphere*f.Sphere);
                        if(disc>0.0f) {
                            float entry=(-b-Root(disc))/a;
                            if(entry<0.0f) entry=0.0f;
                            if(entry<hit) {
                                hit=entry;
                                Vec n=relative+step*hit;
                                normal=n*(1.0f/Root(n.Dot(n)+0.0000001f));
                            }
                        }
                    }
                    float primitive=hit;
                    if(f.SurfaceSize>0) hit=SurfaceHit(f,pos,step,hit,normal);
                    if(hit<1.0f) v=Deflect(v,normal,f);
                    Vec contact=pos+step*hit;
                    // Separate from the plane to avoid a second hit at time zero.
                    if(hit<primitive) contact=contact+normal*0.001f;
                    float until=hit==1.0f?1.0f:began+(1.0f-began)*hit;
                    bool again=f.SurfaceSize>0&&until<1.0f&&pass<2;
                    while(sample>=0) {
                        float target=(age-length*((float)sample/8.0f))*steps;
                        if(target>s&&s<steps) break;
                        float mix=target-(s-1);
                        if(mix<began) mix=began;
                        if(again&&mix>until) break;
                        Vec point=mix<=until?pos+step*((mix-began)/(1.0f-began)):contact+v*(dt*(mix-until));
                        points[sample]=Outside(point,center,f);
                        if(sample==0) return;
                        sample--;
                    }
                    if(!again) {
                        pos=Outside(contact+v*(dt*(1.0f-until)),center,f);
                        break;
                    }
                    pos=Outside(contact,center,f);began=until;
                }
                drift=v-natural;

            }
        }
        // END GENERATED FORCES
};
inline Vec Side(Vec Delta, View Camera) {
    const float X = Delta.Dot(Camera.Right), Y = Delta.Dot(Camera.Up);
    return (Camera.Up*X - Camera.Right*Y) * (1.f/Root(X*X + Y*Y + 1.e-10f));
}

// A fixed number of vertices per layer lets the UE renderer reuse the index buffer.
// U spans the width. V is [-1,1] for billboards or [0,1] for the whole ribbon.
template<class Sink>
inline void Sample(const Layer& source, unsigned Seed, float Time, View Camera, Sink&& Draw, float Lod=0.f, BladePath Weapon={}) {
    if(!Weapon.Marks || Weapon.Count<0 || Weapon.Count>BladeHistory) Weapon={};
    const bool Attached=source.Path==Motion::Blade && Weapon.Count>0;
    if(!Attached&&source.Pose.Active) Camera={source.Pose.Local(Camera.Right),source.Pose.Local(Camera.Up)};
    const bool Translate=!Attached && source.Route.Active && source.Path!=Motion::Beam;
    const Vec Move=Translate?source.Translation(Time):Vec{};
    auto Emit=[&](Vertex A,Vertex B,Vertex C,Vertex D) {
        if(Translate && A.Energy!=0.f) {
            A.Position=A.Position+Move; B.Position=B.Position+Move;
            C.Position=C.Position+Move; D.Position=D.Position+Move;
        }
        if(!Attached) PlaceQuad(source,A,B,C,D);
        Draw(A,B,C,D);
    };
    const float TimeBeforeKeys=Time;
    const Layer L=source.Animated(Time);
    const bool Ribbon = L.Trail > 0.f;
    const bool Burst = L.Path == Motion::Burst || L.Path == Motion::Nova;
    const bool Infall = L.Path == Motion::Infall || L.Path == Motion::Gather;
    const float Local = Time-L.Delay;
    const float Clock = Clamp01(Local/L.Life);
    const float Mass = Fade(Clock*6.f)*(1.f-Fade((Clock-.745f)/.255f));
    const bool Custom = L.Path == Motion::Shader;
    const bool Horizon = L.Path == Motion::Horizon;
    const bool Wave = L.Path == Motion::Wave;
    const bool Curved = (Custom || Wave) && L.Profile != ProfileId::Plane;
    const bool Crystal = L.Path==Motion::Ice && L.Sprite==Shape::Shard;
    const bool Beam = L.Path==Motion::Beam;
    const bool Blade = L.Path==Motion::Blade;
    const int Quads = Blade ? (L.Count>0?BladeQuads:0) : Beam ? (L.Count>0?BeamQuads:0) : L.Texture && L.Count>0 ? TextureQuads*(Curved?2:1) :
                      Curved && L.Count>0 ? QuadsForSurface(L.Profile) : L.Count*((Ribbon||Crystal)?TrailSteps:1);
    if (!Quads) return;
    const bool Ground=L.Path==Motion::Ground, Fire=L.Path==Motion::Fireball, Ice=L.Path==Motion::Ice;
    const bool Bolt=L.Path==Motion::Bolt, Flight=L.Path==Motion::Arc || L.Path==Motion::Surge;
    if (Local<0.f || ((Infall||Custom||Horizon||Wave||Ground||Fire||Ice||Bolt||Flight||Beam||Blade) && Clock>=1.f)) {
        for(int Q=0;Q<Quads;++Q) Emit(Vertex{},Vertex{},Vertex{},Vertex{});
        return;
    }
    if (Blade) {
        BladeMesh(L,static_cast<int>(L.Sprite),Clock,Camera.Right,Camera.Up,Weapon,TimeBeforeKeys,Emit);
        return;
    }
    if (Beam) {
        BeamMesh(L,static_cast<int>(L.Sprite),Clock,Random(Seed),Camera.Right,Camera.Up,Emit);
        return;
    }
    if (Custom || Horizon || Wave || Ground) {
        const float D = 1.f-Clock;
        const float R = L.Radius*(Custom ? 1.f : Horizon ? 3.95f*Mass : Ground ? .52f+.48f*Fade(Clock*6.f) : 1.12f*(1.f-D*D*D));
        const bool Facing=Custom && (static_cast<int>(L.Sprite)&FacingFlag)!=0;
        const int Mount=Custom?(static_cast<int>(L.Sprite)%FacingFlag)/ShaderSlots:0;
        const Vec Eye=Facing?BeamCross(Camera.Right,Camera.Up):Vec{};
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
        const float TintTime = Custom ? L.Curve(ChannelId::Color,Clamp01((TimeBeforeKeys-L.Delay)/L.Life),Clock) : Clock;
        Vec Tint = Custom ? Vec{.5f,0,TintTime} : L.Start*D+L.End*Clock;
        if(Facing&&!Curved) Tint.Y=.5f+.5f*Eye.Dot(BeamUnit(BeamCross(X,Y),Eye));
        // Shader layers store their compiled program index in the sprite slot.
        const float Style = (Custom ? 16.f+float(static_cast<int>(L.Sprite)%ShaderSlots) : Horizon ? 8.f : Ground ? 11.f : L.Sprite==Shape::Mist ? 14.f : 9.f)+Clock*.875f*(Horizon?Clamp01(L.Life*.29f):1.f);
        if(Curved || L.Texture) {
            const Vec Z = Mount==3 ? Vec{R,0,0} : (Mount==1 || (Wave&&L.Sprite!=Shape::Mist)) ? Vec{0,0,R} : Vec{0,R,0};
            if(L.Texture) {
                const Vec Color=L.Start*(1.f-TintTime)+L.End*TintTime;
                TextureMesh(C,X,Y,Z,Color,E,Style,L.Profile,L.Depth,Clock*Tau,Clock*Tau*L.Turns,L.Texture,L.Flow,Emit);
                return;
            }
            SurfaceMesh(C,X,Y,Z,Tint,E,Style,L.Profile,L.Depth,Clock*Tau,Clock*Tau*L.Turns,Custom,Lod,Eye,Facing,Emit);
            return;
        }
        Emit(Vertex{C-X-Y,-1,-1,Tint,E,Style},Vertex{C+X-Y,1,-1,Tint,E,Style},
             Vertex{C+X+Y,1,1,Tint,E,Style},Vertex{C-X+Y,-1,1,Tint,E,Style});
        for(int Q=1;Q<Quads;++Q) Emit(Vertex{},Vertex{},Vertex{},Vertex{});
        return;
    }
    for (int I = 0; I < L.Count; ++I) {
        const float Weight=ParticleWeight(static_cast<int>(L.Path),L.Count,I,Lod);
        if(Weight<=0.f) {
            const int End=(L.Count-I)*(Ribbon?TrailSteps:1);
            for(int Q=0; Q<End; ++Q) Emit(Vertex{},Vertex{},Vertex{},Vertex{});
            break;
        }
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
            if (Crystal) {
                const float growth=Growth*Fade((1.f-T)*5.f);
                IceCrystal(C-Rise,Rise,Axis,Width*Root(growth),P.Phase,RGB,E*growth,Camera.Right,Camera.Up,Emit);
                continue;
            }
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
        const float Envelope = Bolt ? BoltLight(Clock,P.Phase) :
            Fade(Age*(Burst ? 80.f : 9.f))*Fade((1.f-Age)*(Infall||Flight ? 14.f:4.f))
            * (Infall ? Fade(Mass*3.f) : 1.f);
        const float Width = (Bolt ? L.Size+6.f : L.Size) * (.55f+.75f*P.Bright) * (.65f+.35f*Envelope)*(Infall?Root(Mass):1.f);
        const float Energy = L.Glow * Envelope * (.35f+.85f*P.Bright) * Weight;
        const Vec RGB = L.Start*(1.f-Age) + L.End*Age;
        const auto At=[&](float T){return P.At(L,T,Camera,Mass,Clock);};
        const float Length = Bolt?1.f:(L.Trail/L.Life < Age ? L.Trail/L.Life : Age);
        Vec Points[TrailSteps+1];
        const bool Simulated=L.Forces.Range>0.f;
        if(Simulated) P.Trace(L,Age,Length,Camera,Mass,Clock,Points);
        Vec Head = Simulated ? Points[0] : At(Age);
        if (!Ribbon) {
            Vec X = Camera.Right*Width, Y = Camera.Up*Width;
            float Style = static_cast<float>(L.Sprite);
            if (L.Sprite==Shape::Petal) {
                if(!Simulated) Head=Head+PetalSlip(Age,P.Phase,P.Noise,L.Size,L.Spread);
                X=PetalAxis(Age,P.Phase,P.Noise,P.Direction,Width,true);
                Y=PetalAxis(Age,P.Phase,P.Noise,P.Direction,Width,false);
                Style=15.f;
            }
            Emit(Vertex{Head-X-Y,-1,-1,RGB,Energy,Style}, Vertex{Head+X-Y,1,-1,RGB,Energy,Style},
                 Vertex{Head+X+Y,1,1,RGB,Energy,Style}, Vertex{Head-X+Y,-1,1,RGB,Energy,Style});
            continue;
        }
        Vec Start = Head;
        Vec Ahead = Simulated ? Points[1] : At(Age-Length/TrailSteps);
        Vec Edge = Side(Head-Ahead, Camera)*Width;
        for (int J=0; J<TrailSteps; ++J) {
            const float U = float(J)/TrailSteps, V = float(J+1)/TrailSteps;
            const Vec End = Ahead;
            if (J+1<TrailSteps) Ahead=Simulated ? Points[J+2] : At(Age-Length*(float(J+2)/TrailSteps));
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
