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
#if WITH_EDITOR
#include "TsubuNovaLive.h"
#include "HAL/PlatformFileManager.h"
#include "HAL/FileManager.h"
#include "Misc/Guid.h"
#include "Serialization/Archive.h"
#include "GenericPlatform/GenericPlatformFile.h"
#include "HAL/PlatformTime.h"
#include "Misc/Paths.h"
#endif

IMPLEMENT_MODULE(FDefaultModuleImpl, TsubuNova)

// The actor owns the input in world space. Reproject the entire short
// history each frame, including samples recorded before its parent moved.
struct FTsubuNovaWeaponTrail
{
    static constexpr int32 Capacity = TsubuNova::BladeHistory;
    struct FSample { float Time; FVector Grip; FVector Tip; };
    FSample World[Capacity];
    TsubuNova::BladeMark Local[Capacity];
    int32 First = 0, Count = 0;
    FVector Grip = FVector::ZeroVector, Tip = FVector::ZeroVector;

    void Reset() { First = Count = 0; }
    TsubuNova::BladePath Sample(float Time, const FTransform& Actor, const TsubuNova::Placement& Placement)
    {
        if (Count > 0) {
            const float Gap = Time - World[(First+Count-1)%Capacity].Time;
            if (Gap < 0.f || Gap > 1.5f) Reset();
            else if (Gap == 0.f) --Count;
        }
        if (Count == Capacity) { First = (First+1)%Capacity; --Count; }
        World[(First+Count)%Capacity] = {Time, Grip, Tip};
        ++Count;
        auto Convert = [&Actor, &Placement](const FVector& Point) {
            const FVector P = Actor.InverseTransformPosition(Point);
            return Placement.Unplace({float(P.X),float(P.Y),float(P.Z)});
        };
        auto Valid = [](const TsubuNova::Vec& P) {
            return FMath::Abs(P.X)<=1.e7f && FMath::Abs(P.Y)<=1.e7f && FMath::Abs(P.Z)<=1.e7f;
        };
        for (int32 I=0; I<Count; ++I) {
            const FSample& P = World[(First+I)%Capacity];
            Local[I] = {P.Time, Convert(P.Grip), Convert(P.Tip)};
            if (!Valid(Local[I].Grip) || !Valid(Local[I].Tip)) {
                Reset();
                Local[0] = {Time, {}, {}};
                return {Local, 1};
            }
        }
        return {Local, Count};
    }
};

#if WITH_EDITOR
struct FTsubuNovaLiveState
{
    TsubuNova::LiveFrame Frame;
    int32 Index = INDEX_NONE;
    double NextPoll = 0;

    void Confirm(IPlatformFile& Files)
    {
        const FString Path = FPaths::ProjectDir() / TEXT("TsubuNova.tnack");
        uint8 Bytes[36], Original[36];
        auto ReadReceipt = [&Files, &Path](uint8* Out) {
            TUniquePtr<IFileHandle> Input(Files.OpenRead(*Path, true));
            return Input && Input->Size() == 36 && Input->Read(Out, 36);
        };
        if (!ReadReceipt(Original)) return;
        FMemory::Memcpy(Bytes, Original, sizeof(Bytes));
        if (!Frame.Acknowledge(Bytes, sizeof(Bytes))) return;
        const FString Temp = Path + TEXT(".") + FGuid::NewGuid().ToString() + TEXT(".tmp");
        IFileManager& Manager = IFileManager::Get();
        TUniquePtr<FArchive> Out(Manager.CreateFileWriter(*Temp, FILEWRITE_NoReplaceExisting));
        if (!Out) return;
        Out->Serialize(Bytes, sizeof(Bytes));
        const bool bReady = Out->Close() && !Out->IsError();
        Out.Reset();
        uint8 Check[36];
        if (bReady && ReadReceipt(Check) && !FMemory::Memcmp(Check, Original, sizeof(Check)) &&
            Manager.Move(*Path, *Temp, true, false, false, true)) return;
        Manager.Delete(*Temp);
    }

    void Poll(int32 Selected)
    {
        const double Now = FPlatformTime::Seconds();
        if (Index == Selected && Now < NextPoll) return;
        Index = Selected;
        NextPoll = Now + .125;
        Frame.Active = false;
        const FString Path = FPaths::ProjectDir() / TEXT("TsubuNova.tnlive");
        IPlatformFile& Files = FPlatformFileManager::Get().GetPlatformFile();
        if (!Files.FileExists(*Path)) return;
        TUniquePtr<IFileHandle> File(Files.OpenRead(*Path, true));
        if (!File) return;
        const int64 Size = File->Size();
        uint8 Data[TsubuNova::LiveFrame::Limit];
        if (Size >= 36 && Size <= TsubuNova::LiveFrame::Limit && File->Read(Data, Size) &&
            Frame.Read(Selected, Data, int(Size)) && Frame.Active && Frame.Tracked) Confirm(Files);
    }
};
#endif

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
    Skill = {};
    bParametersDirty = true;
    CueIndex = INDEX_NONE;
    PendingIndex = INDEX_NONE;
    Elapsed = 0.f;
    if (WeaponTrail) WeaponTrail->Reset();
    Surface->SetVisibility(true);
    SetActorTickEnabled(EffectMaterial != nullptr);
}

bool ATsubuNovaEffectActor::SelectEffect(const FString& Id)
{
    if (Id.IsEmpty() || Id.Len() > 48) return false;
    char Key[49] = {};
    for (int32 i = 0; i < Id.Len(); ++i) {
        if (!Id[i] || static_cast<uint32>(Id[i]) > 127u) return false;
        Key[i] = static_cast<char>(Id[i]);
    }
    const int32 Next = TsubuNova::FindEffectIndex(Key);
    if (Next < 0) return false;
    EffectIndex = Next;
    Play();
    return true;
}

void ATsubuNovaEffectActor::Play()
{
    RestartEffect();
}

bool ATsubuNovaEffectActor::PlayEvent(bool bHit)
{
    const int32 Selected = FMath::Clamp(EffectIndex, 0, TsubuNova::ClipCount - 1);
    if (TsubuNova::Library[Selected].EventTime(bHit) < 0.f) return false;
    RestartEffect();
    PendingIndex = Selected;
    bPendingHit = bHit;
    return true;
}

bool ATsubuNovaEffectActor::TriggerEvent(const FString& Id)
{
    if (Id.IsEmpty() || Id.Len() > 48) return false;
    char Key[49] = {};
    for (int32 I=0; I<Id.Len(); ++I) {
        if (!Id[I] || static_cast<uint32>(Id[I])>127u) return false;
        Key[I] = static_cast<char>(Id[I]);
    }
    const int32 Selected = FMath::Clamp(EffectIndex, 0, TsubuNova::ClipCount - 1);
    const TsubuNova::GameCue* Found = TsubuNova::Library[Selected].FindEvent(Key);
    if (!Found) return false;
    RestartEffect();
    CueIndex = PendingIndex = Selected;
    CueStart = Found->Start;
    CueEnd = Found->End;
    bCueLoop = Found->Loop;
    return true;
}

bool ATsubuNovaEffectActor::TriggerSkill(const FString& Signal, float HeldSeconds)
{
    if (Signal.IsEmpty() || Signal.Len()>7 || !FMath::IsFinite(HeldSeconds)) return false;
    char Key[8] = {};
    for (int32 I=0; I<Signal.Len(); ++I) {
        if (!Signal[I] || static_cast<uint32>(Signal[I])>127u) return false;
        Key[I] = static_cast<char>(Signal[I]);
    }
    const int32 Selected = FMath::Clamp(EffectIndex, 0, TsubuNova::ClipCount - 1);
    auto Next = CueIndex==Selected ? Skill : TsubuNova::SkillState{};
    const auto* Found = TsubuNova::Library[Selected].EnterSkill(Next,Key,HeldSeconds);
    if (!Found) return false;
    RestartEffect();
    Skill = Next;
    CueIndex = PendingIndex = Selected;
    CueStart = Found->Start;
    CueEnd = Found->End;
    bCueLoop = Found->Loop;
    return true;
}

bool ATsubuNovaEffectActor::UpdateSkillCharge(float HeldSeconds)
{
    const int32 Selected = FMath::Clamp(EffectIndex, 0, TsubuNova::ClipCount - 1);
    if (CueIndex!=Selected || !FMath::IsFinite(HeldSeconds) ||
        !TsubuNova::Library[Selected].Skill.Update(Skill,HeldSeconds)) return false;
    bParametersDirty = true;
    return true;
}

bool ATsubuNovaEffectActor::Hit() { return PlayEvent(true); }
bool ATsubuNovaEffectActor::ChargeComplete() { return PlayEvent(false); }

void ATsubuNovaEffectActor::Cancel()
{
    Skill = {};
    bParametersDirty = true;
    PendingIndex = INDEX_NONE;
    Surface->SetVisibility(false);
    SetActorTickEnabled(false);
}

void ATsubuNovaEffectActor::SetColor(FLinearColor Color)
{
    if(!FMath::IsFinite(Color.R)||!FMath::IsFinite(Color.G)||!FMath::IsFinite(Color.B)) return;
    RuntimeColor=FLinearColor(FMath::Clamp(Color.R,0.f,4.f),FMath::Clamp(Color.G,0.f,4.f),
                              FMath::Clamp(Color.B,0.f,4.f),1.f);
    bParametersDirty=true;
}

void ATsubuNovaEffectActor::SetIntensity(float Multiplier)
{
    if(!FMath::IsFinite(Multiplier)) return;
    RuntimeIntensity=FMath::Clamp(Multiplier,0.f,16.f);
    bParametersDirty=true;
}

void ATsubuNovaEffectActor::SetRadius(float Multiplier)
{
    if(FMath::IsFinite(Multiplier)) RadiusScale=FMath::Clamp(Multiplier,.01f,100.f);
}

void ATsubuNovaEffectActor::SetWeaponEndpoints(FVector Grip, FVector Tip)
{
    if (Grip.ContainsNaN() || Tip.ContainsNaN()) return;
    if (!WeaponTrail) WeaponTrail = MakeShared<FTsubuNovaWeaponTrail>();
    WeaponTrail->Grip = Grip;
    WeaponTrail->Tip = Tip;
}

void ATsubuNovaEffectActor::ClearWeaponEndpoints()
{
    WeaponTrail.Reset();
}

void ATsubuNovaEffectActor::SetTargetLocation(FVector Point)
{
    if(Point.ContainsNaN()) return;
    WorldTarget=Point;
    bTargeted=true;
}

void ATsubuNovaEffectActor::ClearTargetLocation()
{
    bTargeted=false;
}

void ATsubuNovaEffectActor::ResetParameters()
{
    ClearTargetLocation();
    ClearWeaponEndpoints();
    SetColor(FLinearColor::White);
    SetIntensity(1.f);
    SetRadius(1.f);
}

bool ATsubuNovaEffectActor::UpdateVolume(int32 Selected)
{
    if(!InstanceMaterial || !bUseVolumeCache || !TsubuNova::Library[Selected].Baked) return false;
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
                InstanceMaterial->SetTextureParameterValue(TEXT("TsubuNovaVolume"),VolumeAtlas);
            }
        }
        if(!VolumeAtlas) UE_LOG(LogTemp,Warning,TEXT("TsubuNova: cannot open volume cache. Using live particles."));
    }
    if(!VolumeAtlas) return false;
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
    TsubuNova::Clip Effect = TsubuNova::Library[Selected];
    bool bLinked = false;
    bool bSourceChanged = ActiveIndex != Selected;
    float Held = -1.f;
#if WITH_EDITOR
    const bool bWasLinked = LiveState && LiveState->Frame.Active;
    const unsigned Prior = bWasLinked ? LiveState->Frame.Stamp : 0;
    if (bLiveLink) {
        if (!LiveState) LiveState = MakeShared<FTsubuNovaLiveState>();
        LiveState->Poll(Selected);
        auto& Frame = LiveState->Frame;
        if (Frame.Active) {
            bLinked = true;
            Held = Frame.Time;
            Effect.Layers = Frame.Layers;
            if (Prior != Frame.Stamp) SpatialState.Reset();
        }
    } else LiveState.Reset();
    bSourceChanged = bSourceChanged || (bWasLinked != bLinked);
#endif
    if (bSourceChanged)
    {
        ActiveIndex = Selected;
        Surface->SetVisibility(true);
        SpatialState.Reset();
        VolumeAtlas=nullptr;
        InstanceMaterial=UMaterialInstanceDynamic::Create(EffectMaterial,this);
        if(InstanceMaterial) Surface->SetMaterial(0,InstanceMaterial);
        else Surface->SetMaterial(0,EffectMaterial);
        bParametersDirty=true;
        Elapsed = 0.f;
        if (WeaponTrail) WeaponTrail->Reset();
    }
    if (Selected != CueIndex || (bLinked && Skill.Stage!=0)) {
        if (Skill.Stage!=0) bParametersDirty=true;
        Skill = {};
        CueIndex = INDEX_NONE;
    }
    if(bParametersDirty && InstanceMaterial) {
        InstanceMaterial->SetVectorParameterValue(TEXT("TsubuNovaColor"),RuntimeColor);
        InstanceMaterial->SetScalarParameterValue(TEXT("TsubuNovaIntensity"),FMath::Min(16.f,RuntimeIntensity*Skill.Intensity));
        InstanceMaterial->SetScalarParameterValue(TEXT("TsubuNovaContactCm"),Effect.ContactFadeCm);
        bParametersDirty=false;
    }
    const bool bCue = CueIndex != INDEX_NONE;
    if (PendingIndex == Selected) Elapsed = bCue ? CueStart : FMath::Max(0.f, Effect.EventTime(bPendingHit));
    PendingIndex = INDEX_NONE;
    if (Held >= 0.f) Elapsed = Held;
    else if (Elapsed >= (bCue ? CueEnd : Effect.Duration))
    {
        if (bCue ? bCueLoop : (bLinked || Effect.Loop)) {
            Elapsed = bCue ? CueStart + FMath::Fmod(Elapsed-CueStart, CueEnd-CueStart)
                           : FMath::Fmod(Elapsed, Effect.Duration);
            if (WeaponTrail) WeaponTrail->Reset();
        }
        else
        {
            Surface->SetVisibility(false);
            SetActorTickEnabled(false);
            if (bDestroyWhenFinished && !Skill.Waiting()) Destroy();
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
    const bool bCached=!bLinked && UpdateVolume(Selected);
    const float Slope=TsubuNova::DiskSlope(View);
    const FVector Local=bTargeted?GetActorTransform().InverseTransformPosition(WorldTarget):FVector::ZeroVector;
    const TsubuNova::Vec Target{float(Local.X),float(Local.Y),float(Local.Z)};
    const bool bValidTarget=bTargeted&&FMath::IsFinite(Target.X)&&FMath::IsFinite(Target.Y)&&FMath::IsFinite(Target.Z);
    const TsubuNova::Placement Placement(FMath::Clamp(RadiusScale*Skill.Radius,.01f,100.f),Effect.Focus,Effect.Cast,bValidTarget,Target);
    const TsubuNova::BladePath Weapon = WeaponTrail ?
        WeaponTrail->Sample(Elapsed,GetActorTransform(),Placement) : TsubuNova::BladePath{};
    auto Append = [this,Slope,&Placement](TsubuNova::Vertex V) {
        const auto P=Placement.Point(V.Position);
        Positions.Emplace(P.X,P.Y,P.Z);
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
        const auto L=Placement.Bind(Effect.Layers[I],Effect.Binding(I));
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
        else if(bCached) TsubuNova::Sample(L,Seed,Elapsed,View,Collect,ParticleLod,Weapon);
        else {
            FlushSpatial();
            TsubuNova::Sample(L, Seed, Elapsed, View, Emit, ParticleLod, Weapon);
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
    if (Held < 0.f) Elapsed += FMath::Max(PlayRate,0.f)*DeltaSeconds;
}
