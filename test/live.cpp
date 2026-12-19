#include "TsubuNovaLive.h"
#include <cassert>
#include <cstdio>
#include <cmath>
#include <fstream>
#include <vector>
using namespace TsubuNova;
static void compare(const LiveFrame& live) {
    const auto& clip=Library[1];
    const View views[]={{{1,0,0},{0,0,1}},{{0,1,0},{0,0,1}},{{1,0,0},{0,1,0}}};
    const float times[]={.24f,1.125f,2.13f,2.61f,3.7f};
    int visible=0;
    for(auto camera:views) for(float t:times) for(int i=0;i<clip.LayerCount;i++) {
        auto render=[&](const Layer& layer) {
            std::vector<Vertex> out;
            Sample(layer,clip.Seed+unsigned(i)*1000003u,t,camera,[&](Vertex a,Vertex b,Vertex c,Vertex d) {
                out.insert(out.end(),{a,b,c,d});
            });
            return out;
        };
        const auto actual=render(live.Layers[i]),expected=render(clip.Layers[i]);
        assert(actual.size()==expected.size());
        for(size_t j=0;j<actual.size();j++) {
            const auto& a=actual[j];const auto& b=expected[j];
            assert(a.Position.X==b.Position.X&&a.Position.Y==b.Position.Y&&a.Position.Z==b.Position.Z);
            assert(a.U==b.U&&a.V==b.V&&a.Style==b.Style&&a.Energy==b.Energy);
            assert(a.Color.X==b.Color.X&&a.Color.Y==b.Color.Y&&a.Color.Z==b.Color.Z);
            if(a.Energy>0) visible++;
        }
    }
    assert(visible>0);
    std::printf("Native patch matches full export across %d visible vertices\n",visible);
}

int main() {
    LiveFrame live;
    unsigned char bytes[LiveFrame::Limit+1];
    auto read=[&](const char* name) {
        std::ifstream input(name,std::ios::binary);
        assert(input);
        input.read(reinterpret_cast<char*>(bytes),sizeof(bytes));
        return int(input.gcount());
    };
    int n=read("TsubuNova.tnlive");
    assert(live.Read(0,bytes,n)&&live.Active);
    assert(live.Layers[0].Glow==5.5f&&live.Layers[0].Forces.WindX==226.f);
    assert(live.Layers[0].Start.Y==0.f&&live.Layers[0].Gravity==-348.f);
    assert(std::abs(live.Layers[1].Delay-2.05f)<.00001f);
    assert(live.Time==1.125f&&Library[0].Layers[0].Forces.WindX==21.f);
    compare(live);
    assert(!live.Read(1,bytes,n)&&!live.Read(-1,bytes,n)&&!live.Read(0,nullptr,n));
    assert(!live.Read(0,bytes,n-1)&&!live.Read(0,bytes,n+1));
    const char* bad[]={"nan.bin","other.bin","tail.bin","range.bin","crc.bin","excess.bin"};
    for(const char* file:bad) assert(!live.Read(0,bytes,read(file)));
    assert(live.Active&&live.Time==1.125f&&live.Layers[0].Glow==5.5f);
    assert(live.Read(0,bytes,read("running.bin"))&&live.Active&&live.Time==-1.f);
    assert(live.Read(0,bytes,read("idle.bin"))&&!live.Active);
    unsigned char receipt[36];
    assert(read("TsubuNova.tnack")==36);
    std::memcpy(receipt,bytes,36);
    assert(!live.Acknowledge(receipt,36));
    assert(live.Read(0,bytes,read("tracked.bin"))&&live.Active&&live.Tracked);
    assert(!live.Acknowledge(receipt,35));
    receipt[6]^=1;assert(!live.Acknowledge(receipt,36));receipt[6]^=1;
    assert(live.Acknowledge(receipt,36)&&!live.Acknowledge(receipt,36));
    assert(read("ack.bin")==36&&!std::memcmp(receipt,bytes,36));
    std::puts("Native Live Link updates and bounds verified");
}
