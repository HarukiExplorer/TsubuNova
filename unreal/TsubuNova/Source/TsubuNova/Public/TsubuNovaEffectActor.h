#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "ProceduralMeshComponent.h"
#include "TsubuNovaEffectActor.generated.h"

class UMaterialInterface;
class UTexture2D;
class UMaterialInstanceDynamic;
struct FTsubuNovaSpatialState;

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

    virtual void OnConstruction(const FTransform& Transform) override;
    virtual void BeginPlay() override;
    virtual void Tick(float DeltaSeconds) override;
private:
    void ResolveMaterial();
    bool UpdateVolume(int32 Selected);
    UPROPERTY(Transient)
    TObjectPtr<UTexture2D> VolumeAtlas;
    UPROPERTY(Transient)
    TObjectPtr<UMaterialInstanceDynamic> VolumeMaterial;
    float Elapsed = 0.f;
    int32 ActiveIndex = INDEX_NONE;
    int32 VertexCount = 0;
    TSharedPtr<FTsubuNovaSpatialState> SpatialState;
    TArray<FVector> Positions;
    TArray<FLinearColor> Colors;
    TArray<FVector2D> UV, Params, PhaseUV;
    TArray<int32> Indices;
};
