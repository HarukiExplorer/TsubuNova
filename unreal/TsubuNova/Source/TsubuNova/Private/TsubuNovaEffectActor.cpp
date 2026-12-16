#include "TsubuNovaEffectActor.h"
#include "TsubuNovaLibrary.h"
#include "TsubuNovaSpatial.h"
#include "TsubuNovaBake.h"
#include "Interfaces/IPluginManager.h"
#include "Engine/Texture2D.h"
#include "Materials/MaterialInstanceDynamic.h"
#include "RHITypes.h"
#include "Misc/FileHelper.h"
#include "Camera/PlayerCameraManager.h"
#include "Kismet/GameplayStatics.h"
#include "Materials/MaterialInterface.h"
#include "Modules/ModuleManager.h"

IMPLEMENT_MODULE(FDefaultModuleImpl, TsubuNova)

struct FTsubuNovaSpatialState
{
    TMap<int32,TUniquePtr<TsubuNova::Spatial>> Layers;
    struct FQuad {TsubuNova::Vertex A,B,C,D;};
    struct FEntry {float Depth;int32 Quad;};
    TsubuNova::Bake Bake;
    TArray<uint8> Stream, Temp;
    bool bTried = false;
    TArray<FQuad> Quads;
    TArray<FEntry> Order;
};

ATsubuNovaEffectActor::ATsubuNovaEffectActor()
{
    PrimaryActorTick.bCanEverTick = true;
    PrimaryActorTick.TickGroup = TG_PostUpdateWork;
    Surface = CreateDefaultSubobject<UProceduralMeshComponent>(TEXT("TsubuNovaSurface"));
    SetRootComponent(Surface);
    Surface->SetCollisionEnabled(ECollisionEnabled::NoCollision);
    Surface->SetGenerateOverlapEvents(false);
    Surface->SetCastShadow(false);
    Surface->SetCanEverAffectNavigation(false);
}

void ATsubuNovaEffectActor::ResolveMaterial()
{
    if (!EffectMaterial)
        EffectMaterial = LoadObject<UMaterialInterface>(nullptr, TEXT("/Game/TsubuNova/M_TsubuNovaOptics.M_TsubuNovaOptics"));
    if (EffectMaterial) Surface->SetMaterial(0, EffectMaterial);
}

void ATsubuNovaEffectActor::OnConstruction(const FTransform& Transform)
{
    Super::OnConstruction(Transform);
    ResolveMaterial();
}

void ATsubuNovaEffectActor::BeginPlay()
{
    Super::BeginPlay();
    ResolveMaterial();
    if (!EffectMaterial)
    {
        UE_LOG(LogTemp, Error, TEXT("TsubuNova: run TsubuNova.InstallMaterial in the editor or assign EffectMaterial."));
        SetActorTickEnabled(false);
    }
}

void ATsubuNovaEffectActor::RestartEffect()
{
    Elapsed = 0.f;
    Surface->SetVisibility(true);
    SetActorTickEnabled(EffectMaterial != nullptr);
}

bool ATsubuNovaEffectActor::UpdateVolume(int32 Selected)
{
    if(!bUseVolumeCache || !TsubuNova::Library[Selected].Baked) return false;
    if(!SpatialState) SpatialState=MakeShared<FTsubuNovaSpatialState>();
    auto& S=*SpatialState;
    auto& B=S.Bake;
    if(!S.bTried) {
        S.bTried=true;
        const auto Plugin=IPluginManager::Get().FindPlugin(TEXT("TsubuNova"));
        if(Plugin && FFileHelper::LoadFileToArray(S.Stream,*(Plugin->GetBaseDir() /
                FString::Printf(TEXT("Bakes/Volume%d.bytes"),Selected))) && B.Open(S.Stream.GetData(),S.Stream.Num())) {
            S.Temp.SetNumUninitialized(B.Bytes);
            VolumeAtlas=UTexture2D::CreateTransient(B.N,B.N*B.N,PF_R8G8B8A8);
            if(VolumeAtlas) {
                VolumeAtlas->SRGB=false;
                VolumeAtlas->Filter=TF_Bilinear;
                VolumeAtlas->AddressX=TA_Clamp;VolumeAtlas->AddressY=TA_Clamp;
                VolumeAtlas->UpdateResource();
                VolumeMaterial=UMaterialInstanceDynamic::Create(EffectMaterial,this);
                if(VolumeMaterial) {
                    VolumeMaterial->SetTextureParameterValue(TEXT("TsubuNovaVolume"),VolumeAtlas);
                    Surface->SetMaterial(0,VolumeMaterial);
                }
            }
        }
        if(!VolumeMaterial) UE_LOG(LogTemp,Warning,TEXT("TsubuNova: cannot open volume cache. Using live particles."));
    }
    if(!VolumeMaterial || !VolumeAtlas) return false;
    uint8* Upload=static_cast<uint8*>(FMemory::Malloc(B.Bytes));
    if(!B.Sample(Elapsed,Upload,S.Temp.GetData())) {
        FMemory::Free(Upload);
        return false;
    }
    if(B.Span<=0.f) {FMemory::Free(Upload);return true;}
    // UpdateTextureRegions consumes these bytes later on the render thread.
    auto* Region=new FUpdateTextureRegion2D(0,0,0,0,B.N,B.N*B.N);
    VolumeAtlas->UpdateTextureRegions(0,1,Region,B.N*4,4,Upload,
        [](uint8* Buffer,const FUpdateTextureRegion2D* Area){FMemory::Free(Buffer);delete Area;});
    return true;
}

void ATsubuNovaEffectActor::Tick(float DeltaSeconds)
{
    Super::Tick(DeltaSeconds);
    if (!EffectMaterial) return;
    const int32 Selected = FMath::Clamp(EffectIndex, 0, TsubuNova::ClipCount - 1);
    if (ActiveIndex != Selected)
    {
        ActiveIndex = Selected;
        SpatialState.Reset();
        VolumeAtlas=nullptr;VolumeMaterial=nullptr;
        Surface->SetMaterial(0,EffectMaterial);
        Elapsed = 0.f;
    }
    const TsubuNova::Clip& Effect = TsubuNova::Library[Selected];
    if (Elapsed >= Effect.Duration)
    {
        if (Effect.Loop) Elapsed = FMath::Fmod(Elapsed, Effect.Duration);
        else
        {
            Surface->SetVisibility(false);
            SetActorTickEnabled(false);
            if (bDestroyWhenFinished) Destroy();
            return;
        }
    }

    const APlayerCameraManager* Camera = UGameplayStatics::GetPlayerCameraManager(this, 0);
    if (!Camera) return;
    const FRotationMatrix Axes(Camera->GetCameraRotation());
    auto LocalAxis = [this, &Axes](EAxis::Type Axis) -> TsubuNova::Vec {
        const FVector V = GetActorTransform().InverseTransformVectorNoScale(Axes.GetUnitAxis(Axis));
        return {float(V.X),float(V.Y),float(V.Z)};
    };
    const TsubuNova::View View{LocalAxis(EAxis::Y), LocalAxis(EAxis::Z)};
    Positions.Reset(); Colors.Reset(); UV.Reset(); Params.Reset(); PhaseUV.Reset();
    const bool bCached=UpdateVolume(Selected);
    const float Slope=TsubuNova::DiskSlope(View);
    auto Append = [this,Slope](TsubuNova::Vertex V) {
        Positions.Emplace(V.Position.X,V.Position.Y,V.Position.Z);
        UV.Emplace(V.U,V.V);
        // Keep the animated part near zero on meshes with half-precision UVs.
        const float Kind = FMath::FloorToFloat(V.Style);
        Params.Emplace(V.Energy,Kind);
        PhaseUV.Emplace(V.Style-Kind,Slope);
        Colors.Emplace(V.Color.X,V.Color.Y,V.Color.Z);
    };
    const TsubuNova::Vec Eye=TsubuNova::Spatial::Cross3(View.Up,View.Right);
    auto Collect=[this,Eye](TsubuNova::Vertex A,TsubuNova::Vertex B,TsubuNova::Vertex C,TsubuNova::Vertex D) {
        const int32 Index=SpatialState->Quads.Add(FTsubuNovaSpatialState::FQuad{A,B,C,D});
        const float Distance=(A.Position+B.Position+C.Position+D.Position).Dot(Eye);
        SpatialState->Order.Add(FTsubuNovaSpatialState::FEntry{Distance,Index});
    };
    const double CameraDistance=FVector::Dist(GetActorLocation(),Camera->GetCameraLocation());
    const float ParticleLod=bUseParticleLod?Effect.DistanceLod(float(CameraDistance*0.01)):0.f;
    if(bCached && SpatialState->Bake.Span>0.f) {
        const int Step=VolumeLodDistance>0.f&&CameraDistance>VolumeLodDistance?2:1;
        SpatialState->Bake.Slices(View,Elapsed,Effect.Turbulence,Step,Collect);
    }
    auto FlushSpatial=[this,&Append]() {
        if(!SpatialState||SpatialState->Order.IsEmpty()) return;
        SpatialState->Order.Sort([](const FTsubuNovaSpatialState::FEntry& A,const FTsubuNovaSpatialState::FEntry& B){
            return A.Depth==B.Depth?A.Quad<B.Quad:A.Depth<B.Depth;
        });
        for(const auto& Item:SpatialState->Order) {
            const auto& Q=SpatialState->Quads[Item.Quad];
            Append(Q.A);Append(Q.B);Append(Q.C);Append(Q.D);
        }
        SpatialState->Quads.Reset();
        SpatialState->Order.Reset();
    };
    for (int32 I=0; I<Effect.LayerCount; ++I)
    {
        const auto& L=Effect.Layers[I];
        const unsigned Seed=Effect.Seed+unsigned(I)*1000003u;
        auto Emit=[&Append](TsubuNova::Vertex A,TsubuNova::Vertex B,TsubuNova::Vertex C,TsubuNova::Vertex D) {
            Append(A); Append(B); Append(C); Append(D);
        };
        if(L.Path==TsubuNova::Motion::Rock || L.Path==TsubuNova::Motion::Volume || L.Path==TsubuNova::Motion::Debris)
        {
            if(!SpatialState) SpatialState=MakeShared<FTsubuNovaSpatialState>();
            if(bCached&&L.Path==TsubuNova::Motion::Volume&&L.Sprite!=TsubuNova::Shape::Spark) continue;
            auto& State=SpatialState->Layers.FindOrAdd(I);
            if(!State) State=MakeUnique<TsubuNova::Spatial>();
            State->Render(L,Seed,Elapsed,View.Right,View.Up,[&Collect,bCached](TsubuNova::Vertex A,TsubuNova::Vertex B,TsubuNova::Vertex C,TsubuNova::Vertex D){
                if(!bCached||(A.Style<61.f&&A.Energy>0.f)) Collect(A,B,C,D);
            });
        }
        else if(bCached) TsubuNova::Sample(L,Seed,Elapsed,View,Collect,ParticleLod);
        else {
            FlushSpatial();
            TsubuNova::Sample(L, Seed, Elapsed, View, Emit, ParticleLod);
        }
    }
    FlushSpatial();
    const TArray<FVector> Normals;
    const TArray<FVector2D> Empty;
    const TArray<FProcMeshTangent> Tangents;
    if (VertexCount != Positions.Num())
    {
        VertexCount = Positions.Num();
        Indices.Reset(VertexCount / 4 * 6);
        for (int32 I=0; I<VertexCount; I+=4)
            Indices.Append({I,I+1,I+2,I,I+2,I+3});
        Surface->CreateMeshSection_LinearColor(0, Positions, Indices, Normals, UV, Params, PhaseUV, Empty, Colors, Tangents, false, false);
    }
    else
        Surface->UpdateMeshSection_LinearColor(0, Positions, Normals, UV, Params, PhaseUV, Empty, Colors, Tangents, false);
    Elapsed += FMath::Max(PlayRate,0.f)*DeltaSeconds;
}
