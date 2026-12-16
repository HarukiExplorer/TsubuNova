#include "TsubuNovaLibrary.h"
#include "TsubuNovaSpatial.h"
#include <cstdio>
#include <initializer_list>

int main() {
    static_assert(sizeof(TsubuNova::Vertex) == 40);
#if defined(_MSC_VER)
    std::FILE* Out = nullptr;
    if (fopen_s(&Out, ".build/native.bin", "wb")) return 1;
#else
    std::FILE* Out = std::fopen(".build/native.bin","wb");
#endif
    if (!Out) return 1;
    const TsubuNova::View Camera{{1.f,0.f,0.f},{0.f,-.6f,.8f}};
    static TsubuNova::Spatial States[6];
    for (const auto& Clip : TsubuNova::Library) {
        for (float Time : {0.f,.125f,.47f,.75f,.93f,1.5f,2.6f,3.44f,3.82f,4.52f,5.32f}) {
            int Slot=0;
            for (int I=0; I<Clip.LayerCount; ++I) {
                const auto& L=Clip.Layers[I];
                const unsigned Seed=Clip.Seed+unsigned(I)*1000003u;
                auto emit=[Out](TsubuNova::Vertex A,TsubuNova::Vertex B,TsubuNova::Vertex C,TsubuNova::Vertex D) {
                        const TsubuNova::Vertex Quad[]{A,B,C,D};
                        std::fwrite(Quad,sizeof(Quad),1,Out);
                };
                if(L.Path==TsubuNova::Motion::Rock||L.Path==TsubuNova::Motion::Volume||L.Path==TsubuNova::Motion::Debris)
                    States[Slot++].Render(L,Seed,Time,Camera.Right,Camera.Up,emit);
                else TsubuNova::Sample(L,Seed,Time,Camera,emit,Clip.DistanceLod(Time*8.f));
            }
        }
    }
    return std::fclose(Out);
}
