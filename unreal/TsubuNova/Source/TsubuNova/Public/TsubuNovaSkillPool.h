#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "TsubuNovaSkillPool.generated.h"

class ATsubuNovaEffectActor;
class UAudioComponent;
class USoundWaveProcedural;

UENUM(BlueprintType)
enum class ETsubuNovaContact : uint8
{
    Hit, Guard, Ground
};

USTRUCT()
struct FTsubuNovaShot
{
    GENERATED_BODY()

    UPROPERTY(Transient)
    TObjectPtr<ATsubuNovaEffectActor> Effect;

    UPROPERTY(Transient)
    TObjectPtr<UAudioComponent> Voice;

    UPROPERTY(Transient)
    TObjectPtr<USoundWaveProcedural> Stream;

    int64 Ticket = 0;
    int32 Index = -1;
    int32 Phase = -1;
    float Age = 0.f;
    float Span = 0.f;
    FVector Target = FVector::ZeroVector;
    ETsubuNovaContact ExampleContact = ETsubuNovaContact::Hit;
    bool bExample = false;
    TArray<uint8> Loop;
};

// One actor for the game. Every successful shot owns a reusable effect and
// at most one sound voice. Never resolve a shot by slot number.
UCLASS(Blueprintable)
class TSUBUNOVA_API ATsubuNovaSkillPool : public AActor
{
    GENERATED_BODY()

public:
    ATsubuNovaSkillPool();

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category="TsubuNova", meta=(ClampMin="1", ClampMax="8"))
    int32 Capacity = 4;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category="TsubuNova")
    bool bEnableSound = false;

    // Empty Effect Id selects the first exported playable skill.
    // A zero return means no playable clip or no available slot.
    UFUNCTION(BlueprintCallable, Category="TsubuNova")
    int64 BeginShot(const FString& EffectId, FVector Origin, FVector Target);

    UFUNCTION(BlueprintCallable, Category="TsubuNova")
    bool AimShot(int64 Ticket, FVector Target);

    UFUNCTION(BlueprintCallable, Category="TsubuNova")
    bool ReleaseShot(int64 Ticket);

    // Send only after the game confirms contact, in world centimetres.
    UFUNCTION(BlueprintCallable, Category="TsubuNova")
    bool ResolveShot(int64 Ticket, ETsubuNovaContact Contact, FVector Point);

    UFUNCTION(BlueprintCallable, Category="TsubuNova")
    bool InterruptShot(int64 Ticket);

    UFUNCTION(BlueprintCallable, Category="TsubuNova")
    bool StopShot(int64 Ticket);

    // Simulate a full charge and a fixed target for a Blueprint demonstration.
    UFUNCTION(BlueprintCallable, Category="TsubuNova")
    int64 PlayExample(FVector Origin, FVector Target, ETsubuNovaContact Contact);

    UFUNCTION(BlueprintPure, Category="TsubuNova")
    int32 GetActiveShots() const;

    UFUNCTION(BlueprintPure, Category="TsubuNova")
    bool HasShotAudio(int64 Ticket) const;

    UFUNCTION(BlueprintPure, Category="TsubuNova")
    float GetFlightSeconds(int64 Ticket) const;

    virtual void Tick(float DeltaSeconds) override;
    virtual void EndPlay(const EEndPlayReason::Type Reason) override;

private:
    UPROPERTY(Transient)
    TArray<FTsubuNovaShot> Slots;

    int64 LastTicket = 0;
    FTsubuNovaShot* Find(int64 Ticket);
    void Retire(FTsubuNovaShot& Shot);
    bool Enter(FTsubuNovaShot& Shot, int32 Phase, FVector Point);
};
