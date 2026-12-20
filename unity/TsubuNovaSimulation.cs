// Managed counterpart of TsubuNovaCore.h. Positions are in cm, Z up.
// No Unity dependencies so the exported simulation can be verified standalone.
using System;

namespace TsubuNova
{
// BEGIN GENERATED RUNTIME
// Generated from web/runtime-schema.mjs.
internal static class MotionId {
    internal const int Vortex = 0;
    internal const int Orbit = 1;
    internal const int Burst = 2;
    internal const int Fountain = 3;
    internal const int Rain = 4;
    internal const int Drift = 5;
    internal const int Infall = 6;
    internal const int Horizon = 7;
    internal const int Wave = 8;
    internal const int Nova = 9;
    internal const int Fireball = 10;
    internal const int Ground = 11;
    internal const int Ice = 12;
    internal const int Bolt = 13;
    internal const int Arc = 14;
    internal const int Surge = 15;
    internal const int Shader = 16;
    internal const int Rock = 17;
    internal const int Volume = 18;
    internal const int Debris = 19;
    internal const int Beam = 20;
    internal const int Blade = 21;
    internal const int Gather = 22;
}
internal static class ShapeId {
    internal const int Spark = 0;
    internal const int Star = 1;
    internal const int Mist = 2;
    internal const int Shard = 3;
    internal const int Dust = 4;
    internal const int Petal = 5;
}
internal static class ProfileId {
    internal const int Shell = 0;
    internal const int Petals = 1;
    internal const int Plane = 2;
}
internal static class ChannelId {
    internal const int Glow = 0;
    internal const int Scale = 1;
    internal const int Color = 2;
    internal const int Progress = 3;
    internal const int Heat = 4;
}
internal static class RuntimeLimits {
    internal const int BladeHistory = 96;
    internal const int BladeSteps = 48;
    internal const int BladeQuads = 144;
    internal const int BeamSections = 32;
    internal const int BeamSides = 16;
    internal const int BeamRings = 3;
    internal const int BeamSparks = 24;
    internal const int BeamQuads = 573;
    internal const int MaxLayers = 24;
    internal const int MaxParticles = 8192;
    internal const int MaxKeys = 32;
    internal const int MaxSpatial = 6;
    internal const int MaxTextures = 3;
    internal const int MaxSpatialQuads = 3072;
    internal const int RockQuads = 1536;
    internal const int TrailSteps = 8;
    internal const int SurfaceSectors = 96;
    internal const int SurfaceRings = 12;
    internal const int TextureSteps = 64;
    internal const int ShaderSlots = 32;
    internal const int RockShaderBase = 128;
    internal const int FacingFlag = 256;
    internal const int ProfileStride = 4;
    internal const int MediumSectors = 72;
    internal const int MediumRings = 12;
    internal const int LowSectors = 64;
    internal const int LowRings = 8;
    internal const int GridMedium = 1;
    internal const int GridLow = 2;
    internal const int GridAuto = 3;
    internal const int GridCompact = 4;
}
// END GENERATED RUNTIME

    internal struct V
    {
        internal float X, Y, Z;
        public V(float x, float y, float z) { X=x; Y=y; Z=z; }
        public static V operator +(V a,V b) {return new V(a.X+b.X,a.Y+b.Y,a.Z+b.Z);}
        public static V operator -(V a,V b) {return new V(a.X-b.X,a.Y-b.Y,a.Z-b.Z);}
        public static V operator *(V a,float s) {return new V(a.X*s,a.Y*s,a.Z*s);}
        public float Dot(V b) {return X*b.X+Y*b.Y+Z*b.Z;}
    }
    internal struct Key
    {
        public int Channel, Smooth;
        public float At, Value;
        public Key(int channel,float at,float value,int smooth) {Channel=channel;At=at;Value=value;Smooth=smooth;}
    }
    internal struct LightRig
    {
        public float X, Y, Z, Key, Fill, Rim, Power, Px, Py, Pz, Reach, Pulse;
        public LightRig(float x,float y,float z,float key,float fill,float rim,
                        float power,float px,float py,float pz,float reach,float pulse)
        {
            X=x;Y=y;Z=z;Key=key;Fill=fill;Rim=rim;Power=power;Px=px;Py=py;Pz=pz;Reach=reach;Pulse=pulse;
        }
    }
    internal struct ForceField
    {
        public float WindX, WindY, WindZ, Drag, Pull, Spin, Gust, Range, X, Y, Z, FloorZ, Sphere, Bounce, Friction, Ground;
        public float[] Surface;
        public int SurfaceSize;
        public ForceField(float windX,float windY,float windZ,float drag,float pull,float spin,float gust,float range,
                          float x,float y,float z,float floorZ,float sphere,float bounce,float friction,float ground,float[] surface=null)
        {
            WindX=windX;WindY=windY;WindZ=windZ;Drag=drag;Pull=pull;Spin=spin;Gust=gust;Range=range;
            X=x;Y=y;Z=z;FloorZ=floorZ;Sphere=sphere;Bounce=bounce;Friction=friction;Ground=ground;
            Surface=surface;SurfaceSize=surface==null?0:surface.Length;
        }
    }
    internal struct Travel
    {
        public bool Active;
        public V From,To;
        public float Lift;
        public bool AimedArc;
        public V Outgoing,Incoming;
        public Travel(float x,float y,float z,float tx,float ty,float tz,float lift,
            float ax=0f,float ay=0f,float az=0f,float bx=0f,float by=0f,float bz=0f) {
            Outgoing=new V(ax,ay,az);Incoming=new V(bx,by,bz);
            Active=true;AimedArc=false;From=new V(x,y,z);To=new V(tx,ty,tz);Lift=lift;
        }
    }
    internal struct BladeMark
    {
        public float Time;
        public V Grip, Tip;
        public BladeMark(float time,V grip,V tip) {Time=time;Grip=grip;Tip=tip;}
    }
    internal struct BladePath
    {
        public BladeMark[] Marks;
        public int Count;
    }
    // Keep joint positions in world space until draw time. Recomputing
    // through the current transform prevents a moving parent dragging the tail.
    internal sealed class WeaponTrail<T> where T : struct
    {
        const int Capacity=RuntimeLimits.BladeHistory;
        readonly Func<T,V> toLocal;
        readonly float[] times=new float[Capacity];
        readonly T[] roots=new T[Capacity],tips=new T[Capacity];
        readonly BladeMark[] projected=new BladeMark[Capacity];
        int first,count;
        T grip,tip;
        bool attached;
        public WeaponTrail(Func<T,V> convert) {toLocal=convert;}
        public void Set(T root,T end) {grip=root;tip=end;attached=true;}
        public void Reset() {first=count=0;}
        public void Clear() {attached=false;Reset();}
        static bool WithinBounds(V v)
        {
            return Math.Abs(v.X)<=1e7f&&Math.Abs(v.Y)<=1e7f&&Math.Abs(v.Z)<=1e7f;
        }
        public BladePath Sample(float time,Placement placement)
        {
            if(!attached) return default(BladePath);
            if(count>0) {
                float gap=time-times[(first+count-1)%Capacity];
                if(gap<0f||gap>1.5f) Reset();
                else if(gap==0f) count--;
            }
            if(count==Capacity) {first=(first+1)%Capacity;count--;}
            int current=(first+count++)%Capacity;
            times[current]=time;roots[current]=grip;tips[current]=tip;
            for(int i=0;i<count;i++) {
                int index=(first+i)%Capacity;
                V a=placement.Unplace(toLocal(roots[index]));
                V b=placement.Unplace(toLocal(tips[index]));
                if(!WithinBounds(a)||!WithinBounds(b)) {
                    Reset();
                    projected[0]=new BladeMark(time,default(V),default(V));
                    return new BladePath{Marks=projected,Count=1};
                }
                projected[i]=new BladeMark(times[index],a,b);
            }
            return new BladePath{Marks=projected,Count=count};
        }
    }

    internal struct TextureFlow {
        public int Tiles,SpeedU,SpeedV;
        public float Ripple;
        public bool Mirror;
        public TextureFlow(int tiles,int u,int v,float ripple,bool mirror) {
            Tiles=tiles;SpeedU=u;SpeedV=v;Ripple=ripple;Mirror=mirror;
        }
    }
    internal struct LayerPose {
        public bool Active;
        public V Center,X,Y,Z;
        public float Scale;
        public LayerPose(float x,float y,float z,float scale,float ax,float ay,float az,
                         float bx,float by,float bz,float cx,float cy,float cz) {
            Active=true;Scale=scale;Center=new V(x,y,z);
            X=new V(ax,ay,az);Y=new V(bx,by,bz);Z=new V(cx,cy,cz);
        }
        public V Local(V d) {return new V(d.Dot(X),d.Dot(Y),d.Dot(Z));}
        public V World(V p,float offset) {
            p.Z-=offset;
            p=Center+(X*p.X+Y*p.Y+Z*p.Z)*Scale;
            p.Z+=offset;
            return p;
        }
    }
    internal struct Layer
    {
        public int Path, Sprite, Count;
        public V Start, End;
        public float Size, Glow, Life, Radius, Height, Turns, Spread, Trail, Gravity, Offset, Delay;
        public float Linger,Detail,Obstacle,Depth;
        public int Profile;
        public float[] MeshPoints;
        public int[] MeshIndices;
        public int MeshSize, MeshFaces;
        public byte[] Texture;
        public TextureFlow Flow;
        public Travel Route;
        public LayerPose Pose;
        public ForceField Forces;
        public LightRig Lights;
        public int QuadCount {
            get {
                if(Count==0) return 0;
                if(Path==MotionId.Blade) return RuntimeLimits.BladeQuads;
                if(Path==MotionId.Beam) return RuntimeLimits.BeamQuads;
                if(MeshFaces>0) return MeshFaces;
                if(Texture!=null) return Simulation.TextureQuads*(Profile==ProfileId.Plane?1:2);
                if((Path==MotionId.Shader||Path==MotionId.Wave)&&Profile!=ProfileId.Plane) return Simulation.QuadsForSurface(Profile);
                return Count*(Path==MotionId.Rock?RuntimeLimits.RockQuads:Path==MotionId.Debris||(Path==MotionId.Ice&&Sprite==ShapeId.Shard)||Trail>0?Simulation.Steps:1);
            }
        }
        public Key[] Keys;
        public int KeyCount;
        public float Scale,Thermal;
        // BEGIN GENERATED ANIMATION
    // Normalized layer clock. End keys hold; a key's easing controls its
    // outgoing segment. Playback time is warped without changing the seed.
    public float Curve(int channel,float t,float fallback) {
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
    public V Translation(float time) {
        float u=(time-Delay)/Life;
        u=u<0.0f?0.0f:u>1.0f?1.0f:u;
        V p=Route.From*(1.0f-u)+Route.To*u;
        p.Z+=4.0f*Route.Lift*u*(1.0f-u);
        float d=1.0f-u;
        return p+Route.Outgoing*(3.0f*d*d*u)+Route.Incoming*(3.0f*d*u*u);
    }
    public Layer Animated(ref float time) {
        Layer l=this;
        if(KeyCount==0||time<Delay) return l;
        float t=(time-Delay)/Life;
        int path=Path;
        int cycle=(path<=MotionId.Drift&&path!=MotionId.Burst)?(int)t:0;
        t=t-cycle;
        if(t>1.0f) t=1.0f;
        float progress=Curve(ChannelId.Progress,t,-1.0f);
        if(progress>=0.0f&&time<Delay+(cycle+1)*Life) time=Delay+(cycle+progress)*Life;
        l.Glow*=Curve(ChannelId.Glow,t,1.0f);
        if(path==MotionId.Rock && l.Glow==0.0f) l.Glow=0.000001f;
        l.Scale=Curve(ChannelId.Scale,t,1.0f);
        if(path==MotionId.Horizon||path==MotionId.Wave||path==MotionId.Ground||path==MotionId.Shader) l.Radius*=l.Scale;
        else if(path!=MotionId.Volume) l.Size*=l.Scale;
        float mix=Curve(ChannelId.Color,t,-1.0f);
        if(mix>=0.0f) l.Start=l.End=Start*(1.0f-mix)+End*mix;
        l.Thermal=Curve(ChannelId.Heat,t,1.0f);
        return l;
    }
    // END GENERATED ANIMATION
        public Layer(int motion,int sprite,int count,float r,float g,float b,float r2,float g2,float b2,
            float size,float glow,float life,float radius,float height,float turns,float spread,float trail,float gravity,float offset,float delay,float linger,float detail,float obstacle,
            float depth,int profile,Key[] keys=null,ForceField forces=default(ForceField),LightRig lights=default(LightRig),
            float[] meshPoints=null,int[] meshIndices=null,byte[] texture=null,Travel route=default(Travel),
            LayerPose pose=default(LayerPose),TextureFlow flow=default(TextureFlow))
        {
            Forces=forces;Lights=lights;
            Texture=texture;Route=route;Pose=pose;Flow=flow;
            MeshPoints=meshPoints;MeshIndices=meshIndices;
            MeshSize=meshPoints==null?0:meshPoints.Length/3;
            MeshFaces=meshIndices==null?0:meshIndices.Length/3;
            Linger=linger;Detail=detail;Obstacle=obstacle;Depth=depth;Profile=profile;
            Keys=keys;KeyCount=keys==null?0:keys.Length;Scale=Thermal=1f;
            Path=motion; Sprite=sprite; Count=count;
            Start=new V(r,g,b); End=new V(r2,g2,b2);
            Size=size; Glow=glow; Life=life; Radius=radius; Height=height;
            Turns=turns; Spread=spread; Trail=trail; Gravity=gravity; Offset=offset; Delay=delay;
        }
    }
    internal enum CastBinding { Fixed, Origin, Projectile, Trail }
    internal sealed class GameCue
    {
        internal readonly string Id;
        internal readonly float Start,End;
        internal readonly bool Loop;
        internal GameCue(string id,float start,float end,bool loop) {Id=id;Start=start;End=end;Loop=loop;}
        internal float Wrap(float time) {return Start+(time-Start)%(End-Start);}
    }

    // See web/skill.mjs and TsubuNovaCore.h. A default state is idle with
    // neutral gain and scale. No heap allocations on a game signal.
    internal struct SkillState
    {
        internal int Stage;
        internal float Power,Strength,Size,Gain;
        internal bool Waiting {get{return Stage==2;}}
        internal float Intensity {get{return Stage==0?1f:Strength;}}
        internal float Radius {get{return Stage==0?1f:Size;}}
        internal float Volume {get{return Stage==0?1f:Gain;}}
    }
    internal sealed class SkillBinding
    {
        readonly float seconds,intensity,radius,volume;
        readonly int[] routes;
        internal SkillBinding(float seconds,float intensity,float radius,float volume,params int[] routes) {
            this.seconds=seconds;this.intensity=intensity;this.radius=radius;this.volume=volume;
            this.routes=routes;
        }
        void Mix(ref SkillState state,float held) {
            state.Power=Math.Min(1f,held/seconds);
            state.Strength=intensity*(.52f+.48f*state.Power);
            state.Size=radius*(.72f+.28f*state.Power);
            state.Gain=volume*(.48f+.52f*state.Power);
        }
        static bool Valid(float held) {return held>=0f&&!float.IsInfinity(held);}
        internal bool Update(ref SkillState state,float held) {
            if(state.Stage!=1||!Valid(held)) return false;
            Mix(ref state,held);
            return true;
        }
        internal GameCue Enter(ref SkillState state,string signal,float held,GameCue[] cues) {
            if(!Valid(held)) return null;
            int stage;
            switch(signal) {
                case "charge": stage=1;break;
                case "release": stage=2;break;
                case "hit": stage=3;break;
                case "guard": stage=4;break;
                case "ground": stage=5;break;
                case "cancel": stage=6;break;
                default: return null;
            }
            int prev=state.Stage;
            bool valid=stage==1 ? prev==0||prev>=3 :
                prev==1 ? stage==2||stage==6 : prev==2&&stage>=3;
            if(!valid||cues==null||routes.Length!=6) return null;
            int index=routes[stage-1];
            if(index<0||index>=cues.Length) return null;
            if(stage==1||prev==1) Mix(ref state,stage==1?0f:held);
            state.Stage=stage;
            return cues[index];
        }
    }

    internal sealed class Clip
    {
        public readonly uint Seed;
        public readonly float Duration;
        public readonly bool Loop;
        public readonly Layer[] Layers;
        public readonly int VertexCount;
        public readonly bool Baked;
        public readonly float Turbulence;
        public readonly float LodStart,LodEnd,Focus,ContactFadeCm;
        public readonly bool Cast, Impact;
        readonly int projectile,anchors,trails;
        public CastBinding Binding(int i) {
            if(!Cast||i<0||i>=Layers.Length) return CastBinding.Fixed;
            if(i==projectile) return CastBinding.Projectile;
            if((anchors & (1<<i))!=0) return CastBinding.Origin;
            return (trails & (1<<i))!=0?CastBinding.Trail:CastBinding.Fixed;
        }
        readonly GameCue[] events;
        readonly SkillBinding skill;
        internal GameCue EnterSkill(ref SkillState state,string signal,float held) {
            return skill==null?null:skill.Enter(ref state,signal,held,events);
        }
        internal bool UpdateCharge(ref SkillState state,float held) {
            return skill!=null&&skill.Update(ref state,held);
        }
        public GameCue FindEvent(string id) {
            if(events!=null) foreach(var cue in events) if(cue.Id==id) return cue;
            return null;
        }
        public float EventTime(bool hit) {
            if(!Cast||projectile<0||projectile>=Layers.Length||(hit&&!Impact)) return -1f;
            float at=Layers[projectile].Delay+(hit?Layers[projectile].Life:0f);
            return at>=0f&&at<Duration?at:-1f;
        }
        public float DistanceLod(float meters) {
            return LodEnd>LodStart&&meters>LodStart?Math.Min(1f,(meters-LodStart)/(LodEnd-LodStart)):0f;
        }
        public readonly Spatial[] Fields;
        public Clip(uint seed,float duration,bool loop,Layer[] layers,bool baked=false,float turbulence=1f,float lodStart=0f,float lodEnd=0f,float focus=0f,bool cast=false,bool impact=false,float contactFadeCm=0f,
            int projectile=-1,int anchors=0,int trails=0,GameCue[] events=null,SkillBinding skill=null)
        {
            this.events=events;this.skill=skill;
            Focus=focus;Cast=cast;Impact=impact;ContactFadeCm=contactFadeCm;
            this.projectile=projectile;this.anchors=anchors;this.trails=trails;
            Baked=baked;Turbulence=turbulence;LodStart=lodStart;LodEnd=lodEnd;
            Seed=seed; Duration=duration; Loop=loop; Layers=layers;
            Fields=new Spatial[layers.Length];
            for(int i=0;i<layers.Length;i++) {
                var l=layers[i];
                VertexCount+=l.QuadCount*4;
            }
        }
    }
    // Per instance, shared by both managed players. Invalid vector updates
    // leave the entire previous value intact.
    internal sealed class Controls
    {
        public V Tint = new V(1f,1f,1f);
        public float Intensity = 1f, Radius = 1f;
        static bool Finite(float n) {return !float.IsNaN(n)&&!float.IsInfinity(n);}
        public static bool Valid(float x,float y,float z) {return Finite(x)&&Finite(y)&&Finite(z);}
        static float Color(float n) {return Math.Max(0f,Math.Min(4f,n));}
        public void SetColor(float x,float y,float z) {
            if(Valid(x,y,z)) Tint=new V(Color(x),Color(y),Color(z));
        }
        public void SetIntensity(float n) {if(Finite(n)) Intensity=Math.Max(0f,Math.Min(16f,n));}
        public void SetRadius(float n) {if(Finite(n)) Radius=Math.Max(.01f,Math.Min(100f,n));}
        public void Reset() {Tint=new V(1f,1f,1f);Intensity=Radius=1f;}
    }
    // See Placement in TsubuNovaCore.h. Apply to instance vertices only.
    internal struct Placement
    {
        readonly float radius,pivot;
        readonly V offset,launch,side;
        readonly bool aim,aimBeam;
        public Placement(float scale,Clip clip,bool targeted,V target)
        {
            radius=scale;
            pivot=clip.Focus;
            aim=clip.Cast&&targeted;
            aimBeam=!clip.Cast&&targeted;
            offset=targeted?target-new V(0,0,clip.Focus*scale):new V(0,0,clip.Focus*(1f-scale));
            launch=targeted?target*(-1f/scale):new V();
            float d=(float)Math.Sqrt(target.X*target.X+target.Y*target.Y);
            side=d>.001f?new V(-target.Y/d,target.X/d,0):new V(0,1,0);
        }
        public V Point(V p) {return p*radius+offset;}
        public V Unplace(V p) {return (p-offset)*(1f/radius);}
        public Layer Bind(Layer l,CastBinding binding)
        {
            if(aimBeam&&l.Path==MotionId.Beam) {
                if(l.Pose.Active) l.Size*=l.Pose.Scale;
                l.Pose=default(LayerPose);
                l.Offset=pivot;
                l.Route=new Travel {Active=true,From=launch};
                return l;
            }
            if(!aim||binding==CastBinding.Fixed) return l;
            l.Pose=default(LayerPose);
            if(binding!=CastBinding.Trail) {
                l.Route.From=launch;
                l.Route.To=binding==CastBinding.Origin?launch:new V();
            } else {
                l.Route=new Travel {AimedArc=true,From=launch,To=side};
            }
            return l;
        }
    }
    internal struct Vertex
    {
        public V Position, RGB;
        public float U, TexV, Energy, Style;
        public Vertex(V p,float u,float v,V rgb,float energy,float style)
        {
            Position=p; U=u; TexV=v; RGB=rgb; Energy=energy; Style=style;
        }
    }
    internal static class Simulation
    {
        const float Tau=6.28318530718f;
        public const int Steps=RuntimeLimits.TrailSteps;
        static float Sin(float x) {return (float)Math.Sin(x);}
        static float Cos(float x) {return (float)Math.Cos(x);}
        static float Root(float x) {return (float)Math.Sqrt(x);}
        static float Clamp(float x) {return x<0?0:x>1?1:x;}
        static float Fade(float x) {x=Clamp(x);return x*x*(3f-2f*x);}
        internal static float Random(uint x)
        {
            unchecked {
                x ^= x>>16; x *= 0x7feb352du;
                x ^= x>>15; x *= 0x846ca68bu;
                x ^= x>>16;
                return (x>>8)*(1f/16777216f);
            }
        }
        struct Particle
        {
            public float Phase, Direction, Radial, Noise, Bright, Band;
            public Particle(uint id,int i)
            {
                Phase=Random(id); Direction=Random(id+1); Radial=Random(id+2);
                Noise=Random(id+3)*2f-1f; Bright=Random(id+4); Band=(i%3)/3f;
            }
            public V At(Layer l,float t,V right,V up,float mass,float clock)
            {
                float s=l.Spread,d=l.Life*t,a=Tau*(Direction+t*l.Turns);
                float r=l.Radius*(1f-s*Radial),z=l.Height*t;
                switch(l.Path)
                {
                    case MotionId.Vortex:
                        a=Tau*(Band+(Direction-.5f)*s+l.Turns*t)+s*.52f*Sin(11f*t+Noise*4f);
                        r*=.22f+.92f*Sin(2.3f*t)+s*.16f*Sin(14f*t+Phase*Tau);
                        z+=s*l.Height*.09f*Noise;
                        break;
                    case MotionId.Orbit: z=Noise*l.Height+s*l.Height*Sin(a*2f);break;
                    case MotionId.Burst:
                        r*=1f-(1f-t)*(1f-t)*(1f-t);
                        z=l.Height*Noise*(2f*t-t*t);
                        break;
                    case MotionId.Bolt:
                        return BoltPoint(t,clock,l.Radius,l.Height,l.Offset,s,Phase,Direction,Radial,Noise);
                    case MotionId.Arc:
                        if(l.Route.AimedArc)
                            return l.Route.From*(1f-t)+l.Route.To*(l.Radius*s*Noise*.17f)+
                                new V(0,0,l.Offset+4f*t*(1f-t)*l.Height*(1f+.26f*Noise*s));
                        return new V(l.Radius*(t-1f),l.Radius*s*Noise*.17f,l.Offset+4f*t*(1f-t)*l.Height*(1f+.26f*Noise*s));
                    case MotionId.Surge:
                        a=Tau*(Band+.08f*s*Noise+t*l.Turns);
                        r*=1f-.94f*t*t;
                        z=l.Height*(.072f*Sin(t*12f+Direction*2f)+t*t*t+.22f*Sin(3.14f*t)*Radial);
                        break;
                    case MotionId.Nova: {
                        float range=(1f-s*Radial)*(1f-(1f-t)*(1f-t)*(1f-t));
                        r=l.Radius*range*Root(1f-Noise*Noise);
                        a+=s*range*(.18f*Sin(7f*t+Tau*Phase)+.28f*t*Noise);
                        z=l.Height*range*(Noise+.085f*s*Sin(t*12f+Direction*Tau));
                        break;
                    }
                    case MotionId.Fountain: r*=t;z*=1f+s*.6f*Noise;break;
                    case MotionId.Rain: r=l.Radius*Root(Radial);z=l.Height*(1f-t);break;
                    case MotionId.Drift:
                        r=l.Radius*(Root(Radial)+s*.14f*Sin(t*9f+Noise*4f));
                        z+=Noise*l.Height*s*.2f;
                        break;
                    case MotionId.Gather:
                        return GatherPoint(t,l.Life,l.Radius,l.Height,l.Offset,s,l.Turns,l.Gravity,Direction,Radial,Noise,Phase);
                    case MotionId.Infall: {
                        float phi=Tau*(Direction+l.Turns*t*(.42f+.58f*t));
                        float dist=l.Radius*(1f-.985f*t*t)*(.69f+.31f*Radial);
                        V p=(new V(.894f,.36f,.268f)*Cos(phi)+new V(-.134f,-.352f,.926f)*(s*Sin(phi)+.021f*Noise)
                            +new V(-.428f,.863f,.267f)*(Sin(phi)*Root(1f-s*s)))*dist;
                        float x=p.Dot(right),y=p.Dot(up);
                        float h=l.Height*(1f+.024f*Noise);
                        float m=mass*.5f*(1f+Root(1f+4f*h*h/(x*x+y*y+.001f)));
                        float tilt=.025f*Noise;
                        return right*((x*Cos(tilt)-y*Sin(tilt))*m)
                            +up*((x*Sin(tilt)+y*Cos(tilt))*m)+new V(0,0,l.Offset);
                    }
                }
                float finalZ=z+l.Offset+.5f*l.Gravity*d*d;
                if(l.Forces.Range==0f&&l.Path==MotionId.Nova&&l.Gravity<0&&l.Offset>=0&&finalZ<0) finalZ=-finalZ*.14f*(1f-t);
                return new V(r*Cos(a),r*Sin(a),finalZ);
            }
        // BEGIN GENERATED FORCES
        static V XYZ(float x,float y,float z) {return new V(x,y,z);}
        // Every sample starts at the particle's own birth. Fixed steps and
        // interpolation keep scrubbing and eight-segment trails on one path.
        static V Deflect(V v,V n,ForceField f) {
            float speed=v.Dot(n);
            if(speed>=0.0f) return v;
            float restitution=speed<-6.0f?f.Bounce:0.0f;
            return (v-n*speed)*(1.0f-f.Friction)-n*(speed*restitution);
        }
        static V Outside(V p,V center,ForceField f) {
            V d=p-center;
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
                    V axis=planar>0.00001f?XYZ(d.X,d.Y,0.0f)*(1.0f/Root(planar)):XYZ(1.0f,0.0f,0.0f);
                    p=XYZ(center.X,center.Y,f.FloorZ)+axis*radius;
                }
            }
            return p;
        }
        static V CollisionCross(V a,V b) {
            return XYZ(a.Y*b.Z-a.Z*b.Y,a.Z*b.X-a.X*b.Z,a.X*b.Y-a.Y*b.X);
        }
        static V SurfaceVector(ForceField f,int k) {
            return XYZ(f.Surface[k],f.Surface[k+1],f.Surface[k+2]);
        }
        // Traverse the editor's flat BVH. Sweep the complete step, including
        // its start, so fast sparks can hit either side of an open triangle.
        static float SurfaceHit(ForceField f,V pos,V step,float hit,ref V normal) {
            V end=pos+step*hit;
            int i=0;
            while(i+8<=f.SurfaceSize) {
                int next=(int)f.Surface[i+6],count=(int)f.Surface[i+7];
                if(next<=i||next>f.SurfaceSize||count<0||count>4) break;
                V lo=SurfaceVector(f,i),hi=SurfaceVector(f,i+3);
                if((pos.X<lo.X&&end.X<lo.X)||(pos.X>hi.X&&end.X>hi.X)||
                   (pos.Y<lo.Y&&end.Y<lo.Y)||(pos.Y>hi.Y&&end.Y>hi.Y)||
                   (pos.Z<lo.Z&&end.Z<lo.Z)||(pos.Z>hi.Z&&end.Z>hi.Z)) {
                    i=next;
                    continue;
                }
                i+=8;
                if(count==0) continue;
                for(int face=0;face<count&&i+9<=next;face++,i+=9) {
                    V a=SurfaceVector(f,i),u=SurfaceVector(f,i+3),v=SurfaceVector(f,i+6);
                    V h=CollisionCross(step,v),s=pos-a;
                    float det=u.Dot(h);
                    if(det>-0.00000001f&&det<0.00000001f) continue;
                    float b=s.Dot(h)/det;
                    if(b< -0.00001f||b>1.00001f) continue;
                    V q=CollisionCross(s,u);
                    float c=step.Dot(q)/det;
                    if(c< -0.00001f||b+c>1.00001f) continue;
                    float at=v.Dot(q)/det;
                    if(at<0.0f||at>=hit) continue;
                    V n=CollisionCross(u,v);
                    float scale=Root(n.Dot(n));
                    if(scale<=0.00000001f) continue;
                    normal=n*((det<0.0f?-1.0f:1.0f)/scale);
                    hit=at;
                }
                i=next;
            }
            return hit;
        }

        public void Trace(Layer l,float age,float length,V right,V up,float mass,float clock,V[] points) {
            ForceField f=l.Forces;
            V center=XYZ(f.X,f.Y,f.Z),wind=XYZ(f.WindX,f.WindY,f.WindZ);
            V basePoint=At(l,0.0f,right,up,mass,clock);
            if(l.Sprite==ShapeId.Petal) basePoint=basePoint+PetalSlip(0.0f,Phase,Noise,l.Size,l.Spread);
            V pos=Outside(basePoint,center,f),drift=XYZ(0.0f,0.0f,0.0f);
            int steps=24+(int)(l.Life*14.0f);
            if(steps>72) steps=72;
            float dt=l.Life/steps;
            int sample=l.Trail>0.0f?8:0;
            float invDt=1.0f/dt,drag=1.0f/(1.0f+f.Drag*dt);
            for(int s=1;s<=steps;s++) {
                float t=(float)s/steps;
                V goal=At(l,t,right,up,mass,clock);
                if(l.Sprite==ShapeId.Petal) goal=goal+PetalSlip(t,Phase,Noise,l.Size,l.Spread);
                V natural=(goal-basePoint)*invDt;
                basePoint=goal;
                V force=wind;
                V relative=pos-center;
                float dist2=relative.Dot(relative);
                if(dist2<f.Range*f.Range) {
                    float dist=Root(dist2);
                    float q=1.0f-dist/f.Range;
                    float strength=q*q*(3.0f-2.0f*q)/Root(dist2+0.0064f*f.Range*f.Range);
                    V tangent=XYZ(-relative.Y,relative.X,0.0f);
                    force=force+(tangent*f.Spin-relative*f.Pull)*strength;
                }
                if(f.Gust>0.0f) {
                    // A smooth divergence-free wind. Each component depends on
                    // the other axes so nearby sparks travel in coherent eddies.
                    float u=t*l.Life*2.5f+Phase*0.35f;
                    V curl=XYZ(Sin(pos.Y*0.031f+pos.Z*0.012f+u),
                        Cos(pos.X*0.024f-pos.Z*0.019f-u*1.3f),
                        Sin(pos.X*0.016f+pos.Y*0.028f+u*0.8f));
                    force=force+curl*f.Gust;
                }
                V v=(natural+drift+force*dt)*drag;
                // Legacy layers still take a single sweep. Mesh layers can
                // strike a wall, a floor and another face in the same step.
                float began=0.0f;
                for(int pass=0;pass<3;pass++) {
                    V step=v*(dt*(1.0f-began));
                    float hit=1.0f;
                    V normal=XYZ(0.0f,0.0f,1.0f);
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
                                V n=relative+step*hit;
                                normal=n*(1.0f/Root(n.Dot(n)+0.0000001f));
                            }
                        }
                    }
                    float primitive=hit;
                    if(f.SurfaceSize>0) hit=SurfaceHit(f,pos,step,hit,ref normal);
                    if(hit<1.0f) v=Deflect(v,normal,f);
                    V contact=pos+step*hit;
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
                        V point=mix<=until?pos+step*((mix-began)/(1.0f-began)):contact+v*(dt*(mix-until));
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
        }
        static readonly V DiskAxis=new V(-.2471f,-.1224f,.9612f);
        // Interleave adjacent meshes and gas by signed camera depth. The
        // vertex order changes while the triangle index buffer stays stable.
        public static void OrderSurfaces(Clip clip, Vertex[] frame, V right, V up,
                                         int[] order, float[] depth, bool hasCache)
        {
            V eye=new V(up.Y*right.Z-up.Z*right.Y,up.Z*right.X-up.X*right.Z,up.X*right.Y-up.Y*right.X);
            if(hasCache) {
                for(int j=0;j<order.Length;j++) {
                    int k=4*j;order[j]=k;
                    depth[j]=(frame[k].Position+frame[k+1].Position+frame[k+2].Position+frame[k+3].Position).Dot(eye);
                }
                System.Array.Sort(depth,order);
                return;
            }
            int start=0,q=0;
            for(int k=0;k<=clip.Layers.Length;k++){
                if(k<clip.Layers.Length&&(clip.Layers[k].Path==MotionId.Rock||clip.Layers[k].Path==MotionId.Volume||clip.Layers[k].Path==MotionId.Debris)){
                    Layer l=clip.Layers[k];
                    int end=q+l.QuadCount;
                    for(;q<end;q++){
                        int j=4*q;
                        order[q]=j;
                        depth[q]=(frame[j].Position+frame[j+1].Position+frame[j+2].Position+frame[j+3].Position).Dot(eye);
                    }
                } else {
                    if(q>start) System.Array.Sort(depth,order,start,q-start);
                    if(k==clip.Layers.Length) break;
                    Layer l=clip.Layers[k];
                    int end=q+l.QuadCount;
                    for(;q<end;q++) order[q]=4*q;
                    start=end;
                }
            }
        }
        public static float DiskSlope(V right,V up) {
            float x=right.Dot(DiskAxis),y=up.Dot(DiskAxis);
            return Root(Clamp(1f-x*x-y*y));
        }
        static V Side(V delta,V right,V up)
        {
            float x=delta.Dot(right),y=delta.Dot(up);
            return (up*x-right*y)*(1f/Root(x*x+y*y+1e-10f));
        }
    // BEGIN GENERATED SURFACES
    // Two hemispheres use the same disc chart. The petals profile folds each
    // chart from its root, so a single azimuth can have several depths. There
    // is no camera input. Closing the seam at angle zero keeps the edges exact.
    internal const int SurfaceQuads = 2*RuntimeLimits.SurfaceSectors*RuntimeLimits.SurfaceRings;

    // The low two profile bits preserve the existing shape ID. A fixed
    // grid uses fewer slots in exported clips. Auto morphs the intermediate
    // vertices into their neighbours and keeps the clip's offsets stable.
    internal static int SectorsFor(int grid) {
        return grid==RuntimeLimits.GridCompact?RuntimeLimits.SurfaceSectors/2:
               grid==RuntimeLimits.GridLow?RuntimeLimits.LowSectors:
               grid==RuntimeLimits.GridMedium?RuntimeLimits.MediumSectors:RuntimeLimits.SurfaceSectors;
    }
    internal static int RingsFor(int grid) {
        return grid==RuntimeLimits.GridCompact?RuntimeLimits.SurfaceRings/2:
               grid==RuntimeLimits.GridLow?RuntimeLimits.LowRings:
               grid==RuntimeLimits.GridMedium?RuntimeLimits.MediumRings:RuntimeLimits.SurfaceRings;
    }
    internal static int QuadsForSurface(int profile) {
        int grid=profile/RuntimeLimits.ProfileStride;
        return 2*SectorsFor(grid)*RingsFor(grid);
    }

    // Vertex colours carry the premultiplied drawing so one small RGB grid
    // works in every player without extra samplers, file IO or image codecs.
    internal const int TextureQuads = RuntimeLimits.TextureSteps*RuntimeLimits.TextureSteps;

    // Use one grid period in repeating mode. Mirroring takes a round trip.
    // Pixel coordinates stay bounded by the public tile and speed limits.
    static float FlowPosition(float x,bool mirror) {
        int last=RuntimeLimits.TextureSteps;
        int period=mirror?2*last:last+1;
        if(!(x>-4096.0f&&x<4096.0f)) return 0.0f;
        x-=period*(int)(x/period);
        if(x<0.0f) x+=period;
        if(x>=period) return 0.0f;
        return mirror&&x>last?period-x:x;
    }
    static V GridPixel(byte[] pixels,int row,int column) {
        int p=(row*(RuntimeLimits.TextureSteps+1)+column)*3;
        return new V((float)pixels[p],(float)pixels[p+1],(float)pixels[p+2]);
    }
    static V FlowPixel(byte[] pixels,TextureFlow flow,int row,int column,float phase) {
        if(flow.Tiles==0) return GridPixel(pixels,row,column);
        int width=RuntimeLimits.TextureSteps;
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
        V a=GridPixel(pixels,y0,x0)*(1.0f-u)+GridPixel(pixels,y0,x1)*u;
        V b=GridPixel(pixels,y1,x0)*(1.0f-u)+GridPixel(pixels,y1,x1)*u;
        return a*(1.0f-v)+b*v;
    }

    static Vertex TexturePoint(V center,V axisX,V axisY,V axisZ,V tint,
            float energy,float style,int profile,float depth,float phase,
            byte[] pixels,TextureFlow flow,float side,int column,int row) {
        float u=2.0f*column/RuntimeLimits.TextureSteps-1.0f,v=1.0f-2.0f*row/RuntimeLimits.TextureSteps;
        V sampleColor=FlowPixel(pixels,flow,row,column,phase);
        V rgb=new V(tint.X*sampleColor.X,tint.Y*sampleColor.Y,tint.Z*sampleColor.Z);
        float x=u,y=v,h=0.0f;
        if(profile!=ProfileId.Plane) {
            // Map the square to two hemispheres with a shared equator.
            x*=Root(1.0f-0.5f*v*v);
            y*=Root(1.0f-0.5f*u*u);
            h=depth*side*Root((1.0f-u*u)*(1.0f-v*v));
            if(profile==ProfileId.Petals) h*=0.65f+0.35f*Cos(7.0f*x+phase)*Sin(6.0f*y+phase);
        }
        V position=center+axisX*x+axisY*y+axisZ*h;
        return new Vertex(position,u,v,rgb,energy,style);
    }
    static void TextureMesh(V center,V axisX,V axisY,V axisZ,V tint,float energy,float style,
            int profile,float depth,float phase,float spin,byte[] pixels,TextureFlow flow,Vertex[] vertices,ref int n) {
        V hor=axisX*Cos(spin)+axisY*Sin(spin),ver=axisY*Cos(spin)-axisX*Sin(spin);
        tint=tint*(1.0f/255.0f);
        if(profile!=ProfileId.Plane) energy*=0.5f;
        for(int side=profile==ProfileId.Plane?1:-1;side<=1;side+=2) {
            for(int row=0;row<RuntimeLimits.TextureSteps;row++) {
                Vertex a=TexturePoint(center,hor,ver,axisZ,tint,energy,style,profile,depth,phase,pixels,flow,side,0,row+1);
                Vertex d=TexturePoint(center,hor,ver,axisZ,tint,energy,style,profile,depth,phase,pixels,flow,side,0,row);
                for(int column=1;column<=RuntimeLimits.TextureSteps;column++) {
                    Vertex b=TexturePoint(center,hor,ver,axisZ,tint,energy,style,profile,depth,phase,pixels,flow,side,column,row+1);
                    Vertex c=TexturePoint(center,hor,ver,axisZ,tint,energy,style,profile,depth,phase,pixels,flow,side,column,row);
                    vertices[n++]=a;vertices[n++]=b;vertices[n++]=c;vertices[n++]=d;
                    a=b;d=c;
                }
            }
        }
    }

    static Vertex SurfacePoint(V center,V axisX,V axisY,V axisZ,V tint,
            float energy,float style,int profile,float depth,float phase,float spin,
            float side,int sector,int ring,bool shader,int sectors,int rings,float morph,V eye,bool facing) {
        float uGrid=sector-(sector%2)*morph;
        float vGrid=ring-(ring%2)*morph;
        float a=sector==sectors?0.0f:Tau*uGrid/sectors;
        float f=vGrid/rings;
        float h,r,uv,angle=a+spin;
        float radial=0.0f,tangent=0.0f,axial=0.0f;
        if(profile==ProfileId.Petals) {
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
        if(!shader&&profile==ProfileId.Shell)
            h+=depth*r*r*(0.23f*Sin(3.0f*a+phase)+0.12f*Cos(5.0f*a-phase));
        V position=center+axisX*(r*Cos(angle))+axisY*(r*Sin(angle))+axisZ*h;
        // Red carries signed depth in [0,1] on the same channel as a rock's
        // local Z. Blue carries the animated tint blend. Wave uses normal RGB.
        if(shader) tint.X=0.5f+0.25f*h;
        if(facing) {
            // Keep the signed dot until after raster interpolation. Taking
            // the absolute value here would split the rim at the silhouette.
            float ca=Cos(angle),sa=Sin(angle);
            V normal=axisX*(ca*radial-sa*tangent)+axisY*(sa*radial+ca*tangent)+axisZ*axial;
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
        return new Vertex(position,u,v,tint,energy*0.5f,style);
    }

    static void SurfaceMesh(V center,V axisX,V axisY,V axisZ,V tint,float energy,float style,
            int profile,float depth,float phase,float spin,bool shader,float lod,V eye,bool facing,Vertex[] vertices,ref int n) {
        int grid=profile/RuntimeLimits.ProfileStride;
        int sectors=SectorsFor(grid),rings=RingsFor(grid);
        int allocated=2*sectors*rings;
        profile%=RuntimeLimits.ProfileStride;
        float morph=grid==RuntimeLimits.GridAuto?Fade(lod):0.0f;
        if(morph>=1.0f) {
            sectors/=2;rings/=2;morph=0.0f;
        }
        if(!shader&&style>=14.0f) {
            V originalX=axisX;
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
                    vertices[n++]=a;vertices[n++]=b;vertices[n++]=c;vertices[n++]=d;
                    a=d;b=c;
                }
            }
        }
        int padding=allocated-2*sectors*rings;
        if(padding>0) {Array.Clear(vertices,n,padding*4);n+=padding*4;}
    }

    // Four tapered faces and four cut tips use the same eight-quad
    // allocation as a trail. The mesh is independent of the camera.
    static void IceCrystal(V basePoint,V rise,V axis,float width,float phase,V tint,float energy,V right,V up,Vertex[] vertices,ref int n) {
        V across=new V(-axis.Y,axis.X,0.0f);
        float length=Root(rise.Dot(rise)+0.000001f);
        float tilt=rise.Dot(axis)/length;
        V along=new V(axis.X*rise.Z/length,axis.Y*rise.Z/length,-tilt);
        float twist=Tau*phase;
        float shoulder=0.52f+0.16f*Sin(11.0f*phase);
        V tip=basePoint+rise*2.0f;
        V neck=basePoint+rise*(1.0f+shoulder);
        V source=new V(-0.46f,0.41f,0.79f);
        for(int i=0;i<4;++i) {
            float a=twist+Tau*0.25f*i;
            V p=across*Cos(a)+along*Sin(a);
            V q=along*Cos(a)-across*Sin(a);
            V normal=(p+q)*0.70710678f;
            float incidence=normal.Dot(source);
            float viewX=normal.Dot(right),viewY=normal.Dot(up);
            float grazing=Fade(2.3f*(viewX*viewX+viewY*viewY-0.55f));
            float light=energy*(0.48f+0.31f*incidence+0.28f*grazing);
            V bottomA=basePoint+p*(0.58f*width),bottomB=basePoint+q*(0.58f*width);
            V topA=neck+p*width,topB=neck+q*width;
            Vertex v0=new Vertex(bottomA,-1.0f,-1.0f,tint,light,15.25f);
            Vertex v1=new Vertex(bottomB,1.0f,-1.0f,tint,light,15.25f);
            Vertex v2=new Vertex(topB,1.0f,shoulder,tint,light,15.25f);
            Vertex v3=new Vertex(topA,-1.0f,shoulder,tint,light,15.25f);
            vertices[n++]=v0;vertices[n++]=v1;vertices[n++]=v2;vertices[n++]=v3;
            float flash=energy*(0.87f-0.33f*incidence+0.26f*grazing);
            v0=new Vertex(topA,-1.0f,shoulder,tint,flash,15.25f);
            v1=new Vertex(topB,1.0f,shoulder,tint,flash,15.25f);
            v2=new Vertex(tip,0.0f,1.0f,tint,flash,15.25f);
            v3=v2;
            vertices[n++]=v0;vertices[n++]=v1;vertices[n++]=v2;vertices[n++]=v3;
        }
    }

    // Keep the particle centres in emitter space as the camera moves.
    // Age samples the same path for a sprite and every section of its tail.
    static V GatherPoint(float age,float life,float radius,float height,float offset,float spread,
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
        return new V(Cos(angle)*distance,Sin(angle)*distance,z+offset);
    }

    // Use a common trunk, then separate toward persistent 3D fork endpoints.
    // All movement is continuous in time, even during a bright return stroke.
    static V BoltPoint(float t,float clock,float radius,float height,float offset,float spread,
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
        return new V(radius*(x+branch*Cos(arc)+jag),radius*(y+branch*Sin(arc)-0.58f*jag),z);
    }
    static float BoltLight(float clock,float phase) {
        float flare=0.5f+0.5f*Cos(27.0f*clock+0.9f*phase+0.6f*Sin(13.0f*clock));
        float residual=0.31f+0.13f*Sin(12.0f*clock+Tau*phase);
        return Fade(clock*45.0f)*Fade((1.0f-clock)*2.6f)*(residual+0.67f*flare*flare);
    }

    // A petal slips sideways as it rolls. Its two local axes are perpendicular
    // even when viewed edge on, independently of the observer's camera.
    static V PetalSlip(float age,float phase,float noise,float size,float spread) {
        float sway=Tau*(age*(1.7f+0.42f*noise)+phase);
        float a=Tau*phase+0.37f*Sin(0.72f*sway);
        float slip=size*spread*(2.45f*Sin(sway)+0.63f*Sin(2.1f*sway));
        return new V(slip*Cos(a),slip*Sin(a),size*spread*0.48f*Cos(2.0f*sway));
    }
    static V PetalAxis(float age,float phase,float noise,float heading,float width,bool across) {
        float flutter=Tau*(phase+age*(1.55f+0.52f*noise));
        float yaw=Tau*heading+1.76f*age*noise+0.54f*Sin(flutter);
        float tilt=0.71f+0.87f*Sin(flutter+0.53f)+0.28f*Sin(2.63f*flutter);
        if(across) return new V(-Sin(yaw)*width,Cos(yaw)*width,0.0f);
        return new V(Cos(yaw)*Cos(tilt)*width,Sin(yaw)*Cos(tilt)*width,Sin(tilt)*width);
    }

    // Stable particle indices keep phases and force trajectories identical across
    // distances. Fade one sixth of the transition at a time, retiring the tail
    // first. Small accents, authored meshes, surfaces and gas are preserved.
    static float ParticleWeight(int path,int count,int index,float lod) {
        if(!(lod>0.0f)||count<=12||!(path<=MotionId.Infall||path==MotionId.Nova||path==MotionId.Gather||path==MotionId.Arc||path==MotionId.Surge)) return 1.0f;
        int floorCount=(count+3)/4;
        if(floorCount<12) floorCount=12;
        if(index<floorCount) return 1.0f;
        float rank=((float)(index-floorCount)+0.5f)/(count-floorCount);
        return Fade(6.0f*(1.0f-lod)-5.0f*rank);
    }

    // A beam joins two positions at the same instant. Travel provides
    // endpoints and an optional parabolic bend, never a second translation.
    static V BeamCross(V a,V b) {
        return new V(a.Y*b.Z-a.Z*b.Y,a.Z*b.X-a.X*b.Z,a.X*b.Y-a.Y*b.X);
    }
    static V BeamUnit(V v,V fallback) {
        float d=v.Dot(v);
        return d>0.0000001f?v*(1.0f/Root(d)):fallback;
    }
    static V BeamSide(V tangent,V right,V up) {
        return BeamUnit(up*tangent.Dot(right)-right*tangent.Dot(up),right);
    }
    static V BeamPoint(V start,V span,Travel route,float t) {
        float d=1.0f-t;
        V p=start+span*t;
        p.Z+=4.0f*route.Lift*t*d;
        return p+route.Outgoing*(3.0f*d*d*t)+route.Incoming*(3.0f*d*t*t);
    }
    static V BeamAxis(V span,Travel route,float t) {
        float d=1.0f-t;
        V tangent=span;
        tangent.Z+=4.0f*route.Lift*(1.0f-2.0f*t);
        tangent=tangent+route.Outgoing*(3.0f*d*(1.0f-3.0f*t))+route.Incoming*(3.0f*t*(2.0f-3.0f*t));
        return BeamUnit(tangent,BeamUnit(span,span));
    }
    // Project the previous radial direction onto the next tangent plane.
    // This avoids a pinched tube when the beam curves out of its initial plane.
    static V BeamRadial(V axis,V preferred) {
        float z=axis.Z;
        V basis=new V(0.0f,0.0f,1.0f);
        if(z>0.9f||z< -0.9f) basis=new V(0.0f,1.0f,0.0f);
        V alt=BeamUnit(BeamCross(axis,basis),preferred);
        return BeamUnit(preferred-axis*preferred.Dot(axis),alt);
    }
    // The longitudinal coordinate is continuous across all sections. A
    // physical tube carries the spirals. Only the soft core faces the lens.
    static void BeamMesh(Layer l,int mode,float clock,float seed,V right,V up,Vertex[] vertices,ref int n) {
        V from=new V(-0.5f*l.Radius,0.0f,-0.5f*l.Height);
        V to=new V(0.5f*l.Radius,0.0f,0.5f*l.Height);
        Travel route=l.Route;
        if(l.Route.Active) {
            from=route.From;to=route.To;
        }
        V span=to-from;
        from.Z+=l.Offset;
        float energy=l.Glow*Fade(32.0f*clock)*Fade(9.0f*(1.0f-clock));
        if(span.Dot(span)<0.000001f||energy<=0.0f||l.Size<=0.0f) {
            int padding=RuntimeLimits.BeamQuads;
            Array.Clear(vertices,n,padding*4);n+=padding*4;
            return;
        }
        float run=l.Trail>0.0f&&l.Trail<l.Life*0.75f?l.Trail:l.Life*0.75f;
        float reach=l.Trail<=0.0f?1.0f:Fade(clock*l.Life/run);
        float power=energy*(0.97f+0.03f*Sin(clock*Tau*11.0f));
        float size=l.Size*(0.76f+0.24f*Fade(clock*18.0f));
        float phase=0.875f*clock;
        float spread=l.Spread;
        V horizontal=new V(-span.Y,span.X,0.0f);
        V east=new V(1.0f,0.0f,0.0f);
        V xAxis=BeamUnit(horizontal,east);
        V p=from,dir=BeamAxis(span,route,0.0f);
        bool cubic=route.Outgoing.Dot(route.Outgoing)+route.Incoming.Dot(route.Incoming)>0.0f;
        if(cubic) xAxis=BeamRadial(dir,xAxis);
        V refAxis=xAxis;
        V yAxis=BeamCross(dir,xAxis);
        V edge=BeamSide(dir,right,up)*(size*4.0f);
        float r0=0.0f;
        for(int i=0;i<RuntimeLimits.BeamSections;i++) {
            float s0=(float)i/RuntimeLimits.BeamSections;
            float s1=(float)(i+1)/RuntimeLimits.BeamSections;
            float t0=s0*reach,t1=s1*reach;
            V q=BeamPoint(from,span,route,t1);
            V forward=BeamAxis(span,route,t1);
            V next=BeamSide(forward,right,up)*(size*4.0f);
            V nextAxis=cubic?BeamRadial(forward,xAxis):xAxis;
            V normal=BeamCross(forward,nextAxis);
            float blend=0.5f*(t0+t1);
            V tint=l.Start*(1.0f-blend)+l.End*blend;
            float style=48.0f+mode+phase;
            Vertex a=new Vertex(p-edge,-1.0f,s0,tint,power,style);
            Vertex b=new Vertex(p+edge,1.0f,s0,tint,power,style);
            Vertex c=new Vertex(q+next,1.0f,s1,tint,power,style);
            Vertex d=new Vertex(q-next,-1.0f,s1,tint,power,style);
            vertices[n++]=a;vertices[n++]=b;vertices[n++]=c;vertices[n++]=d;

            float taper=Root(4.0f*s1*(1.0f-s1));
            float ripple=Sin(Tau*(2.0f*t1-3.0f*clock));
            float r1=size*taper*(0.45f+spread*(mode==0?0.7f:2.1f)+0.14f*ripple);
            float helix=power*spread*(mode==0?0.4f:1.0f);
            style=52.0f+mode+phase;
            V inner=p+xAxis*r0,outer=q+nextAxis*r1;
            for(int j=0;j<RuntimeLimits.BeamSides;j++) {
                float u=(float)j/RuntimeLimits.BeamSides,v=(float)(j+1)/RuntimeLimits.BeamSides;
                float angle=v==1.0f?0.0f:Tau*v;
                float co=Cos(angle),si=Sin(angle);
                V innerNext=p+(xAxis*co+yAxis*si)*r0;
                V outerNext=q+(nextAxis*co+normal*si)*r1;
                a=new Vertex(inner,u+t0*l.Turns,t0,tint,helix,style);
                b=new Vertex(innerNext,v+t0*l.Turns,t0,tint,helix,style);
                c=new Vertex(outerNext,v+t1*l.Turns,t1,tint,helix,style);
                d=new Vertex(outer,u+t1*l.Turns,t1,tint,helix,style);
                vertices[n++]=a;vertices[n++]=b;vertices[n++]=c;vertices[n++]=d;
                inner=innerNext;outer=outerNext;
            }
            p=q;dir=forward;edge=next;xAxis=nextAxis;yAxis=normal;r0=r1;
        }

        // Both ends remain readable when the shaft foreshortens to a point.
        for(int i=0;i<2+RuntimeLimits.BeamRings;i++) {
            bool ring=i>=2;
            float t=ring?(float)(i-2)/RuntimeLimits.BeamRings+clock*2.0f:(float)i;
            if(ring) t=t-(int)t;
            float at=t*reach;
            V center=BeamPoint(from,span,route,at);
            float radius=size*(ring?(1.8f+spread*3.4f)*(0.7f+t*0.47f):i==0?6.2f:8.0f);
            V tangent=BeamAxis(span,route,at);
            V radial=cubic?BeamRadial(tangent,refAxis):refAxis;
            V x=(ring?radial:right)*radius;
            V y=(ring?BeamCross(tangent,radial):up)*radius;
            V tint=l.Start*(1.0f-at)+l.End*at;
            float e=ring?power*spread*Fade(t*6.0f)*Fade((1.0f-t)*4.0f)*(mode==0?0.14f:mode==3?1.25f:0.58f):power*(i==0?0.74f:1.0f);
            float style=(ring?57.0f:56.0f)+phase;
            Vertex a=new Vertex(center-x-y,-1.0f,-1.0f,tint,e,style);
            Vertex b=new Vertex(center+x-y,1.0f,-1.0f,tint,e,style);
            Vertex c=new Vertex(center+x+y,1.0f,1.0f,tint,e,style);
            Vertex d=new Vertex(center-x+y,-1.0f,1.0f,tint,e,style);
            vertices[n++]=a;vertices[n++]=b;vertices[n++]=c;vertices[n++]=d;
        }

        // Deterministic impact spray, sampled analytically for scrubbing.
        for(int i=0;i<RuntimeLimits.BeamSparks;i++) {
            float age=clock*(3.0f+(i%5)*0.37f)+seed+0.618034f*i;
            age=age-(int)age;
            float theta=i*2.399963f+seed*Tau+clock*1.7f;
            V radial=xAxis*Cos(theta)+yAxis*Sin(theta);
            float speed=size*spread*(4.5f+1.4f*(i%7));
            V velocity=(radial-dir*(0.3f+0.24f*(i%6)))*speed;
            V end=p+velocity*(age*(1.0f-0.36f*age));
            V tail=end-velocity*(0.12f*Fade(age*9.0f));
            V width=BeamSide(velocity,right,up)*(size*0.24f);
            float e=power*spread*Fade(age*14.0f)*Fade(1.0f-age)*Fade((reach-0.93f)*15.0f);
            Vertex a=new Vertex(end-width,-1.0f,0.0f,l.End,e,58.0f);
            Vertex b=new Vertex(end+width,1.0f,0.0f,l.End,e,58.0f);
            Vertex c=new Vertex(tail+width,1.0f,1.0f,l.End,e,58.0f);
            Vertex d=new Vertex(tail-width,-1.0f,1.0f,l.End,e,58.0f);
            vertices[n++]=a;vertices[n++]=b;vertices[n++]=c;vertices[n++]=d;
        }
    }

    // Base and tip at one instant of a preview swing, in local centimetres.
    // The surface spans both points at each sample, independent of the eye.
    static V BladePoint(ref Layer l,float age,float radial) {
        float u=age/l.Life;
        float t=u*u*(3.0f-2.0f*u);
        float angle=Tau*l.Turns*(t-0.5f);
        float x=Sin(angle),y=Cos(angle);
        float arm=l.Radius*radial;
        float rise=l.Height*(t-0.5f);
        float arc=0.5f*l.Gravity*age*(age-l.Life);
        float z=l.Offset+rise+arc+arm*(0.31f*y+0.13f*Sin(angle*2.0f));
        return new V(arm*x,arm*y*0.95f-l.Radius*0.31f,z);
    }

    // Bind the same 3D cross-section to a history of world-space sockets.
    // History is measured on the game clock, independently of time remapping.
    static V BladePosition(ref Layer l,BladePath path,float age,float radial) {
        if(path.Count==0) return BladePoint(ref l,age,radial);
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
        V root=a.Grip+(b.Grip-a.Grip)*blend;
        V tip=a.Tip+(b.Tip-a.Tip)*blend;
        return root+(tip-root)*radial;
    }

    // One continuous sheet and two soft edge strips. The latter remain
    // visible at grazing angles and use the same tangent as the moving edge.
    static void BladeMesh(Layer l,int mode,float clock,V right,V up,BladePath path,float time,Vertex[] vertices,ref int n) {
        float head=path.Count>0?time-l.Delay:clock*l.Life;
        float span=l.Trail>0.0f?l.Trail:0.25f*l.Life;
        float strength=l.Glow*Fade(clock*14.0f)*Fade(6.0f*(1.0f-clock));
        float inner=0.92f-l.Spread*0.84f;
        float phase=clock*0.875f;
        V oldRoot=BladePosition(ref l,path,head,inner);
        V oldTip=BladePosition(ref l,path,head,1.0f);
        V oldSide=right;
        for(int i=0;i<RuntimeLimits.BladeSteps;i++) {
            float v=(float)i/RuntimeLimits.BladeSteps;
            float w=(float)(i+1)/RuntimeLimits.BladeSteps;
            float age=head-span*w;
            V root=BladePosition(ref l,path,age>0.0f?age:0.0f,inner);
            V tip=BladePosition(ref l,path,age>0.0f?age:0.0f,1.0f);
            V motion=oldTip-tip;
            V handle=oldRoot-root;
            if(path.Count>0&&handle.Dot(handle)>motion.Dot(motion)) motion=handle;
            V side=BeamSide(motion,right,up);
            if(i==0) oldSide=side;
            if(side.Dot(oldSide)<0.0f) side=side*(-1.0f);
            float power=motion.Dot(motion)>0.0000001f?strength:0.0f;
            float fade=1.0f-Fade(v);
            V tint=l.Start*fade+l.End*(1.0f-fade);
            float style=59.0f+phase;
            float body=power*(mode==0?0.75f:mode==2?1.28f:1.0f);
            Vertex a=new Vertex(oldRoot,0.0f,v,tint,body,style);
            Vertex b=new Vertex(oldTip,1.0f,v,tint,body,style);
            Vertex c=new Vertex(tip,1.0f,w,tint,body,style);
            Vertex d=new Vertex(root,0.0f,w,tint,body,style);
            vertices[n++]=a;vertices[n++]=b;vertices[n++]=c;vertices[n++]=d;
            for(int j=0;j<2;j++) {
                float drift=mode==1?0.15f*Sin(Tau*(3.0f*v-clock)):0.0f;
                float driftNext=mode==1?0.15f*Sin(Tau*(3.0f*w-clock)):0.0f;
                float radius=l.Size*(j==0?3.6f:1.8f);
                V p=oldTip+(oldRoot-oldTip)*(j==0?0.0f:0.29f+drift);
                V q=tip+(root-tip)*(j==0?0.0f:0.29f+driftNext);
                V edge=oldSide*(radius*(1.0f-v));
                V next=side*(radius*(1.0f-w));
                float energy=power*fade*(j==0?1.16f:mode==0?0.16f:0.65f);
                style=48.0f+mode+phase;
                a=new Vertex(p-edge,-1.0f,v,tint,energy,style);
                b=new Vertex(p+edge,1.0f,v,tint,energy,style);
                c=new Vertex(q+next,1.0f,w,tint,energy,style);
                d=new Vertex(q-next,-1.0f,w,tint,energy,style);
                vertices[n++]=a;vertices[n++]=b;vertices[n++]=c;vertices[n++]=d;
            }
            oldSide=side;oldRoot=root;oldTip=tip;
        }
    }
    // END GENERATED SURFACES

        [ThreadStatic] static V[] forcePoints;
        public static void Sample(Clip clip,float time,V cameraRight,V cameraUp,Vertex[] vertices,Spatial[] states=null,bool baked=false,float lod=0f,Placement placement=default(Placement),BladePath weapon=default(BladePath))
        {
            if(weapon.Marks==null||weapon.Count<0||weapon.Count>RuntimeLimits.BladeHistory||weapon.Count>weapon.Marks.Length)
                weapon=default(BladePath);
            int n=0;
            for(int k=0;k<clip.Layers.Length;k++)
            {
                Layer l=placement.Bind(clip.Layers[k],clip.Binding(k));
                if(weapon.Count>0&&l.Path==MotionId.Blade) l.Pose=default(LayerPose);
                V right=l.Pose.Active?l.Pose.Local(cameraRight):cameraRight;
                V up=l.Pose.Active?l.Pose.Local(cameraUp):cameraUp;
                uint seed=clip.Seed+(uint)k*1000003u;
                if(l.Path==MotionId.Rock||l.Path==MotionId.Volume||l.Path==MotionId.Debris) {
                    if(baked&&l.Path==MotionId.Volume&&l.Sprite!=ShapeId.Spark) {Array.Clear(vertices,n,l.Count*4);n+=l.Count*4;continue;}
                    int startGas=n;
                    var storage=states??clip.Fields;
                    if(storage[k]==null) storage[k]=new Spatial();
                    n=storage[k].Render(l,seed,time,right,up,vertices,n);
                    if(baked&&l.Path==MotionId.Volume) for(int j=startGas;j<n;j+=4)
                        if(vertices[j].Style>=61f) Array.Clear(vertices,j,4);
                    continue;
                }
                float sampleTime=time;
                l=l.Animated(ref sampleTime);
                bool burst=l.Path==MotionId.Burst||l.Path==MotionId.Nova, infall=l.Path==MotionId.Infall||l.Path==MotionId.Gather;
                bool ground=l.Path==MotionId.Ground,fire=l.Path==MotionId.Fireball,ice=l.Path==MotionId.Ice,bolt=l.Path==MotionId.Bolt,flight=l.Path==MotionId.Arc||l.Path==MotionId.Surge;
                float local=sampleTime-l.Delay,clock=Clamp(local/l.Life);
                float mass=Fade(clock*6f)*(1f-Fade((clock-.745f)/.255f));
                int slots=l.QuadCount*4;
                if(slots==0) continue;
                if(local<0 || (l.Path>=MotionId.Infall && l.Path!=MotionId.Nova && clock>=1)) {
                    Array.Clear(vertices,n,slots);n+=slots;continue;
                }
                if(l.Path==MotionId.Blade) {
                    BladeMesh(l,l.Sprite,clock,right,up,weapon,time,vertices,ref n);
                    continue;
                }
                if(l.Path==MotionId.Beam) {
                    BeamMesh(l,l.Sprite,clock,Random(seed),right,up,vertices,ref n);
                    continue;
                }
                if(l.Path==MotionId.Horizon||l.Path==MotionId.Wave||ground||l.Path==MotionId.Shader) {
                    bool custom=l.Path==MotionId.Shader;
                    bool curved=(custom||l.Path==MotionId.Wave)&&l.Profile!=ProfileId.Plane;
                    bool horizon=l.Path==MotionId.Horizon;
                    float d=1f-clock,r=l.Radius*(custom?1f:horizon?3.95f*mass:ground?.52f+.48f*Fade(clock*6f):1.12f*(1f-d*d*d));
                    bool facing=custom&&(l.Sprite&RuntimeLimits.FacingFlag)!=0;
                    int mount=custom?(l.Sprite%RuntimeLimits.FacingFlag)/RuntimeLimits.ShaderSlots:0;
                    V normalEye=facing?BeamCross(right,up):default(V);
                    V hor=new V(r,0,0),ver=new V(0,0,r),c=new V(0,0,l.Offset);
                    if(ground||mount==1||(l.Path==MotionId.Wave&&l.Sprite!=ShapeId.Mist)) ver=new V(0,r,0);
                    if(mount==3) hor=new V(0,r,0);
                    if(mount==2&&!curved) {hor=right*r;ver=up*r;}
                    if(horizon) {
                        float px=right.Dot(DiskAxis),py=up.Dot(DiskAxis);
                        if(px*px+py*py<1e-6f) {px=0;py=1;}
                        float scale=r/Root(px*px+py*py);
                        hor=(right*py-up*px)*scale;ver=(up*py+right*px)*scale;
                    }
                    float energy=l.Glow*(custom?1f:horizon?Fade(mass*8f):ground?Fade(clock*9f)*Fade(d*1.6f):Fade(clock*45f)*d*d);
                    V tint=custom?new V(.5f,0,l.Curve(ChannelId.Color,Clamp((time-l.Delay)/l.Life),clock)):l.Start*d+l.End*clock;
                    if(facing&&!curved) tint.Y=.5f+.5f*normalEye.Dot(BeamUnit(BeamCross(hor,ver),normalEye));
                    float kind=(custom?16f+l.Sprite%RuntimeLimits.ShaderSlots:horizon?8f:ground?11f:l.Sprite==ShapeId.Mist?14f:9f)+clock*.875f*(horizon?Clamp(l.Life*.29f):1f);
                    if(curved||l.Texture!=null) {
                        V axis=mount==3?new V(r,0,0):(mount==1||(l.Path==MotionId.Wave&&l.Sprite!=ShapeId.Mist))?new V(0,0,r):new V(0,r,0);
                        if(l.Texture!=null) {
                            V color=l.Start*(1f-tint.Z)+l.End*tint.Z;
                            TextureMesh(c,hor,ver,axis,color,energy,kind,l.Profile,l.Depth,clock*Tau,clock*Tau*l.Turns,l.Texture,l.Flow,vertices,ref n);
                            continue;
                        }
                        SurfaceMesh(c,hor,ver,axis,tint,energy,kind,l.Profile,l.Depth,clock*Tau,clock*Tau*l.Turns,custom,lod,normalEye,facing,vertices,ref n);
                        continue;
                    }
                    vertices[n++]=new Vertex(c-hor-ver,-1,-1,tint,energy,kind);
                    vertices[n++]=new Vertex(c+hor-ver,1,-1,tint,energy,kind);
                    vertices[n++]=new Vertex(c+hor+ver,1,1,tint,energy,kind);
                    vertices[n++]=new Vertex(c-hor+ver,-1,1,tint,energy,kind);
                    Array.Clear(vertices,n,slots-4);n+=slots-4;continue;
                }
                for(int i=0;i<l.Count;i++)
                {
                    float weight=ParticleWeight(l.Path,l.Count,i,lod);
                    if(weight<=0f) {
                        int remaining=(l.Count-i)*(l.Trail>0f?Steps:1)*4;
                        Array.Clear(vertices,n,remaining);n+=remaining;break;
                    }
                    Particle p=new Particle(seed+(uint)i*13u,i);
                    if(fire||ice) {
                        float t=Clamp((clock-.18f*p.Phase*l.Spread)/(1f-.18f*p.Phase*l.Spread));
                        float a=Tau*p.Direction,extent=l.Radius*Root(p.Radial)*(.34f+.66f*l.Spread);
                        float growth=Fade(t*(ice?4.5f:3.5f));
                        float r=extent*(ice?1f:growth),h=l.Height*(1f-.54f*p.Radial+.28f*p.Noise);
                        float w=l.Size*(.55f+.65f*p.Bright);
                        V axis=new V(Cos(a),Sin(a),0);
                        V rise=ice?(axis*(r*.45f)+new V(0,0,h*.5f))*(growth*Fade((1f-t)*5f)):new V(0,0,0);
                        V c=axis*r+new V(0,0,l.Offset+(fire?h*(.24f*growth+t*t):0f))+rise;
                        V x=ice?Side(rise,right,up)*w:right*(w*Root(growth)*(.82f+.55f*t));
                        V y=ice?rise:up*(w*Root(growth)*(.87f+.64f*t));
                        float energy=l.Glow*(.65f+.55f*p.Bright);
                        V tint=(l.Start*(1f-t)+l.End*t)*(.78f+.22f*p.Bright);
                        if(ice&&l.Sprite==ShapeId.Shard) {
                            float scale=growth*Fade((1f-t)*5f);
                            IceCrystal(c-rise,rise,axis,w*Root(scale),p.Phase,tint,energy*scale,right,up,vertices,ref n);
                            continue;
                        }
                        float kind=(fire?10f:12f)+t*.875f;
                        vertices[n++]=new Vertex(c-x-y,-1,-1,tint,energy,kind);
                        vertices[n++]=new Vertex(c+x-y,1,-1,tint,energy,kind);
                        vertices[n++]=new Vertex(c+x+y,1,1,tint,energy,kind);
                        vertices[n++]=new Vertex(c-x+y,-1,1,tint,energy,kind);
                        if(l.Trail>0f){Array.Clear(vertices,n,(Steps-1)*4);n+=(Steps-1)*4;}
                        continue;
                    }
                    float age=infall?p.Phase+clock*(1.3f+.46f*p.Radial)+.7f*clock*clock*clock*clock:local/l.Life+p.Phase;
                    age=bolt?1f:flight?Clamp((clock-p.Phase*l.Spread*.46f)/(1f-l.Spread*.46f)):burst?Clamp(local/l.Life-.085f*p.Phase*l.Spread):age-(int)age;
                    float fade=bolt?BoltLight(clock,p.Phase):
                        Fade(age*(burst?80f:9f))*Fade((1f-age)*(infall||flight?14f:4f))*(infall?Fade(mass*3f):1f);
                    float width=(bolt?l.Size+6f:l.Size)*(.55f+.75f*p.Bright)*(.65f+.35f*fade)*(infall?Root(mass):1f);
                    float e=l.Glow*fade*(.35f+.85f*p.Bright)*weight;
                    V rgb=l.Start*(1f-age)+l.End*age;
                    float length=bolt?1f:Math.Min(age,l.Trail/l.Life),style=bolt?13f+.86f*p.Direction:4+l.Sprite;
                    bool simulated=l.Forces.Range>0f;
                    if(simulated) {
                        if(forcePoints==null) forcePoints=new V[Steps+1];
                        p.Trace(l,age,length,right,up,mass,clock,forcePoints);
                    }
                    V start=simulated?forcePoints[0]:p.At(l,age,right,up,mass,clock);
                    if(l.Trail<=0)
                    {
                        V x=right*width,y=up*width;
                        float kind=l.Sprite;
                        if(l.Sprite==ShapeId.Petal) {
                            if(!simulated) start=start+PetalSlip(age,p.Phase,p.Noise,l.Size,l.Spread);
                            x=PetalAxis(age,p.Phase,p.Noise,p.Direction,width,true);
                            y=PetalAxis(age,p.Phase,p.Noise,p.Direction,width,false);
                            kind=15f;
                        }
                        vertices[n++]=new Vertex(start-x-y,-1,-1,rgb,e,kind);
                        vertices[n++]=new Vertex(start+x-y,1,-1,rgb,e,kind);
                        vertices[n++]=new Vertex(start+x+y,1,1,rgb,e,kind);
                        vertices[n++]=new Vertex(start-x+y,-1,1,rgb,e,kind);
                        continue;
                    }
                    V ahead=simulated?forcePoints[1]:p.At(l,age-length/Steps,right,up,mass,clock);
                    V edge=Side(start-ahead,right,up)*width;
                    for(int j=0;j<Steps;j++)
                    {
                        float u=(float)j/Steps,v=(float)(j+1)/Steps;
                        V end=ahead;
                        if(j+1<Steps) ahead=simulated?forcePoints[j+2]:p.At(l,age-length*((float)(j+2)/Steps),right,up,mass,clock);
                        V next=Side(start-ahead,right,up)*(width*(1f-.68f*v));
                        vertices[n++]=new Vertex(start-edge,-1,u,rgb,e,style);
                        vertices[n++]=new Vertex(start+edge,1,u,rgb,e,style);
                        vertices[n++]=new Vertex(end+next,1,v,rgb,e,style);
                        vertices[n++]=new Vertex(end-next,-1,v,rgb,e,style);
                        start=end;edge=next;
                    }
                }
            }
            int first=0;
            for(int k=0;k<clip.Layers.Length;k++) {
                Layer layer=placement.Bind(clip.Layers[k],clip.Binding(k));
                int end=first+4*layer.QuadCount;
                if(weapon.Count>0&&layer.Path==MotionId.Blade) {first=end;continue;}
                if(layer.Route.Active&&layer.Path!=MotionId.Beam) {
                    V move=layer.Translation(time);
                    for(int i=first;i<end;i+=4)
                        if(vertices[i].Energy!=0f)
                            for(int j=i;j<i+4;j++) vertices[j].Position+=move;
                }
                if(layer.Pose.Active) {
                    for(int i=first;i<end;i+=4) {
                        if(vertices[i].Energy==0f&&vertices[i+1].Energy==0f&&vertices[i+2].Energy==0f&&vertices[i+3].Energy==0f) continue;
                        for(int j=i;j<i+4;j++) vertices[j].Position=layer.Pose.World(vertices[j].Position,layer.Offset);
                    }
                }
                first=end;
            }
        }
    }
}
