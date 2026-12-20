#include "TsubuNovaSpatial.h"

using namespace TsubuNova;
namespace {
    struct float4 {
        float X,Y,Z,W;
        float4(float A,float B,float C,float D):X(A),Y(B),Z(C),W(D) {}
    };
    float floor(float X) {return __builtin_floorf(X);}
    float min(float A,float B) {return A<B?A:B;}
    float max(float A,float B) {return A>B?A:B;}
    float cos(float X) {return Cos(X);}
    float sin(float X) {return Sin(X);}
    float abs(float X) {return __builtin_fabsf(X);}
    float sqrt(float X) {return Root(X);}
    float frac(float X) {return X-floor(X);}
    float lerp(float A,float B,float T) {return A+(B-A)*T;}
    #include "../unity/TsubuNovaOptics.cginc"
    float4 Surface(0,0,0,0);
    float Slope=0;
}
extern "C" float noise(float U,float V) { return fxNoise(U,V); }
extern "C" float cloud(float U,float V) { return fxCloud(U,V); }
extern "C" const void* shade(float U,float V,float Kind,float Energy,float R,float G,float B) {
    Surface=fxSurface(U,V,Kind,Energy,R,G,B,Slope);
    return &Surface;
}
namespace {
    unsigned char Images[MaxTextures][3*(TextureSteps+1)*(TextureSteps+1)];
    Spatial State[MaxSpatial];
    Vertex Output[(MaxParticles * TrailSteps + MaxSpatial * MaxSpatialQuads + MaxLayers * SurfaceQuads + MaxTextures * (2 * TextureQuads - SurfaceQuads)) * 4];
    Layer Layers[MaxLayers];
    // Each pair is the draw mode and exclusive end in 40-byte records.
    // A frame uses either these batches or the original four vertices per quad.
    int Batches[MaxLayers*2],BatchCount;
    int InstanceMode(const Layer& l) {
        const auto path=l.Path;
        if(l.Sprite==Shape::Petal || (path>Motion::Infall && path!=Motion::Nova &&
           path!=Motion::Bolt && path!=Motion::Gather && path!=Motion::Arc && path!=Motion::Surge)) return 0;
        return l.Trail>0.f?2:1;
    }
    Key Curves[MaxLayers][MaxKeys];
    struct GasSample {Vec Center;float Radius;Vec Color;float Weight;Vec Velocity;float Heat;};
    GasSample Gas[MaxParticles];
    int GasCount=0, GasEnd[MaxLayers]={};
    struct MeshBuffer { float Points[2048*3]; int Indices[3072*3]; };
    static_assert(sizeof(MeshBuffer)==(2048+3072)*3*4,"Unexpected mesh layout");
    MeshBuffer Models[MaxSpatial];
    int Slots=0, Meshes=0, Textures=0;
    constexpr int MaxColliderWords=4096*17;
    float ColliderPool[MaxColliderWords];
    int ColliderWords=0;
}
// Reject a primitive only when all four corners lie outside the same
// homogeneous clip plane. The footprint filter can expand an endpoint by
// up to sqrt(2)*1.6 world pixels. Keep extra room for round-off and widen
// the horizontal guard by the aspect ratio for wide viewports.
struct PreviewClip {
    Vec right,up,eye;
    float span,focus,perspective,aspect,pad;
    int Outside(Vec p) const {
        p.Z-=focus;
        float depth=span-p.Dot(eye)*perspective;
        if(depth<=0.f) return 0;
        float x=p.Dot(right),y=p.Dot(up);
        float halfWidth=depth*.5f*aspect+pad*(1.f+aspect);
        float halfHeight=depth*.5f+pad*2.f;
        return (x < -halfWidth ? 1:0)|(x > halfWidth ? 2:0)|
            (y < -halfHeight ? 4:0)|(y > halfHeight ? 8:0);
    }
    bool Reject(Vec a,Vec b,Vec c,Vec d) const {
        int mask=Outside(a);
        return mask && (mask&=Outside(b)) && (mask&=Outside(c)) && (mask&Outside(d));
    }
};
static_assert(sizeof(Vertex) == sizeof(float)*10, "Unexpected preview stride");
extern "C" {
    const GasSample* gasBuffer() {return Gas;}
    int gasCount() {return GasCount;}
    int gasEnd(int i) {return i>=0&&i<Slots?GasEnd[i]:0;}
    Vertex* buffer() { return Output; }
    const int* batches() {return Batches;}
    int batchCount() {return BatchCount;}
    int canInstance() {
        int quads=0;
        for(int i=0;i<Slots;i++) {
            const Layer& L=Layers[i];
            if(!L.Count) continue;
            // Solid and gas layers need the depth-sorted, expanded stream.
            if(L.Path>=Motion::Rock) return 0;
            if(InstanceMode(L)) quads+=L.Count*(L.Trail>0.f?TrailSteps:1);
        }
        return quads>=128;
    }
    void clearLayers() { Slots=Meshes=Textures=ColliderWords=0; }
    void setTravel(float x,float y,float z,float tx,float ty,float tz,float lift,
                   float ax,float ay,float az,float bx,float by,float bz) {
        if(Slots>0) Layers[Slots-1].Route={true,{x,y,z},{tx,ty,tz},lift,false,{ax,ay,az},{bx,by,bz}};
    }
    void setPose(float x,float y,float z,float scale,float ax,float ay,float az,
                 float bx,float by,float bz,float cx,float cy,float cz) {
        if(Slots>0) Layers[Slots-1].Pose={true,{x,y,z},scale,{ax,ay,az},{bx,by,bz},{cx,cy,cz}};
    }
    unsigned char* setTexture(int tiles,int u,int v,float ripple,int mirror) {
        if(Slots<1||Textures>=MaxTextures) return nullptr;
        Layer& L=Layers[Slots-1];
        if(L.Path!=Motion::Shader||L.Texture) return nullptr;
        if(tiles<0||tiles>4||u< -4||u>4||v< -4||v>4||!(ripple>=0.f&&ripple<=1.f)) return nullptr;
        L.Flow={tiles,u,v,ripple,mirror!=0};
        unsigned char* image=Images[Textures++];
        L.Texture=image;
        return image;
    }
    // The caller supplies only normalized floats and local vertex indices.
    // Never accept a pointer or an offset from a project.
    float* setMesh(int points,int faces) {
        if(Slots<1||Meshes>=MaxSpatial||points<3||points>2048||faces<1||faces>3072) return nullptr;
        Layer& L=Layers[Slots-1];
        if(L.Path!=Motion::Rock||L.MeshFaces) return nullptr;
        MeshBuffer& M=Models[Meshes++];
        L.MeshPoints=M.Points;L.MeshSize=points;
        L.MeshIndices=M.Indices;L.MeshFaces=faces;
        return M.Points;
    }
    // BEGIN GENERATED LAYER
    void addLayer(int Path, int Style, int Count, float R, float G, float B, float R2, float G2, float B2,
                  float Size, float Glow, float Life, float Radius, float Height, float Turns, float Spread,
                  float Trail, float Gravity, float Offset, float Delay, float Linger, float Detail, float Obstacle,
                  float Depth, int Profile) {
        if (Slots >= MaxLayers || Count < 0 || Count > MaxParticles) return;
        Layers[Slots++] = {Motion(Path), Shape(Style), Count, {R,G,B}, {R2,G2,B2},
                           Size, Glow, Life, Radius, Height, Turns, Spread, Trail, Gravity, Offset, Delay, Linger, Detail, Obstacle, Depth, Profile};
    }
    // END GENERATED LAYER
    void setLights(float X,float Y,float Z,float Key,float Fill,float Rim,float Power,
                   float Px,float Py,float Pz,float Reach,float Pulse) {
        if(Slots) Layers[Slots-1].Lights={X,Y,Z,Key,Fill,Rim,Power,Px,Py,Pz,Reach,Pulse};
    }
    void setForces(float WindX,float WindY,float WindZ,float Drag,float Pull,float Spin,float Gust,float Range,
                   float X,float Y,float Z,float FloorZ,float Sphere,float Bounce,float Friction,float Ground) {
        if(!Slots) return;
        Layers[Slots-1].Forces={WindX,WindY,WindZ,Drag,Pull,Spin,Gust,Range,X,Y,Z,FloorZ,Sphere,Bounce,Friction,Ground};
    }
    float* setCollider(int words) {
        if(!Slots||words<=0||words>MaxColliderWords-ColliderWords) return nullptr;
        ForceField& f=Layers[Slots-1].Forces;
        if(f.Range<=0.f||f.Surface) return nullptr;
        float* data=ColliderPool+ColliderWords;
        f.Surface=data; f.SurfaceSize=words;
        ColliderWords+=words;
        return data;
    }
    void addKey(int Channel,float At,float Value,int Smooth) {
        if (!Slots) return;
        Layer& L=Layers[Slots-1];
        if (L.KeyCount>=MaxKeys) return;
        Curves[Slots-1][L.KeyCount++]={Channel,At,Value,Smooth};
        L.Keys=Curves[Slots-1];
    }
    // Number of enabled slots left by LOD. This deliberately ignores time
    // and opacity, matching the authored particle budget in the editor HUD.
    int lodCount(float Lod) {
        int total=0;
        for(int i=0;i<Slots;i++) {
            const Layer& l=Layers[i];
            int lo=0,hi=l.Count;
            while(lo<hi) {
                int mid=(lo+hi)/2;
                if(ParticleWeight(static_cast<int>(l.Path),l.Count,mid,Lod)>0.f) lo=mid+1;
                else hi=mid;
            }
            total+=lo;
        }
        return total;
    }
    int frame(unsigned Seed, float Time, float RX, float RY, float RZ, float UX, float UY, float UZ, float Lod, int Compact,
              float EX,float EY,float EZ,float Span,float Focus,float Perspective,float Aspect,float Pixel,
              float Scale,float Strength,float Pivot,int Targeted,float TX,float TY,float TZ,
              float CX,float CY,float CZ,int Projectile,int Anchors,int Trails) {
        BatchCount=0;
        if(Compact&&!canInstance()) Compact=0;
        int N = 0, Total = 0, Index=0;
        GasCount=0;
        // Per-call state avoids leaking a game preview into an ordinary
        // render, including the CPU fallback immediately after a GPU loss.
        const bool Placed=Scale>=.01f && Scale<=100.f && Strength>=0.f && Strength<=16.f;
        Placement P(Placed?Scale:1.f,Placed?Pivot:0.f,Projectile>=0,Placed&&Targeted,{TX,TY,TZ});
        if(Placed) P.Offset=P.Offset-Vec{CX,CY,CZ};
        const View Camera{{RX,RY,RZ}, {UX,UY,UZ}};
        Slope=DiskSlope(Camera);
        const bool cull=Compact && Span>0.f && Aspect>0.f && Pixel>0.f;
        PreviewClip clip{Camera.Right,Camera.Up,{EX,EY,EZ},Span,Focus,Perspective,Aspect,3.f*Pixel+0.001f};
        for (int I=0; I<Slots; ++I) {
            Total += Layers[I].Count;
            if (Total > MaxParticles) return 0;
            const CastBinding Bind=I==Projectile?CastBinding::Projectile :
                Anchors&(1<<I)?CastBinding::Origin : Trails&(1<<I)?CastBinding::Trail : CastBinding::Fixed;
            // Keep the ordinary preview on its original layer. Aimed casts
            // and beams reuse the exact game placement before sampling.
            const bool Aimed=Placed&&Targeted;
            Layer Bound;
            if(Aimed) Bound=P.Bind(Layers[I],Bind);
            const Layer& L=Aimed?Bound:Layers[I];
            const int Mode=Compact?InstanceMode(L):0,Begin=N;
            auto emit=[&](Vertex A,Vertex B,Vertex C,Vertex D) {
                if(Placed) {
                    A.Position=P.Point(A.Position); B.Position=P.Point(B.Position);
                    C.Position=P.Point(C.Position); D.Position=P.Point(D.Position);
                    A.Energy*=Strength; B.Energy*=Strength; C.Energy*=Strength; D.Energy*=Strength;
                }
                if(cull && (!Mode || A.Energy>0.f) && clip.Reject(A.Position,B.Position,C.Position,D.Position))
                    return;
                if(!Mode) {
                    Output[N++]=A; Output[N++]=B; Output[N++]=C; Output[N++]=D;
                } else if(A.Energy>0.f) {
                    if(Mode==1) {
                        const float Radius=(B.Position-A.Position).Dot(Camera.Right)*.5f;
                        Output[N++]={(A.Position+C.Position)*.5f,Radius,0.f,A.Color,A.Energy,A.Style};
                    } else {
                        // Ribbons retain exact start/end edge positions at every joint.
                        Output[N++]={A.Position,A.V,D.V,B.Position,A.Energy,A.Style};
                        Output[N++]={D.Position,A.Color.X,A.Color.Y,C.Position,A.Color.Z,0.f};
                    }
                }
            };
            unsigned id=Seed+unsigned(I)*1000003u;
            if(L.Path==Motion::Rock||L.Path==Motion::Volume||L.Path==Motion::Debris) {
                if(Index>=MaxSpatial||L.Count>2048||(L.Path==Motion::Rock&&L.Count>1)) return 0;
                auto& S=State[Index++];
                const int First=N;
                S.Render(L,id,Time,Camera.Right,Camera.Up,emit);
                if(L.Path==Motion::Volume && L.Count>0 && Time>=L.Delay && Time<L.Delay+L.Life+L.Linger && S.valid) {
                    int q=First;
                    for(int b=0;b<256;b++) for(int m=S.head[b];m>=0&&q<N;m=S.next[m],q+=4) {
                        const auto& A=Output[q];
                        if(A.Style<61.f||A.Energy<.00005f) continue;
                        const Vec delta=Output[q+1].Position-A.Position;
                        float radius=.5f*Root(delta.Dot(delta));
                        if(radius<.01f) continue;
                        Vec center=S.world[m],velocity=S.velocity[m]*(L.Size/L.Life);
                        if(L.Pose.Active) {
                            center=L.Pose.World(center,L.Offset);
                            velocity=L.Pose.Vector(velocity);
                        }
                        Gas[GasCount++]={center,radius,A.Color,A.Energy,velocity,Clamp01((A.Style-61.f)/.875f)};
                    }
                }
            } else Sample(L,id,Time,Camera,emit,Lod);
            if(Compact && N>Begin) {
                if(BatchCount==0||Batches[2*BatchCount-2]!=Mode) {
                    Batches[2*BatchCount]=Mode;
                    ++BatchCount;
                }
                Batches[2*BatchCount-1]=N;
            }
            GasEnd[I]=GasCount;
        }
        return N;
    }
}

#include "fog.inc"
