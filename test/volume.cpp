#include "TsubuNovaBake.h"
#include <vector>
#include <fstream>
#include <iostream>
#include <cassert>
int main(int argc,char** argv) {
    assert(argc==2);
    std::ifstream file(argv[1],std::ios::binary);
    std::vector<unsigned char> raw(std::istreambuf_iterator<char>(file),{});
    TsubuNova::Bake b;
    assert(!b.Open(raw.data(),5));
    assert(b.Open(raw.data(),int(raw.size())));
    std::vector<unsigned char> a(b.Bytes),c(b.Bytes);
    for(float t:{0.f,.4f,1.78f,2.74f,3.24f,4.1f,6.8f}) {
        assert(b.Sample(t,a.data(),c.data()));
        unsigned h=0;
        for(auto k:a) h=h*16777619u+k;
        int count=0;
        b.Slices({{1,0,0},{0,-.6f,.8f}},t,1.f,1,[&](auto v,auto,auto,auto){
            assert(v.Style>=62.f&&std::isfinite(v.Position.X));count++;
        });
        assert(count==2*b.N);
        std::cout<<h<<" "<<int(b.Span*100+.5f)<<" "<<int(b.Center.Z*100+.5f)<<" "<<count<<"\n";
    }
    raw[16]=255;raw[17]=255;raw[18]=255;raw[19]=255;
    assert(!b.Open(raw.data(),int(raw.size())));
}
