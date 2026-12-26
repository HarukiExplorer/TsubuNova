#pragma once

#include "CoreMinimal.h"
#include "Components/ActorComponent.h"
#include "WangaEffectComponent.generated.h"

/** One live particle, converted to Unreal units (centimetres). */
USTRUCT(BlueprintType)
struct WANGAVFX_API FWangaParticle
{
    GENERATED_BODY()

    UPROPERTY(BlueprintReadOnly, Category = "Wanga")
    FVector Position = FVector::ZeroVector;

    UPROPERTY(BlueprintReadOnly, Category = "Wanga")
    FVector Velocity = FVector::ZeroVector;

    /** Billboard diameter in cm (size curve, size_scale and emitter scale already applied). */
    UPROPERTY(BlueprintReadOnly, Category = "Wanga")
    float Size = 0.0f;

    /** HDR colour: gradient x tint x emissive x intensity, alpha in A. */
    UPROPERTY(BlueprintReadOnly, Category = "Wanga")
    FLinearColor Color = FLinearColor::White;

    UPROPERTY(BlueprintReadOnly, Category = "Wanga")
    float AgeNorm = 0.0f;

    UPROPERTY(BlueprintReadOnly, Category = "Wanga")
    float Age = 0.0f;

    UPROPERTY(BlueprintReadOnly, Category = "Wanga")
    int32 EmitterIndex = 0;

    /** Procedural sprite shape code: 0=glow 1=spark 2=star 3=shard 4=petal 5=smoke 6=ring 7=rune 8=bolt 9=orb 10=prism 11=caustic 12=contour. */
    UPROPERTY(BlueprintReadOnly, Category = "Wanga")
    int32 Sprite = 0;

    /** Per-particle random seed in [0, 1] (shape rotation and variation). */
    UPROPERTY(BlueprintReadOnly, Category = "Wanga")
    float Seed = 0.0f;
};

/** Engine-facing metadata for one enabled emitter (runtime ABI 3). */
USTRUCT(BlueprintType)
struct WANGAVFX_API FWangaEmitterInfo
{
    GENERATED_BODY()

    UPROPERTY(BlueprintReadOnly, Category = "Wanga")
    int32 Index = 0;

    /** 0 sprite, 1 ribbon, 2 beam, 3 mesh. */
    UPROPERTY(BlueprintReadOnly, Category = "Wanga")
    int32 RendererKind = 0;

    UPROPERTY(BlueprintReadOnly, Category = "Wanga")
    int32 Sprite = 0;

    /** 0 orb, 1 crystal, 2 block, 3 ring, 4 tentacle, 5 monolith, 6 torus. */
    UPROPERTY(BlueprintReadOnly, Category = "Wanga")
    int32 MeshKind = 0;

    /** 0 additive, 1 alpha. */
    UPROPERTY(BlueprintReadOnly, Category = "Wanga")
    int32 Blend = 0;

    /** 0 billboard, 1 velocity. */
    UPROPERTY(BlueprintReadOnly, Category = "Wanga")
    int32 Alignment = 0;

    UPROPERTY(BlueprintReadOnly, Category = "Wanga")
    int32 TrailSegments = 0;

    UPROPERTY(BlueprintReadOnly, Category = "Wanga")
    int32 BranchDepth = 0;

    /** Enabled-emitter index of the parent, or -1 for a root emitter. */
    UPROPERTY(BlueprintReadOnly, Category = "Wanga")
    int32 ParentIndex = -1;

    /** 0 world, 1 local. */
    UPROPERTY(BlueprintReadOnly, Category = "Wanga")
    int32 SimSpace = 0;

    /** Live capacity after scalability tier clamping. */
    UPROPERTY(BlueprintReadOnly, Category = "Wanga")
    int32 Capacity = 0;

    UPROPERTY(BlueprintReadOnly, Category = "Wanga")
    float Softness = 0.0f;

    UPROPERTY(BlueprintReadOnly, Category = "Wanga")
    float Dispersion = 0.0f;

    UPROPERTY(BlueprintReadOnly, Category = "Wanga")
    float Stretch = 0.0f;

    UPROPERTY(BlueprintReadOnly, Category = "Wanga")
    float SizeScale = 1.0f;

    UPROPERTY(BlueprintReadOnly, Category = "Wanga")
    float Emissive = 0.0f;

    UPROPERTY(BlueprintReadOnly, Category = "Wanga")
    FLinearColor Color = FLinearColor::White;

    /** Column-major 4x4: parent_world * T(origin) * R * S (metres). */
    UPROPERTY(BlueprintReadOnly, Category = "Wanga")
    TArray<float> WorldMatrix;

    /** Column-major 4x4: effect-space particle position -> world space (metres). */
    UPROPERTY(BlueprintReadOnly, Category = "Wanga")
    TArray<float> RenderMatrix;

    UPROPERTY(BlueprintReadOnly, Category = "Wanga")
    FString Id;
};

/** One ribbon/beam centerline sample, already in world space (converted to cm). */
USTRUCT(BlueprintType)
struct WANGAVFX_API FWangaTrailPoint
{
    GENERATED_BODY()

    UPROPERTY(BlueprintReadOnly, Category = "Wanga")
    FVector Position = FVector::ZeroVector;

    UPROPERTY(BlueprintReadOnly, Category = "Wanga")
    FLinearColor Color = FLinearColor::White;

    UPROPERTY(BlueprintReadOnly, Category = "Wanga")
    float Seed = 0.0f;

    UPROPERTY(BlueprintReadOnly, Category = "Wanga")
    float AgeNorm = 0.0f;

    /** 0..1 along the strand. */
    UPROPERTY(BlueprintReadOnly, Category = "Wanga")
    float S = 0.0f;

    /** Strip half-width in cm. */
    UPROPERTY(BlueprintReadOnly, Category = "Wanga")
    float Width = 0.0f;

    /** 0 ribbon, 1 beam. */
    UPROPERTY(BlueprintReadOnly, Category = "Wanga")
    int32 Mode = 0;

    UPROPERTY(BlueprintReadOnly, Category = "Wanga")
    int32 EmitterIndex = 0;

    UPROPERTY(BlueprintReadOnly, Category = "Wanga")
    int32 StrandId = 0;

    UPROPERTY(BlueprintReadOnly, Category = "Wanga")
    int32 Strand = 0;

    UPROPERTY(BlueprintReadOnly, Category = "Wanga")
    int32 BranchDepth = 0;
};

DECLARE_DYNAMIC_MULTICAST_DELEGATE_TwoParams(FWangaRuntimeEvent, FName, EventName, FString, Payload);

/**
 * Owns a Wanga effect instance (wanga-ffi C ABI revision 3). Advances it in
 * TickComponent and broadcasts runtime events ("started", "looped", "finished", "audio_cue").
 * Active parameters are `intensity` (float) and `tint` (colour) only.
 */
UCLASS(ClassGroup = (Wanga), meta = (BlueprintSpawnableComponent))
class WANGAVFX_API UWangaEffectComponent : public UActorComponent
{
    GENERATED_BODY()

public:
    UWangaEffectComponent();

    /** `.wfx.json` path, relative to the project Content directory (or absolute). */
    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Wanga")
    FString EffectJsonPath;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Wanga")
    bool bAutoPlay = true;

    /** Fixed simulation steps run at t = 0 before playback (start-warm). */
    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Wanga", meta = (ClampMin = "0"))
    int32 PrewarmSteps = 0;

    /** 1 unit of simulation time = this many seconds (slow-motion / speed-up). */
    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Wanga", meta = (ClampMin = "0.01", ClampMax = "10.0"))
    float TimeScale = 1.0f;

    /** Scalability tier: 0 ultra, 1 standard, 2 mobile, 3 fallback. Switching rebuilds the
     *  simulation at t = 0 with capacities clamped to the tier's `max_particles` budget. */
    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Wanga", meta = (ClampMin = "0", ClampMax = "3"))
    int32 ScalabilityTier = 0;

    UPROPERTY(BlueprintAssignable, Category = "Wanga")
    FWangaRuntimeEvent OnWangaEvent;

    UFUNCTION(BlueprintCallable, Category = "Wanga")
    bool LoadEffect(const FString& InJsonPath);

    UFUNCTION(BlueprintCallable, Category = "Wanga")
    void Play();

    UFUNCTION(BlueprintCallable, Category = "Wanga")
    void Pause();

    UFUNCTION(BlueprintCallable, Category = "Wanga")
    void TogglePlayback();

    UFUNCTION(BlueprintCallable, Category = "Wanga")
    void Stop();

    UFUNCTION(BlueprintCallable, Category = "Wanga")
    void Restart();

    UFUNCTION(BlueprintCallable, Category = "Wanga")
    void Seek(float TimeSeconds);

    UFUNCTION(BlueprintCallable, Category = "Wanga", meta = (ClampMin = "0"))
    void Prewarm(int32 Steps);

    UFUNCTION(BlueprintCallable, Category = "Wanga")
    void SetLooping(bool bLooping);

    UFUNCTION(BlueprintCallable, Category = "Wanga")
    bool SetFloatParameter(FName Name, float Value);

    UFUNCTION(BlueprintCallable, Category = "Wanga")
    bool SetColorParameter(FName Name, FLinearColor Value);

    UFUNCTION(BlueprintCallable, Category = "Wanga")
    bool GetFloatParameter(FName Name, float& OutValue) const;

    /** Select scalability tier 0..3 and rebuild the simulation with clamped capacities. */
    UFUNCTION(BlueprintCallable, Category = "Wanga")
    bool SetScalabilityTier(int32 Tier);

    /** Current scalability tier 0..3. */
    UFUNCTION(BlueprintPure, Category = "Wanga")
    int32 GetScalabilityTier() const;

    /** Broadcast OnWangaEvent from script (used by the MCP bridge for custom trigger_event names). */
    UFUNCTION(BlueprintCallable, Category = "Wanga")
    void BroadcastEvent(FName EventName, const FString& Payload);

    UFUNCTION(BlueprintPure, Category = "Wanga")
    float GetTime() const;

    UFUNCTION(BlueprintPure, Category = "Wanga")
    float GetDuration() const;

    /** 0 = stopped, 1 = playing, 2 = paused, 3 = finished. */
    UFUNCTION(BlueprintPure, Category = "Wanga")
    int32 GetPlaybackState() const;

    UFUNCTION(BlueprintPure, Category = "Wanga")
    int32 GetParticleCount() const;

    UFUNCTION(BlueprintPure, Category = "Wanga")
    bool IsLoaded() const { return Handle != nullptr; }

    /** Snapshot the live particles (positions in cm). Returns the number written. */
    UFUNCTION(BlueprintCallable, Category = "Wanga")
    int32 GatherParticles(TArray<FWangaParticle>& OutParticles) const;

    /** Snapshot the enabled emitters (renderer kind, mesh kind, materials, matrices). */
    UFUNCTION(BlueprintCallable, Category = "Wanga")
    int32 GatherEmitters(TArray<FWangaEmitterInfo>& OutEmitters) const;

    /** Snapshot ribbon/beam centerline samples in world space (cm), grouped by strand. */
    UFUNCTION(BlueprintCallable, Category = "Wanga")
    int32 GatherTrailPoints(TArray<FWangaTrailPoint>& OutPoints) const;

protected:
    virtual void BeginPlay() override;
    virtual void EndPlay(const EEndPlayReason::Type EndPlayReason) override;
    virtual void TickComponent(float DeltaTime, ELevelTick TickType, FActorComponentTickFunction* ThisTickFunction) override;

private:
    void DestroyRuntime();
    FString ResolvePath(const FString& InPath) const;

    /** Opaque WangaRuntime* from wanga_runtime_create. */
    void* Handle = nullptr;
};
