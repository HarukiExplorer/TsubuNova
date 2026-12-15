using System;

namespace TsubuNova {
    // Same binary cache and trilinear atlas layout as TsubuNovaBake.h.
    internal sealed class Bake {
        byte[] data, scratch;
        public byte[] Pixels;
        public int N, Frames;
        public float Duration, Span;
        public V Center;
        int U(int i) {return BitConverter.ToInt32(data,i);}
        float F(int i) {return BitConverter.ToSingle(data,i);}
        public bool Open(byte[] bytes) {
            if(bytes==null||bytes.Length<56||!BitConverter.IsLittleEndian) return false;
            data=bytes;
            if(U(0)!=0x32584c46) return false;
            N=U(4);Frames=U(8);Duration=F(12);
            if((N!=32&&N!=64)||Frames<2||Frames>901||!(Duration>0f&&Duration<=30f)||bytes.Length<16+20*Frames) return false;
            int off=16+20*Frames;
            for(int i=0;i<Frames;i++) {
                int h=16+i*20;
                if(U(h)<off||U(h)>=bytes.Length) return false;
                off=U(h)+1;
                for(int k=1;k<=4;k++) {
                    float v=F(h+4*k);
                    if(!(v>=-1e7f&&v<=1e7f)||(k==4&&v<0f)) return false;
                }
            }
            Pixels=new byte[N*N*N*4];scratch=new byte[Pixels.Length];
            return true;
        }
        public bool Decode(int frame,byte[] pixels) {
            if(frame<0||frame>=Frames||pixels==null||pixels.Length!=Pixels.Length) return false;
            int pos=U(16+frame*20),end=frame==Frames-1?data.Length:U(36+frame*20),offset=0;
            while(pos+2<=end) {
                int code=data[pos]+(data[pos+1]<<8);pos+=2;
                int n=(code&32767)*4;
                if(n==0||n>pixels.Length-offset) return false;
                if((code&32768)!=0) {
                    if(n>end-pos) return false;
                    Buffer.BlockCopy(data,pos,pixels,offset,n);pos+=n;
                } else Array.Clear(pixels,offset,n);
                offset+=n;
            }
            return offset==pixels.Length&&pos==end;
        }
        public bool Sample(float time) {
            float f=Math.Max(0f,Math.Min(1f,time/Duration))*(Frames-1);
            int i=Math.Min(Frames-2,(int)f);f-=i;
            if(!Decode(i,Pixels)||!Decode(i+1,scratch)) return false;
            int h=16+i*20;
            float s=F(h+16),t=F(h+36);
            V p=new V(F(h+4),F(h+8),F(h+12)),q=new V(F(h+24),F(h+28),F(h+32));
            if(s==0f){s=t;p=q;}
            if(t==0f){t=s;q=p;}
            Span=s+(t-s)*f;Center=p+(q-p)*f+new V(Span,Span,Span)*.5f;
            int k=(int)(f*256f+.5f);
            for(int j=0;j<Pixels.Length;j++) Pixels[j]=(byte)((Pixels[j]*(256-k)+scratch[j]*k+128)>>8);
            return true;
        }
        static float Extent(V a) {return Math.Abs(a.X)+Math.Abs(a.Y)+Math.Abs(a.Z);}
        Vertex Corner(V q,V tint,float style) {
            return new Vertex(Center+q*Span,q.X+.5f,q.Y+.5f,tint,q.Z+.5f,style);
        }
        public void Slices(V u,V v,float time,float turbulence,int step,Vertex[] vertices,int offset) {
            V eye=new V(v.Y*u.Z-v.Z*u.Y,v.Z*u.X-v.X*u.Z,v.X*u.Y-v.Y*u.X);
            float depth=Extent(eye),style=62f+.875f*Math.Max(0f,Math.Min(1f,time/30f));
            V x=u*(.5f*Extent(u)),y=v*(.5f*Extent(v));
            int count=2*N/step;
            V tint=new V(N==32?0f:1f,depth*.25f*step,turbulence*.5f);
            for(int i=0;i<count;i++) {
                V c=eye*(depth*((i+.5f)/count-.5f));
                vertices[offset++]=Corner(c-x-y,tint,style);
                vertices[offset++]=Corner(c+x-y,tint,style);
                vertices[offset++]=Corner(c+x+y,tint,style);
                vertices[offset++]=Corner(c-x+y,tint,style);
            }
            if(step>1) Array.Clear(vertices,offset,(N*2-count)*4);
        }
    }
}
