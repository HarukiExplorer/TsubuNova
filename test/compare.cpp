#include "TsubuNovaLibrary.h"
#include "TsubuNovaSpatial.h"
#include <cstdio>
#include <cassert>
#include <initializer_list>

int main() {
    // The product rounds to 1 in float32. Contracting the subtraction into
    // the multiply (e.g. on Apple Silicon) would give -2^-46 instead of 0.
    volatile float A=1.f+0x1p-23f, B=1.f-0x1p-23f;
    if (A*B-1.f != 0.f) {
        std::fprintf(stderr,"Compare with -ffp-contract=off to match Wasm rounding.\n");
        return 1;
    }
    static_assert(TsubuNova::FindEffectIndex("chain_arc-01") == 1);
    static_assert(TsubuNova::FindEffectIndex("chain_arc-0") == -1);
    static_assert(TsubuNova::FindEffectIndex("chain_arc-012") == -1);
    static_assert(TsubuNova::FindEffectIndex(nullptr) == -1);
    const auto& cast=TsubuNova::Library[1];
    static_assert(TsubuNova::Library[1].FindEvent("charge")->Loop);
    static_assert(TsubuNova::Library[1].FindEvent("release")->End==1.25f);
    static_assert(!TsubuNova::Library[1].FindEvent("char"));
    static_assert(!TsubuNova::Library[1].FindEvent("charge-2"));
    static_assert(!TsubuNova::Library[0].FindEvent("charge"));
    static_assert(!TsubuNova::Library[1].FindEvent(nullptr));
    TsubuNova::SkillState Skill{}, Other{};
    assert(!TsubuNova::Library[0].EnterSkill(Skill,"charge"));
    assert(!cast.EnterSkill(Skill,"hit") && !cast.EnterSkill(Skill,nullptr));
    assert(cast.EnterSkill(Skill,"charge")->Loop);
    assert(!cast.EnterSkill(Skill,"charge") && !cast.EnterSkill(Skill,"release",-1.f));
    assert(cast.Skill.Update(Skill,1.f) && Skill.Power==.5f);
    assert(std::abs(Skill.Intensity-1.52f)<.0001f && std::abs(Skill.Radius-1.075f)<.0001f);
    assert(std::abs(Skill.Volume-.592f)<.0001f && Other.Power==0.f);
    assert(cast.EnterSkill(Skill,"release",1.f)->Start==.5f && Skill.Waiting());
    assert(!cast.Skill.Update(Skill,2.f) && !cast.EnterSkill(Skill,"Guard") && !cast.EnterSkill(Skill,"guard-extra"));
    assert(cast.EnterSkill(Skill,"guard")->Start==.5f && Skill.Power==.5f);
    assert(!cast.EnterSkill(Skill,"hit") && cast.EnterSkill(Skill,"charge"));
    assert(cast.EnterSkill(Skill,"cancel",3.f)->Start==.4f && Skill.Power==1.f);
    assert(cast.EnterSkill(Other,"charge") && cast.EnterSkill(Other,"release",.2f));
    assert(cast.EnterSkill(Other,"ground")->Start==.4f && Skill.Power==1.f);
    assert(cast.EventTime(false)==cast.Layers[2].Delay);
    assert(cast.EventTime(true)==cast.EventTime(false)+cast.Layers[2].Life);
    auto miss=cast;miss.Impact=false;
    assert(miss.EventTime(true)<0.f&&miss.EventTime(false)>0.f);
    assert(TsubuNova::Library[0].EventTime(false)<0.f);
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
    // A targeted beam joins the instance origin to its target, including
    // vertical shots. A coincident target must not generate a spurious ray.
    using namespace TsubuNova;
    bool testedBlade=false;
    for(const auto& Clip:Library) if(Clip.Layers[0].Path==Motion::Blade) {
        testedBlade=true;
        const Placement P(1.5f,Clip.Focus,false,true,Vec{0,-12,27});
        const Vec Tip{150,-23,60};
        const BladeMark Points[]={{.25f,P.Unplace(Vec{}),P.Unplace(Vec{12,0,90})},
                                  {.6f,P.Unplace(Vec{26,-16,0}),P.Unplace(Tip)}};
        auto Blade=Clip.Layers[0];
        Blade.Pose.Active=true;
        Blade.Pose.Center={200,0,0};
        Blade.Route.Active=true;
        Blade.Route.To={80,30,0};
        for(int Count:{1,2}) {
            int Q=0;
            Sample(Blade,Clip.Seed,.6f,Camera,[&](Vertex A,Vertex B,Vertex,Vertex) {
                if(Count==1) assert(A.Energy==0.f);
                else if(Q==0) {
                    const Vec Delta=P.Point(B.Position)-Tip;
                    assert(A.Energy>0.f && Delta.Dot(Delta)<.00001f);
                }
                ++Q;
            },0.f,{Points,Count});
            assert(Q==BladeQuads);
        }
    }
    assert(testedBlade);
    bool testedBeam=false;
    for(const auto& Clip:Library) if(Clip.Layers[0].Path==Motion::Beam) {
        const Travel Original=Clip.Layers[0].Route;
        testedBeam=true;
        for(Vec Target:{Vec{40,315,143},Vec{0,0,-245},Vec{}}) {
            const Placement P(1.5f,Clip.Focus,false,true,Target);
            const auto Beam=P.Bind(Clip.Layers[0],Clip.Binding(0));
            assert(Beam.Route.Active && Beam.Route.Outgoing.Dot(Beam.Route.Outgoing)==0.f);
            assert(Beam.Route.Lift==0.f && Beam.Route.Incoming.Dot(Beam.Route.Incoming)==0.f);
            int Q=0;
            Sample(Beam,Clip.Seed,.75f,Camera,[&](Vertex A,Vertex B,Vertex C,Vertex D) {
                if(Target.Dot(Target)==0.f) assert(A.Energy==0.f);
                else if(Q==0 || Q==(BeamSections-1)*(BeamSides+1)) {
                    const Vec Delta=Q==0?P.Point((A.Position+B.Position)*.5f):P.Point((C.Position+D.Position)*.5f)-Target;
                    assert(A.Energy>0.f && Delta.Dot(Delta)<.00001f);
                }
                ++Q;
            });
            assert(Q==BeamQuads && Clip.Layers[0].Route.Active==Original.Active);
            assert(Clip.Layers[0].Route.Outgoing.Y==Original.Outgoing.Y);
        }
    }
    assert(testedBeam);
    // Also stream retargeted casts after the unmodified editor frames.
    for(int projectile : {2,1}) {
        const auto& Shot=projectile==2?Library[1]:Library[sizeof(Library)/sizeof(Library[0])-1];
        assert(Shot.Cast && Shot.Projectile==projectile);
        assert(Shot.EventTime(false)==cast.EventTime(false) && Shot.EventTime(true)==cast.EventTime(true));
        auto near=[](Vec A,Vec B){return (A-B).Dot(A-B)<.00001f;};
        for(Vec Target : {Vec{40,315,143},Vec{-165,174,-75},Vec{0,0,245},Vec{}}) {
            const Placement P(1.5f,Shot.Focus,true,true,Target);
            const Vec Focus{0,0,Shot.Focus};
            const auto Bind=[&](int i){return P.Bind(Shot.Layers[i],Shot.Binding(i));};
            const auto Charge=Bind(0), Core=Bind(projectile), Tail=Bind(projectile+1);
            assert(near(P.Point(Focus+Charge.Translation(.2f)),{}));
            assert(near(P.Point(Focus+Core.Translation(Core.Delay)),{}));
            assert(near(P.Point(Focus+Core.Translation(Core.Delay+Core.Life)),Target));
            assert(near(P.Point(Particle{}.At(Tail,0,Camera,1,0)),{}));
            assert(near(P.Point(Particle{}.At(Tail,1,Camera,1,1)),Target));
            assert(!Shot.Layers[projectile+1].Route.AimedArc && Shot.Layers[projectile+1].Route.Active);
            for(float Time : {.25f,.65f,.95f,1.2f,1.5f}) {
                for(int I=0;I<Shot.LayerCount;I++) {
                    auto emit=[&](Vertex A,Vertex B,Vertex C,Vertex D) {
                        Vertex Quad[]{A,B,C,D};
                        for(auto& V:Quad) V.Position=P.Point(V.Position);
                        std::fwrite(Quad,sizeof(Quad),1,Out);
                    };
                    Sample(Bind(I),Shot.Seed+unsigned(I)*1000003u,Time,Camera,emit);
                }
            }
        }
    }
    return std::fclose(Out);
}
