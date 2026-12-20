#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "ProceduralMeshComponent.h"
#include "TsubuNovaCore.h"
#include "TsubuNovaEffectActor.generated.h"

class UMaterialInterface;
class UTexture2D;
class UMaterialInstanceDynamic;
struct FTsubuNovaSpatialState;
struct FTsubuNovaWeaponTrail;
struct FTsubuNovaLiveState;

UCLASS(Blueprintable)
class TSUBUNOVA_API ATsubuNovaEffectActor : public AActor
{
    GENERATED_BODY()
public:
    ATsubuNovaEffectActor();

    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category="TsubuNova")
    TObjectPtr<UProceduralMeshComponent> Surface;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category="TsubuNova", meta=(ClampMin="0", ExposeOnSpawn="true"))
    int32 EffectIndex = 0;

#if WITH_EDITORONLY_DATA
    /** Read TsubuNova.tnlive next to the .uproject during Play in Editor. */
    UPROPERTY(EditAnywhere, Category="TsubuNova")
    bool bLiveLink = false;
#endif

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category="TsubuNova", meta=(ClampMin="0.0"))
    float PlayRate = 1.f;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category="TsubuNova")
    bool bDestroyWhenFinished = false;

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category="TsubuNova")
    TObjectPtr<UMaterialInterface> EffectMaterial;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category="TsubuNova")
    bool bUseVolumeCache = true;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category="TsubuNova", meta=(ClampMin="0.0"))
    float VolumeLodDistance = 1800.f;

    /** Use the project's particle fade range in meters, when authored. */
    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category="TsubuNova")
    bool bUseParticleLod = true;

    UFUNCTION(BlueprintCallable, Category="TsubuNova")
    void RestartEffect();

    /** Play a stable effect ID. Unknown IDs leave the current effect untouched. */
    UFUNCTION(BlueprintCallable, Category="TsubuNova")
    bool SelectEffect(const FString& Id);

    /** Rewind using this instance's current overrides. */
    UFUNCTION(BlueprintCallable, Category="TsubuNova")
    void Play();

    /** Skip the charge and play the launch phase of a Cast. */
    UFUNCTION(BlueprintCallable, Category="TsubuNova")
    bool ChargeComplete();

    /** Play the linked impact of a Cast. Returns false on a miss. */
    UFUNCTION(BlueprintCallable, Category="TsubuNova")
    bool Hit();

    /** Hide without destroying this actor. Play can reuse it. */
    UFUNCTION(BlueprintCallable, Category="TsubuNova")
    void Cancel();

    /** Linear RGB multipliers from 0 to 4. Alpha is ignored. */
    UFUNCTION(BlueprintCallable, Category="TsubuNova")
    void SetColor(FLinearColor Color);

    UFUNCTION(BlueprintCallable, Category="TsubuNova")
    void SetIntensity(float Multiplier);

    /** Uniform scale around the focus or target. 1 keeps the authored size. */
    UFUNCTION(BlueprintCallable, Category="TsubuNova")
    void SetRadius(float Multiplier);

    /** Update both animated sockets before the effect tick, in world centimetres. */
    UFUNCTION(BlueprintCallable, Category="TsubuNova")
    void SetWeaponEndpoints(FVector Grip, FVector Tip);

    /** Play a named timeline range. Unknown IDs leave playback untouched. */
    UFUNCTION(BlueprintCallable, Category="TsubuNova")
    bool TriggerEvent(const FString& Id);

    /** Send charge, release, hit, guard, ground or cancel. The game determines contact. */
    UFUNCTION(BlueprintCallable, Category="TsubuNova")
    bool TriggerSkill(const FString& Signal, float HeldSeconds = 0.f);

    /** Set the absolute held duration while charging, without restarting the cue. */
    UFUNCTION(BlueprintCallable, Category="TsubuNova")
    bool UpdateSkillCharge(float HeldSeconds);

    UFUNCTION(BlueprintPure, Category="TsubuNova")
    float GetSkillPower() const { return Skill.Power; }

    /** Linear multiplier for the game's audio player. */
    UFUNCTION(BlueprintPure, Category="TsubuNova")
    float GetSkillVolume() const { return Skill.Volume; }

    /** Discard socket history and use the authored swing again. */
    UFUNCTION(BlueprintCallable, Category="TsubuNova")
    void ClearWeaponEndpoints();

    /** World space in cm. Casts launch from this actor. */
    UFUNCTION(BlueprintCallable, Category="TsubuNova")
    void SetTargetLocation(FVector Point);

    UFUNCTION(BlueprintCallable, Category="TsubuNova")
    void ClearTargetLocation();

    UFUNCTION(BlueprintCallable, Category="TsubuNova")
    void ResetParameters();

    virtual void OnConstruction(const FTransform& Transform) override;
    virtual void BeginPlay() override;
    virtual void Tick(float DeltaSeconds) override;
private:
    void ResolveMaterial();
    bool UpdateVolume(int32 Selected);
    UPROPERTY(Transient)
    TObjectPtr<UTexture2D> VolumeAtlas;
    UPROPERTY(Transient)
    TObjectPtr<UMaterialInstanceDynamic> InstanceMaterial;
    FLinearColor RuntimeColor = FLinearColor::White;
    float RuntimeIntensity = 1.f;
    float RadiusScale = 1.f;
    bool bTargeted = false;
    bool bParametersDirty = true;
    FVector WorldTarget = FVector::ZeroVector;
    float Elapsed = 0.f;
    int32 ActiveIndex = INDEX_NONE;
    int32 PendingIndex = INDEX_NONE;
    bool bPendingHit = false;
    TsubuNova::SkillState Skill;
    int32 CueIndex = INDEX_NONE;
    float CueStart = 0.f, CueEnd = 0.f;
    bool bCueLoop = false;
    bool PlayEvent(bool bHit);
    int32 VertexCount = 0;
    TSharedPtr<FTsubuNovaWeaponTrail> WeaponTrail;
    TSharedPtr<FTsubuNovaSpatialState> SpatialState;
#if WITH_EDITOR
    TSharedPtr<FTsubuNovaLiveState> LiveState;
#endif
    TArray<FVector> Positions;
    TArray<FLinearColor> Colors;
    TArray<FVector2D> UV, Params, PhaseUV;
    TArray<int32> Indices;
};
