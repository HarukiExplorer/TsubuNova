#include "WangaEffectComponent.h"
#include "Misc/FileHelper.h"
#include "Misc/Paths.h"

extern "C"
{
#include "wanga_runtime.h"
}

// Compile-time ABI contract: these must match crates/wanga-ffi/include/wanga_runtime.h.
static_assert(WANGA_RUNTIME_ABI_VERSION == 3, "Wanga VFX plugin requires runtime ABI revision 3");
static_assert(sizeof(WangaParticle) == 64, "WangaParticle layout changed");
static_assert(sizeof(WangaEmitterInfo) == 272, "WangaEmitterInfo layout changed");
static_assert(sizeof(WangaTrailPoint) == 64, "WangaTrailPoint layout changed");

namespace
{
    constexpr float WangaMetersToUnreal = 100.0f;

    FString CopyId(const uint8 RawId[64])
    {
        char Buf[65];
        FMemory::Memcpy(Buf, RawId, 64);
        Buf[64] = 0;
        return FString(UTF8_TO_TCHAR(Buf));
    }
}

UWangaEffectComponent::UWangaEffectComponent()
{
    PrimaryComponentTick.bCanEverTick = true;
    PrimaryComponentTick.bStartWithTickEnabled = true;
}

FString UWangaEffectComponent::ResolvePath(const FString& InPath) const
{
    if (FPaths::IsRelative(InPath))
    {
        return FPaths::Combine(FPaths::ProjectContentDir(), InPath);
    }
    return InPath;
}

void UWangaEffectComponent::DestroyRuntime()
{
    if (Handle != nullptr)
    {
        wanga_runtime_destroy(static_cast<WangaRuntime*>(Handle));
        Handle = nullptr;
    }
}

bool UWangaEffectComponent::LoadEffect(const FString& InJsonPath)
{
    if (wanga_runtime_abi_version() != WANGA_RUNTIME_ABI_VERSION)
    {
        UE_LOG(LogTemp, Error, TEXT("Wanga: runtime library ABI %u does not match plugin ABI %u"),
            wanga_runtime_abi_version(), WANGA_RUNTIME_ABI_VERSION);
        return false;
    }

    TArray<uint8> Bytes;
    const FString FullPath = ResolvePath(InJsonPath);
    if (!FFileHelper::LoadFileToArray(Bytes, *FullPath) || Bytes.Num() == 0)
    {
        UE_LOG(LogTemp, Warning, TEXT("Wanga: could not read effect file '%s'"), *FullPath);
        return false;
    }

    // FFileHelper keeps the file bytes as-is; strip a UTF-8 BOM if present.
    const uint8* Data = Bytes.GetData();
    int64 Len = Bytes.Num();
    if (Len >= 3 && Data[0] == 0xEF && Data[1] == 0xBB && Data[2] == 0xBF)
    {
        Data += 3;
        Len -= 3;
    }

    // Parse and create the new runtime before replacing the live one, so a rejected reload
    // leaves the previous effect running with its previous EffectJsonPath.
    WangaRuntime* NewRuntime = wanga_runtime_create(Data, static_cast<size_t>(Len));
    if (NewRuntime == nullptr)
    {
        UE_LOG(LogTemp, Warning, TEXT("Wanga: runtime rejected '%s': %hs"), *FullPath, wanga_runtime_last_error());
        return false;
    }
    DestroyRuntime();
    Handle = NewRuntime;

    const int32 ClampedTier = FMath::Clamp(ScalabilityTier, 0, 3);
    wanga_runtime_set_tier(static_cast<WangaRuntime*>(Handle), static_cast<uint32>(ClampedTier));

    EffectJsonPath = InJsonPath;
    if (PrewarmSteps > 0)
    {
        wanga_runtime_prewarm(static_cast<WangaRuntime*>(Handle), static_cast<uint32>(PrewarmSteps));
    }
    if (bAutoPlay)
    {
        wanga_runtime_play(static_cast<WangaRuntime*>(Handle));
    }
    return true;
}

void UWangaEffectComponent::BeginPlay()
{
    Super::BeginPlay();
    if (Handle == nullptr && !EffectJsonPath.IsEmpty())
    {
        LoadEffect(EffectJsonPath);
    }
}

void UWangaEffectComponent::EndPlay(const EEndPlayReason::Type EndPlayReason)
{
    DestroyRuntime();
    Super::EndPlay(EndPlayReason);
}

void UWangaEffectComponent::TickComponent(float DeltaTime, ELevelTick TickType, FActorComponentTickFunction* ThisTickFunction)
{
    Super::TickComponent(DeltaTime, TickType, ThisTickFunction);
    if (Handle == nullptr)
    {
        return;
    }
    WangaRuntime* Rt = static_cast<WangaRuntime*>(Handle);
    wanga_runtime_advance(Rt, DeltaTime * TimeScale);

    float EventTime = 0.0f;
    uint8 NameBuf[32];
    uint8 PayloadBuf[96];
    while (wanga_runtime_pop_event(Rt, &EventTime, NameBuf, sizeof(NameBuf), PayloadBuf, sizeof(PayloadBuf)) != 0)
    {
        const FName EventName(UTF8_TO_TCHAR(reinterpret_cast<const char*>(NameBuf)));
        const FString Payload(UTF8_TO_TCHAR(reinterpret_cast<const char*>(PayloadBuf)));
        OnWangaEvent.Broadcast(EventName, Payload);
    }
}

void UWangaEffectComponent::Play()
{
    if (Handle != nullptr)
    {
        wanga_runtime_play(static_cast<WangaRuntime*>(Handle));
    }
}

void UWangaEffectComponent::Pause()
{
    if (Handle != nullptr)
    {
        wanga_runtime_pause(static_cast<WangaRuntime*>(Handle));
    }
}

void UWangaEffectComponent::TogglePlayback()
{
    if (Handle != nullptr)
    {
        wanga_runtime_toggle(static_cast<WangaRuntime*>(Handle));
    }
}

void UWangaEffectComponent::Stop()
{
    if (Handle != nullptr)
    {
        wanga_runtime_stop(static_cast<WangaRuntime*>(Handle));
    }
}

void UWangaEffectComponent::Restart()
{
    if (Handle != nullptr)
    {
        wanga_runtime_restart(static_cast<WangaRuntime*>(Handle));
    }
}

void UWangaEffectComponent::Seek(float TimeSeconds)
{
    if (Handle != nullptr)
    {
        wanga_runtime_seek(static_cast<WangaRuntime*>(Handle), TimeSeconds);
    }
}

void UWangaEffectComponent::Prewarm(int32 Steps)
{
    PrewarmSteps = FMath::Max(Steps, 0);
    if (Handle != nullptr)
    {
        wanga_runtime_prewarm(static_cast<WangaRuntime*>(Handle), static_cast<uint32>(PrewarmSteps));
    }
}

void UWangaEffectComponent::SetLooping(bool bLooping)
{
    if (Handle != nullptr)
    {
        wanga_runtime_set_loop(static_cast<WangaRuntime*>(Handle), bLooping ? 1 : 0);
    }
}

bool UWangaEffectComponent::SetFloatParameter(FName Name, float Value)
{
    if (Handle == nullptr)
    {
        return false;
    }
    const FTCHARToUTF8 Utf8(*Name.ToString());
    return wanga_runtime_set_f32(static_cast<WangaRuntime*>(Handle), Utf8.Get(), Value) != 0;
}

bool UWangaEffectComponent::SetColorParameter(FName Name, FLinearColor Value)
{
    if (Handle == nullptr)
    {
        return false;
    }
    const FTCHARToUTF8 Utf8(*Name.ToString());
    return wanga_runtime_set_color(static_cast<WangaRuntime*>(Handle), Utf8.Get(), Value.R, Value.G, Value.B, Value.A) != 0;
}

bool UWangaEffectComponent::SetScalabilityTier(int32 Tier)
{
    const int32 Clamped = FMath::Clamp(Tier, 0, 3);
    ScalabilityTier = Clamped;
    if (Handle == nullptr)
    {
        return true;
    }
    return wanga_runtime_set_tier(static_cast<WangaRuntime*>(Handle), static_cast<uint32>(Clamped)) != 0;
}

int32 UWangaEffectComponent::GetScalabilityTier() const
{
    return Handle != nullptr ? static_cast<int32>(wanga_runtime_tier(static_cast<WangaRuntime*>(Handle))) : FMath::Clamp(ScalabilityTier, 0, 3);
}

void UWangaEffectComponent::BroadcastEvent(FName EventName, const FString& Payload)
{
    OnWangaEvent.Broadcast(EventName, Payload);
}

bool UWangaEffectComponent::GetFloatParameter(FName Name, float& OutValue) const
{
    if (Handle == nullptr)
    {
        return false;
    }
    const FTCHARToUTF8 Utf8(*Name.ToString());
    return wanga_runtime_get_f32(static_cast<WangaRuntime*>(Handle), Utf8.Get(), &OutValue) != 0;
}

float UWangaEffectComponent::GetTime() const
{
    return Handle != nullptr ? wanga_runtime_time(static_cast<WangaRuntime*>(Handle)) : 0.0f;
}

float UWangaEffectComponent::GetDuration() const
{
    return Handle != nullptr ? wanga_runtime_duration(static_cast<WangaRuntime*>(Handle)) : 0.0f;
}

int32 UWangaEffectComponent::GetPlaybackState() const
{
    return Handle != nullptr ? static_cast<int32>(wanga_runtime_state(static_cast<WangaRuntime*>(Handle))) : 0;
}

int32 UWangaEffectComponent::GetParticleCount() const
{
    return Handle != nullptr ? static_cast<int32>(wanga_runtime_particle_count(static_cast<WangaRuntime*>(Handle))) : 0;
}

int32 UWangaEffectComponent::GatherParticles(TArray<FWangaParticle>& OutParticles) const
{
    OutParticles.Reset();
    if (Handle == nullptr)
    {
        return 0;
    }
    WangaRuntime* Rt = static_cast<WangaRuntime*>(Handle);
    const int32 Count = static_cast<int32>(wanga_runtime_particle_count(Rt));
    if (Count <= 0)
    {
        return 0;
    }
    TArray<WangaParticle> Raw;
    Raw.SetNumUninitialized(Count);
    const uint32 Written = wanga_runtime_copy_particles(Rt, Raw.GetData(), static_cast<uint32>(Count));
    OutParticles.Reserve(static_cast<int32>(Written));
    for (uint32 i = 0; i < Written; ++i)
    {
        const WangaParticle& P = Raw[static_cast<int32>(i)];
        FWangaParticle& Dst = OutParticles.AddDefaulted_GetRef();
        Dst.Position = FVector(P.position[0], P.position[1], P.position[2]) * WangaMetersToUnreal;
        Dst.Velocity = FVector(P.velocity[0], P.velocity[1], P.velocity[2]) * WangaMetersToUnreal;
        Dst.Size = P.size * WangaMetersToUnreal;
        Dst.Color = FLinearColor(P.color[0], P.color[1], P.color[2], P.color[3]);
        Dst.AgeNorm = P.age_norm;
        Dst.Age = P.age;
        Dst.EmitterIndex = static_cast<int32>(P.emitter_index);
        Dst.Sprite = static_cast<int32>(P.sprite);
        Dst.Seed = P.seed;
    }
    return OutParticles.Num();
}

int32 UWangaEffectComponent::GatherEmitters(TArray<FWangaEmitterInfo>& OutEmitters) const
{
    OutEmitters.Reset();
    if (Handle == nullptr)
    {
        return 0;
    }
    WangaRuntime* Rt = static_cast<WangaRuntime*>(Handle);
    const int32 Count = static_cast<int32>(wanga_runtime_emitter_count(Rt));
    if (Count <= 0)
    {
        return 0;
    }
    TArray<WangaEmitterInfo> Raw;
    Raw.SetNumUninitialized(Count);
    const uint32 Written = wanga_runtime_copy_emitters(Rt, Raw.GetData(), static_cast<uint32>(Count));
    OutEmitters.Reserve(static_cast<int32>(Written));
    for (uint32 i = 0; i < Written; ++i)
    {
        const WangaEmitterInfo& E = Raw[static_cast<int32>(i)];
        FWangaEmitterInfo& Dst = OutEmitters.AddDefaulted_GetRef();
        Dst.Index = static_cast<int32>(E.index);
        Dst.RendererKind = static_cast<int32>(E.renderer_kind);
        Dst.Sprite = static_cast<int32>(E.sprite);
        Dst.MeshKind = static_cast<int32>(E.mesh_kind);
        Dst.Blend = static_cast<int32>(E.blend);
        Dst.Alignment = static_cast<int32>(E.alignment);
        Dst.TrailSegments = static_cast<int32>(E.trail_segments);
        Dst.BranchDepth = static_cast<int32>(E.branch_depth);
        Dst.ParentIndex = static_cast<int32>(E.parent_index);
        Dst.SimSpace = static_cast<int32>(E.sim_space);
        Dst.Capacity = static_cast<int32>(E.capacity);
        Dst.Softness = E.softness;
        Dst.Dispersion = E.dispersion;
        Dst.Stretch = E.stretch;
        Dst.SizeScale = E.size_scale;
        Dst.Emissive = E.emissive;
        Dst.Color = FLinearColor(E.color[0], E.color[1], E.color[2], E.color[3]);
        Dst.WorldMatrix.SetNumUninitialized(16);
        Dst.RenderMatrix.SetNumUninitialized(16);
        for (int32 m = 0; m < 16; ++m)
        {
            Dst.WorldMatrix[m] = E.world_matrix[m];
            Dst.RenderMatrix[m] = E.render_matrix[m];
        }
        Dst.Id = CopyId(E.id);
    }
    return OutEmitters.Num();
}

int32 UWangaEffectComponent::GatherTrailPoints(TArray<FWangaTrailPoint>& OutPoints) const
{
    OutPoints.Reset();
    if (Handle == nullptr)
    {
        return 0;
    }
    WangaRuntime* Rt = static_cast<WangaRuntime*>(Handle);
    const int32 Count = static_cast<int32>(wanga_runtime_trail_point_count(Rt));
    if (Count <= 0)
    {
        return 0;
    }
    TArray<WangaTrailPoint> Raw;
    Raw.SetNumUninitialized(Count);
    const uint32 Written = wanga_runtime_copy_trail_points(Rt, Raw.GetData(), static_cast<uint32>(Count));
    OutPoints.Reserve(static_cast<int32>(Written));
    for (uint32 i = 0; i < Written; ++i)
    {
        const WangaTrailPoint& T = Raw[static_cast<int32>(i)];
        FWangaTrailPoint& Dst = OutPoints.AddDefaulted_GetRef();
        Dst.Position = FVector(T.position[0], T.position[1], T.position[2]) * WangaMetersToUnreal;
        Dst.Color = FLinearColor(T.color[0], T.color[1], T.color[2], T.color[3]);
        Dst.Seed = T.seed;
        Dst.AgeNorm = T.age_norm;
        Dst.S = T.s;
        Dst.Width = T.width * WangaMetersToUnreal;
        Dst.Mode = static_cast<int32>(T.mode);
        Dst.EmitterIndex = static_cast<int32>(T.emitter_index);
        Dst.StrandId = static_cast<int32>(T.strand_id);
        Dst.Strand = static_cast<int32>(T.strand);
        Dst.BranchDepth = static_cast<int32>(T.branch_depth);
    }
    return OutPoints.Num();
}
