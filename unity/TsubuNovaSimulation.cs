// Managed counterpart of TsubuNovaCore.h. Positions are in cm, Z up.
// No Unity dependencies so the exported simulation can be verified standalone.
using System;

namespace TsubuNova
{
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
    internal struct Layer
    {
        public int Path, Sprite, Count;
        public V Start, End;
        public float Size, Glow, Life, Radius, Height, Turns, Spread, Trail, Gravity, Offset, Delay;
        public float Linger,Detail,Obstacle,Depth;
        public int Profile;
        public int QuadCount {
            get {
                if(Count==0) return 0;
                if((Path==16||Path==8)&&Profile!=2) return Simulation.SurfaceQuads;
                return Count*(Path==17?1536:Path==19||Trail>0?Simulation.Steps:1);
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
                if(a.Smooth!=0) f=f*f*(3.0f-2.0f*f);
                return a.Value+(point.Value-a.Value)*f;
            }
            previous=i;
        }
        return previous<0?fallback:Keys[previous].Value;
    }
    public Layer Animated(ref float time) {
        Layer l=this;
        if(KeyCount==0||time<Delay) return l;
        float t=(time-Delay)/Life;
        int path=Path;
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
        public Layer(int motion,int sprite,int count,float r,float g,float b,float r2,float g2,float b2,
            float size,float glow,float life,float radius,float height,float turns,float spread,float trail,float gravity,float offset,float delay,float linger,float detail,float obstacle,
            float depth,int profile,Key[] keys=null)
        {
            Linger=linger;Detail=detail;Obstacle=obstacle;Depth=depth;Profile=profile;
            Keys=keys;KeyCount=keys==null?0:keys.Length;Scale=Thermal=1f;
            Path=motion; Sprite=sprite; Count=count;
            Start=new V(r,g,b); End=new V(r2,g2,b2);
            Size=size; Glow=glow; Life=life; Radius=radius; Height=height;
            Turns=turns; Spread=spread; Trail=trail; Gravity=gravity; Offset=offset; Delay=delay;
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
        public readonly Spatial[] Fields;
        public Clip(uint seed,float duration,bool loop,Layer[] layers,bool baked=false,float turbulence=1f)
        {
            Baked=baked;Turbulence=turbulence;
            Seed=seed; Duration=duration; Loop=loop; Layers=layers;
            Fields=new Spatial[layers.Length];
            for(int i=0;i<layers.Length;i++) {
                var l=layers[i];
                VertexCount+=l.QuadCount*4;
            }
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
        public const int Steps=8;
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
                    case 0:
                        a=Tau*(Band+(Direction-.5f)*s+l.Turns*t)+s*.52f*Sin(11f*t+Noise*4f);
                        r*=.22f+.92f*Sin(2.3f*t)+s*.16f*Sin(14f*t+Phase*Tau);
                        z+=s*l.Height*.09f*Noise;
                        break;
                    case 1: z=Noise*l.Height+s*l.Height*Sin(a*2f);break;
                    case 2:
                        r*=1f-(1f-t)*(1f-t)*(1f-t);
                        z=l.Height*Noise*(2f*t-t*t);
                        break;
                    case 13: {
                        float branch=Clamp((t-.04f-.32f*Phase)*1.63f),j=(int)(clock*9f);
                        float fork=l.Radius*s*Noise*branch,jitter=l.Radius*t*(1.17f-t);
                        float jag=l.Radius*(.16f*s+.014f)*Sin(81f*t+Direction*17f+j*3f)*Fade(t*4f);
                        return new V(fork+jitter*(.74f*Sin(9f*t+j)+.38f*Sin(37f*t+j))+jag,
                            fork*Cos(Direction*Tau)+.29f*jitter*Cos(19f*t-j),l.Offset+l.Height*t*(1f-s*Radial*.85f)+.65f*jag);
                    }
                    case 14:return new V(l.Radius*(t-1f),l.Radius*s*Noise*.17f,l.Offset+4f*t*(1f-t)*l.Height*(1f+.26f*Noise*s));
                    case 15:
                        a=Tau*(Band+.08f*s*Noise+t*l.Turns);
                        r*=1f-.94f*t*t;
                        z=l.Height*(.072f*Sin(t*12f+Direction*2f)+t*t*t+.22f*Sin(3.14f*t)*Radial);
                        break;
                    case 9: {
                        float range=(1f-s*Radial)*(1f-(1f-t)*(1f-t)*(1f-t));
                        r=l.Radius*range*Root(1f-Noise*Noise);
                        a+=s*range*(.18f*Sin(7f*t+Tau*Phase)+.28f*t*Noise);
                        z=l.Height*range*(Noise+.085f*s*Sin(t*12f+Direction*Tau));
                        break;
                    }
                    case 3: r*=t;z*=1f+s*.6f*Noise;break;
                    case 4: r=l.Radius*Root(Radial);z=l.Height*(1f-t);break;
                    case 5:
                        r=l.Radius*(Root(Radial)+s*.14f*Sin(t*9f+Noise*4f));
                        z+=Noise*l.Height*s*.2f;
                        break;
                    case 6: {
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
                if(l.Path==9&&l.Gravity<0&&l.Offset>=0&&finalZ<0) finalZ=-finalZ*.14f*(1f-t);
                return new V(r*Cos(a),r*Sin(a),finalZ);
            }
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
                if(k<clip.Layers.Length&&(clip.Layers[k].Path==17||clip.Layers[k].Path==18||clip.Layers[k].Path==19)){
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
    internal const int SurfaceSectors = 96;
    internal const int SurfaceRings = 12;
    internal const int SurfaceQuads = 2*SurfaceSectors*SurfaceRings;

    static Vertex SurfacePoint(V center,V axisX,V axisY,V axisZ,V tint,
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
        V position=center+axisX*(r*Cos(angle))+axisY*(r*Sin(angle))+axisZ*h;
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
        return new Vertex(position,u,v,tint,energy*0.5f,style);
    }

    static void SurfaceMesh(V center,V axisX,V axisY,V axisZ,V tint,float energy,float style,
            int profile,float depth,float phase,float spin,bool shader,Vertex[] vertices,ref int n) {
        if(!shader&&style>=14.0f) {
            V originalX=axisX;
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
                    vertices[n++]=a;vertices[n++]=b;vertices[n++]=c;vertices[n++]=d;
                    a=d;b=c;
                }
            }
        }
    }
    // END GENERATED SURFACES

        public static void Sample(Clip clip,float time,V right,V up,Vertex[] vertices,Spatial[] states=null,bool baked=false)
        {
            int n=0;
            for(int k=0;k<clip.Layers.Length;k++)
            {
                Layer l=clip.Layers[k];
                uint seed=clip.Seed+(uint)k*1000003u;
                if(l.Path==17||l.Path==18||l.Path==19) {
                    if(baked&&l.Path==18&&l.Sprite!=0) {Array.Clear(vertices,n,l.Count*4);n+=l.Count*4;continue;}
                    int startGas=n;
                    var storage=states??clip.Fields;
                    if(storage[k]==null) storage[k]=new Spatial();
                    n=storage[k].Render(l,seed,time,right,up,vertices,n);
                    if(baked&&l.Path==18) for(int j=startGas;j<n;j+=4)
                        if(vertices[j].Style>=61f) Array.Clear(vertices,j,4);
                    continue;
                }
                float sampleTime=time;
                l=l.Animated(ref sampleTime);
                bool burst=l.Path==2||l.Path==9, infall=l.Path==6;
                bool ground=l.Path==11,fire=l.Path==10,ice=l.Path==12,bolt=l.Path==13,flight=l.Path==14||l.Path==15;
                float local=sampleTime-l.Delay,clock=Clamp(local/l.Life);
                float mass=Fade(clock*6f)*(1f-Fade((clock-.745f)/.255f));
                int slots=l.QuadCount*4;
                if(slots==0) continue;
                if(local<0 || (l.Path>=6 && l.Path!=9 && clock>=1)) {
                    Array.Clear(vertices,n,slots);n+=slots;continue;
                }
                if(l.Path==7||l.Path==8||ground||l.Path==16) {
                    bool custom=l.Path==16;
                    bool curved=(custom||l.Path==8)&&l.Profile!=2;
                    bool horizon=l.Path==7;
                    float d=1f-clock,r=l.Radius*(custom?1f:horizon?3.95f*mass:ground?.52f+.48f*Fade(clock*6f):1.12f*(1f-d*d*d));
                    int mount=custom?l.Sprite/32:0;
                    V hor=new V(r,0,0),ver=new V(0,0,r),c=new V(0,0,l.Offset);
                    if(ground||mount==1||(l.Path==8&&l.Sprite!=2)) ver=new V(0,r,0);
                    if(mount==3) hor=new V(0,r,0);
                    if(mount==2&&!curved) {hor=right*r;ver=up*r;}
                    if(horizon) {
                        float px=right.Dot(DiskAxis),py=up.Dot(DiskAxis);
                        if(px*px+py*py<1e-6f) {px=0;py=1;}
                        float scale=r/Root(px*px+py*py);
                        hor=(right*py-up*px)*scale;ver=(up*py+right*px)*scale;
                    }
                    float energy=l.Glow*(custom?1f:horizon?Fade(mass*8f):ground?Fade(clock*9f)*Fade(d*1.6f):Fade(clock*45f)*d*d);
                    V tint=custom?new V(.5f,0,l.Curve(2,Clamp((time-l.Delay)/l.Life),clock)):l.Start*d+l.End*clock;
                    float kind=(custom?16f+l.Sprite%32:horizon?8f:ground?11f:l.Sprite==2?14f:9f)+clock*.875f*(horizon?Clamp(l.Life*.29f):1f);
                    if(curved) {
                        V axis=mount==3?new V(r,0,0):(mount==1||(l.Path==8&&l.Sprite!=2))?new V(0,0,r):new V(0,r,0);
                        SurfaceMesh(c,hor,ver,axis,tint,energy,kind,l.Profile,l.Depth,clock*Tau,clock*Tau*l.Turns,custom,vertices,ref n);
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
                    float fade=bolt?Fade(clock*100f)*Fade((1f-clock)*2.2f)*(.27f+.73f*Random(seed+(uint)i*13u+(uint)(clock*20f))):
                        Fade(age*(burst?80f:9f))*Fade((1f-age)*(infall||flight?14f:4f))*(infall?Fade(mass*3f):1f);
                    float width=(bolt?l.Size+6f:l.Size)*(.55f+.75f*p.Bright)*(.65f+.35f*fade)*(infall?Root(mass):1f);
                    float e=l.Glow*fade*(.35f+.85f*p.Bright);
                    V rgb=l.Start*(1f-age)+l.End*age;
                    V start=p.At(l,age,right,up,mass,clock);
                    if(l.Trail<=0)
                    {
                        V x=right*width,y=up*width;
                        vertices[n++]=new Vertex(start-x-y,-1,-1,rgb,e,l.Sprite);
                        vertices[n++]=new Vertex(start+x-y,1,-1,rgb,e,l.Sprite);
                        vertices[n++]=new Vertex(start+x+y,1,1,rgb,e,l.Sprite);
                        vertices[n++]=new Vertex(start-x+y,-1,1,rgb,e,l.Sprite);
                        continue;
                    }
                    float length=bolt?1f:Math.Min(age,l.Trail/l.Life),style=bolt?13f+.86f*p.Direction:4+l.Sprite;
                    V ahead=p.At(l,age-length/Steps,right,up,mass,clock);
                    V edge=Side(start-ahead,right,up)*width;
                    for(int j=0;j<Steps;j++)
                    {
                        float u=(float)j/Steps,v=(float)(j+1)/Steps;
                        V end=ahead;
                        if(j+1<Steps) ahead=p.At(l,age-length*((float)(j+2)/Steps),right,up,mass,clock);
                        V next=Side(start-ahead,right,up)*(width*(1f-.68f*v));
                        vertices[n++]=new Vertex(start-edge,-1,u,rgb,e,style);
                        vertices[n++]=new Vertex(start+edge,1,u,rgb,e,style);
                        vertices[n++]=new Vertex(end+next,1,v,rgb,e,style);
                        vertices[n++]=new Vertex(end-next,-1,v,rgb,e,style);
                        start=end;edge=next;
                    }
                }
            }
        }
    }
}
