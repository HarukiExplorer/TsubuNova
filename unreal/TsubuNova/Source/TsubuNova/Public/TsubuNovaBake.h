#pragma once
#include "TsubuNovaCore.h"
#include <cstring>

namespace TsubuNova {
// Pointer-only view of a validated FLX2 cache. Owners provide the data and
// two scratch frames. No disk or engine dependency in the decoder.
struct Bake {
    const unsigned char* Data = nullptr;
    int Length=0, N=0, Frames=0, Bytes=0;
    float Duration=0, Span=0;
    Vec Center{};
    unsigned U(int i) const {
        unsigned v;
        std::memcpy(&v,Data+i,4);
        return v;
    }
    float F(int i) const {
        float v;
        std::memcpy(&v,Data+i,4);
        return v;
    }
    bool Open(const unsigned char* data,int length) {
        if(!data||length<56||std::memcmp(data,"FLX2",4)!=0) return false;
        Data=data;Length=length;N=int(U(4));Frames=int(U(8));Duration=F(12);
        if((N!=32&&N!=64)||Frames<2||Frames>901||!(Duration>0.f&&Duration<=30.f)||length<16+20*Frames) return false;
        Bytes=N*N*N*4;
        unsigned off=16u+20u*unsigned(Frames);
        for(int i=0;i<Frames;i++) {
            int h=16+i*20;
            if(U(h)<off||U(h)>=unsigned(length)) return false;
            off=U(h)+1;
            for(int k=1;k<=4;k++) {
                float v=F(h+4*k);
                if(!(v>=-1.e7f&&v<=1.e7f)||(k==4&&v<0.f)) return false;
            }
        }
        return true;
    }
    bool Decode(int frame,unsigned char* pixels) const {
        if(frame<0||frame>=Frames||!pixels) return false;
        int start=int(U(16+frame*20));
        int end=frame==Frames-1?Length:int(U(36+frame*20));
        int offset=0;
        while(start+2<=end) {
            int code=int(Data[start])+(int(Data[start+1])<<8);start+=2;
            int n=(code&32767)*4;
            if(!n||n>Bytes-offset) return false;
            if(code&32768) {
                if(n>end-start) return false;
                std::memcpy(pixels+offset,Data+start,n);start+=n;
            } else std::memset(pixels+offset,0,n);
            offset+=n;
        }
        return offset==Bytes&&start==end;
    }
    bool Sample(float time,unsigned char* a,unsigned char* b) {
        float f=Clamp01(time/Duration)*float(Frames-1);
        int i=int(f);
        if(i>=Frames-1) i=Frames-2;
        f-=float(i);
        if(!Decode(i,a)||!Decode(i+1,b)) return false;
        int h=16+i*20;
        float s=F(h+16),t=F(h+36);
        Vec p{F(h+4),F(h+8),F(h+12)},q{F(h+24),F(h+28),F(h+32)};
        if(s==0.f){s=t;p=q;}
        if(t==0.f){t=s;q=p;}
        Span=s+(t-s)*f;Center=p+(q-p)*f+Vec{Span,Span,Span}*.5f;
        const int k=int(f*256.f+.5f);
        for(int j=0;j<Bytes;j++) a[j]=(unsigned char)((a[j]*(256-k)+b[j]*k+128)>>8);
        return true;
    }
    static float Extent(Vec a) {return std::abs(a.X)+std::abs(a.Y)+std::abs(a.Z);}
    // Back-to-front optical slabs in actor space. Interleave with actual
    // mesh faces using the same depth key as the rest of the renderer.
    template<class Sink> void Slices(View view,float time,float turbulence,int step,Sink emit) const {
        Vec u=view.Right,v=view.Up;
        Vec eye{v.Y*u.Z-v.Z*u.Y,v.Z*u.X-v.X*u.Z,v.X*u.Y-v.Y*u.X};
        const float depth=Extent(eye);
        const Vec x=u*(.5f*Extent(u)),y=v*(.5f*Extent(v));
        const int count=2*N/step;
        const Vec tint{N==32?0.f:1.f,depth*.25f*float(step),turbulence*.5f};
        auto vertex=[&](Vec q) {
            return Vertex{Center+q*Span,q.X+.5f,q.Y+.5f,tint,q.Z+.5f,62.f+.875f*Clamp01(time/30.f)};
        };
        for(int i=0;i<count;i++) {
            Vec c=eye*(depth*((float(i)+.5f)/float(count)-.5f));
            emit(vertex(c-x-y),vertex(c+x-y),vertex(c+x+y),vertex(c-x+y));
        }
    }
};
} // namespace TsubuNova
