#include "TsubuNovaSkillPool.h"
#include "TsubuNovaSkillAudio.h"
#include "Engine/World.h"

ATsubuNovaSkillPool::ATsubuNovaSkillPool()
{
    PrimaryActorTick.bCanEverTick = true;
    RootComponent = CreateDefaultSubobject<USceneComponent>(TEXT("Root"));
}

FTsubuNovaShot* ATsubuNovaSkillPool::Find(int64 Ticket)
{
    if (Ticket > 0)
        for (auto& S : Slots)
            if (S.Ticket==Ticket && IsValid(S.Effect) && S.Effect->EffectIndex==S.Index) return &S;
    return nullptr;
}

int32 ATsubuNovaSkillPool::GetActiveShots() const
{
    int32 Count = 0;
    for (const auto& S : Slots) if (S.Ticket && IsValid(S.Effect)) ++Count;
    return Count;
}

bool ATsubuNovaSkillPool::HasShotAudio(int64 Ticket) const
{
    for (const auto& S : Slots)
        if (Ticket>0 && S.Ticket==Ticket && IsValid(S.Effect) && IsValid(S.Stream)) return true;
    return false;
}

float ATsubuNovaSkillPool::GetFlightSeconds(int64 Ticket) const
{
    for (const auto& S : Slots) {
        if (Ticket<=0 || S.Ticket!=Ticket || !IsValid(S.Effect)) continue;
        const auto& Row = TsubuNovaKit::Rows[S.Index];
        return (Row.Cues[3]-Row.Cues[2])/48000.f;
    }
    return 0.f;
}

void ATsubuNovaSkillPool::Retire(FTsubuNovaShot& S)
{
    TsubuNovaKit::Silence(S);
    if (IsValid(S.Effect)) {
        S.Effect->Cancel();
        S.Effect->ResetParameters();
    }
    S.Phase = -1;
    S.Ticket = 0;
    S.bExample = false;
}

bool ATsubuNovaSkillPool::Enter(FTsubuNovaShot& S, int32 Phase, FVector Point)
{
    static const TCHAR* Names[] = { TEXT("charge"), TEXT("release"), TEXT("hit"),
        TEXT("guard"), TEXT("ground"), TEXT("cancel") };
    if (S.Index<0 || S.Index>=TsubuNovaKit::Count || S.Effect->EffectIndex!=S.Index ||
        Point.ContainsNaN() || Phase<0 || Phase>=6 ||
        !S.Effect->TriggerSkill(Names[Phase], S.Age)) return false;
    S.Target = Point;
    S.Effect->SetTargetLocation(Point);
    S.Phase = Phase;
    S.Age = 0.f;
    const auto& Row = TsubuNovaKit::Rows[S.Index];
    S.Span = (Row.Cues[2*Phase+1]-Row.Cues[2*Phase])/48000.f;
    TsubuNovaKit::Silence(S);
    if (bEnableSound) TsubuNovaKit::PlaySlice(S,Row);
    return true;
}

int64 ATsubuNovaSkillPool::BeginShot(const FString& EffectId, FVector Origin, FVector Target)
{
    using namespace TsubuNovaKit;
    const int32 Limit = FMath::Clamp(Capacity,1,8);
    if (!GetWorld() || !GetWorld()->IsGameWorld() || First<0 || Origin.ContainsNaN() ||
        Target.ContainsNaN() || LastTicket==MAX_int64 || GetActiveShots()>=Limit) return 0;
    FTsubuNovaShot* Slot = Slots.FindByPredicate([](const FTsubuNovaShot& S) {
        return S.Ticket==0 || !IsValid(S.Effect);
    });
    if (!Slot) {
        if (Slots.Num()>=Limit) return 0;
        Slot = &Slots.AddDefaulted_GetRef();
    }
    auto& S = *Slot;
    Retire(S);
    if (!IsValid(S.Effect)) {
        FActorSpawnParameters Params;
        Params.Owner = this;
        S.Effect = GetWorld()->SpawnActor<ATsubuNovaEffectActor>(Origin,FRotator::ZeroRotator,Params);
        if (!IsValid(S.Effect)) return 0;
    }
    S.Effect->SetActorLocation(Origin);
    if (!EffectId.IsEmpty()) {
        if (!S.Effect->SelectEffect(EffectId)) { Retire(S); return 0; }
    } else S.Effect->EffectIndex = First;
    S.Age = 0.f;
    S.Index = S.Effect->EffectIndex;
    if (S.Index<0 || S.Index>=TsubuNovaKit::Count || Rows[S.Index].Seconds<=0.f || !Enter(S,0,Target)) {
        Retire(S);
        return 0;
    }
    S.Ticket = ++LastTicket;
    return S.Ticket;
}

bool ATsubuNovaSkillPool::AimShot(int64 Ticket, FVector Target)
{
    auto* S = Find(Ticket);
    if (!S || S->Phase!=0 || Target.ContainsNaN()) return false;
    S->Target = Target;
    S->Effect->SetTargetLocation(Target);
    return true;
}

bool ATsubuNovaSkillPool::ReleaseShot(int64 Ticket)
{
    auto* S = Find(Ticket);
    return S && S->Phase==0 && Enter(*S,1,S->Target);
}

bool ATsubuNovaSkillPool::ResolveShot(int64 Ticket, ETsubuNovaContact Contact, FVector Point)
{
    auto* S = Find(Ticket);
    return S && S->Phase==1 && uint8(Contact)<=2 && Enter(*S,2+int32(Contact),Point);
}

bool ATsubuNovaSkillPool::InterruptShot(int64 Ticket)
{
    auto* S = Find(Ticket);
    return S && S->Phase<=1 && Enter(*S,5,S->Target);
}

bool ATsubuNovaSkillPool::StopShot(int64 Ticket)
{
    auto* S = Find(Ticket);
    if (S) Retire(*S);
    return S!=nullptr;
}

int64 ATsubuNovaSkillPool::PlayExample(FVector Origin, FVector Target, ETsubuNovaContact Contact)
{
    if (uint8(Contact)>2) return 0;
    const int64 Ticket = BeginShot(FString(),Origin,Target);
    if (auto* S = Find(Ticket)) {
        S->bExample = true;
        S->ExampleContact = Contact;
    }
    return Ticket;
}

void ATsubuNovaSkillPool::Tick(float DeltaSeconds)
{
    Super::Tick(DeltaSeconds);
    if (!FMath::IsFinite(DeltaSeconds) || DeltaSeconds<0.f) return;
    for (auto& S : Slots) {
        if (!S.Ticket) continue;
        if (!IsValid(S.Effect) || S.Effect->EffectIndex!=S.Index) { Retire(S); continue; }
        S.Age += DeltaSeconds;
        if (!bEnableSound && S.Stream) TsubuNovaKit::Silence(S);
        if (S.Phase==0) {
            S.Effect->UpdateSkillCharge(S.Age);
            if (S.Stream && IsValid(S.Voice)) {
                TsubuNovaKit::Refill(S);
                S.Voice->SetVolumeMultiplier(S.Effect->GetSkillVolume());
            }
            if (S.bExample && S.Age>=TsubuNovaKit::Rows[S.Index].Seconds) {
                if (!ReleaseShot(S.Ticket)) Retire(S);
            } else if (S.Age>=30.f) Retire(S);
        } else if (S.Age>=S.Span) {
            if (S.Phase==1 && S.bExample) {
                if (!ResolveShot(S.Ticket,S.ExampleContact,S.Target)) Retire(S);
            } else if (S.Phase==1 && S.Age<S.Span+5.f) {
                // Give late collision callbacks a short grace period, in silence.
                if (S.Stream) TsubuNovaKit::Silence(S);
            } else Retire(S);
        }
    }
}

void ATsubuNovaSkillPool::EndPlay(const EEndPlayReason::Type Reason)
{
    for (auto& S : Slots) {
        Retire(S);
        if (IsValid(S.Effect)) S.Effect->Destroy();
    }
    Slots.Empty();
    Super::EndPlay(Reason);
}
