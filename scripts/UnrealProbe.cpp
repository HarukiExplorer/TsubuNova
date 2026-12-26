// Test-only: compiled into the disposable project, never a game export.
#include "CoreMinimal.h"
#include "Containers/Ticker.h"
#include "TsubuNovaEffectActor.h"
#include "TsubuNovaCore.h"
#include "TsubuNovaLibrary.h"
#include "TsubuNovaSkillPool.h"
#include "ProceduralMeshComponent.h"
#include "AssetCompilingManager.h"
#include "Camera/PlayerCameraManager.h"
#include "Components/SceneCaptureComponent2D.h"
#include "Engine/TextureRenderTarget2D.h"
#include "Engine/World.h"
#include "HAL/IConsoleManager.h"
#include "ImageUtils.h"
#include "Kismet/GameplayStatics.h"
#include "Misc/FileHelper.h"
#include "Misc/Paths.h"

namespace
{
struct FProbeFrame
{
    float Distance, Height, Time;
    const TCHAR* Contact;
};

const FProbeFrame Profiles[] = {
#include "ProbeViews.inl"
};
static_assert(UE_ARRAY_COUNT(Profiles) == TsubuNova::ClipCount);
const int32 ViewsPerClip = Profiles[0].Contact ? 3 : 1;

bool CheckSkillPool(UWorld* World)
{
    auto* Pool = World->SpawnActor<ATsubuNovaSkillPool>();
    if (!Pool) return false;
    const FVector Start = FVector::ZeroVector, Aim(230.f,15.f,45.f);
    Pool->Capacity = 1;
    Pool->bEnableSound = true;
    if (Pool->BeginShot(TEXT("not-a-skill"),Start,Aim)) return false;
    const int64 First = Pool->BeginShot(Profiles[0].Contact ? TEXT("arc-furnace") : TEXT("thunder-lance"),Start,Aim);
    if (!First || !Pool->HasShotAudio(First) || Pool->GetActiveShots()!=1 ||
        Pool->BeginShot(FString(),Start,Aim) || Pool->ResolveShot(First,ETsubuNovaContact::Hit,Aim))
        return false;
    if (!FMath::IsNearlyEqual(Pool->GetFlightSeconds(First),.34f)) return false;
    Pool->Tick(.7f);
    if (!Pool->AimShot(First,Aim*2.) || !Pool->ReleaseShot(First) ||
        Pool->AimShot(First,Aim) || !Pool->HasShotAudio(First)) return false;
    Pool->Tick(.5f);
    if (Pool->HasShotAudio(First) || !Pool->ResolveShot(First,ETsubuNovaContact::Guard,Aim) ||
        !Pool->HasShotAudio(First) || Pool->InterruptShot(First)) return false;
    Pool->Tick(2.f);
    if (Pool->GetActiveShots()!=0 || Pool->HasShotAudio(First)) return false;
    const int64 Second = Pool->BeginShot(FString(),Start,Aim);
    if (!Second || First==Second || Pool->StopShot(First) || !Pool->InterruptShot(Second) ||
        !Pool->StopShot(Second)) return false;
    Pool->bEnableSound = false;
    const int64 Third = Pool->PlayExample(Start,Aim,ETsubuNovaContact::Ground);
    if (!Third || Pool->HasShotAudio(Third)) return false;
    Pool->Tick(1.2f);
    Pool->Tick(.4f);
    Pool->Tick(2.f);
    if (Pool->GetActiveShots()!=0) return false;
    Pool->Destroy();
    UE_LOG(LogTemp, Display, TEXT("TSUBUNOVA_POOL_OK"));
    return true;
}

void CheckFrame(UWorld* World)
{
    if (!World || !World->IsGameWorld()) return;
    APlayerCameraManager* Camera = UGameplayStatics::GetPlayerCameraManager(World, 0);
    if (!Camera || !CheckSkillPool(World)) return;
    ATsubuNovaEffectActor* Fx = World->SpawnActor<ATsubuNovaEffectActor>();
    if (!Fx || !Fx->EffectMaterial) return;
    FAssetCompilingManager::Get().FinishAllCompilation();
    const int32 Width = 448;
    auto* Target = NewObject<UTextureRenderTarget2D>(Fx);
    Target->InitCustomFormat(Width, Width, PF_B8G8R8A8, false);
    Target->UpdateResourceImmediate(true);
    auto* View = NewObject<USceneCaptureComponent2D>(Fx);
    View->TextureTarget = Target;
    View->CaptureSource = ESceneCaptureSource::SCS_SceneColorHDR;
    View->PrimitiveRenderMode = ESceneCapturePrimitiveRenderMode::PRM_UseShowOnlyList;
    View->bCaptureEveryFrame = false;
    View->bCaptureOnMovement = false;
    View->FOVAngle = 36.f;
    View->ShowFlags.SetPostProcessing(false);
    Fx->AddInstanceComponent(View);
    View->RegisterComponent();
    View->ShowOnlyComponent(Fx->Surface);
    // Give the render thread time to build the proxy and bind transient textures.
    FTSTicker::GetCoreTicker().AddTicker(FTickerDelegate::CreateLambda(
        [Weak=TWeakObjectPtr<ATsubuNovaEffectActor>(Fx),Camera,World,Target,View,Width,Step=0](float) mutable
    {
        if (!Weak.IsValid()) return false;
        ATsubuNovaEffectActor* Actor = Weak.Get();
        const int32 Capture = Step / 9;
        const int32 Frame = Step++ % 9;
        const int32 Index = Capture / ViewsPerClip;
        const FProbeFrame& Profile = Profiles[Index];
        const bool Beam = !Profile.Contact && Index == 2;
        const FVector Aim(15., 181., 108.);
        const FRotator Rot = Camera->GetCameraRotation();
        const bool Blade = !Profile.Contact && Index == 4;
        auto Socket = [&Rot](double T, double Radius)
        {
            const double Angle = -1.65 + 3.05 * T;
            return Rot.RotateVector(FVector(32. * T, Radius * FMath::Sin(Angle), Radius * FMath::Cos(Angle) - 45.));
        };
        if (Frame == 0)
        {
            FVector Center(0., 0., Profile.Height);
            if (Profile.Contact)
            {
                // Rotate the effect to keep the capture and the player axes used
                // for camera-facing particles aligned from each direction.
                const int32 Side = Capture % ViewsPerClip;
                const FRotator Orbit(Side == 2 ? -70. : -18., Side * 115., 0.);
                Actor->SetActorRotation(Rot.Quaternion() * Orbit.Quaternion().Inverse());
                Center = Actor->GetActorQuat().RotateVector(Center);
            }
            View->SetWorldLocationAndRotation((Beam ? Aim * .5 : Center) - Rot.Vector() * Profile.Distance, Rot);
            if (Beam) Actor->SetTargetLocation(Aim);
            else Actor->ClearTargetLocation();
            Actor->EffectIndex = Index;
            Actor->RestartEffect();
            if (Profile.Contact)
            {
                if (!Actor->TriggerSkill(TEXT("charge"))) return false;
                Actor->Tick(.3f);
                if (!Actor->TriggerSkill(TEXT("release"),3.f) || !Actor->TriggerSkill(Profile.Contact)) return false;
                Actor->Tick(Profile.Time);
                UE_LOG(LogTemp, Display, TEXT("TSUBUNOVA_SKILL_OK"));
            }
            else if (Blade)
            {
                for (int32 I=0; I<=16; ++I)
                {
                    const double T = double(I) / 16.;
                    if (I == 8 && !Actor->SetActorLocation(FVector(31.,-9.,4.))) return false;
                    Actor->SetWeaponEndpoints(Socket(T,14.), Socket(T,105.));
                    Actor->Tick(I < 16 ? Profile.Time / 8.f : 0.f);
                }
            }
            else if (Index == 6)
            {
                if (Actor->TriggerSkill(TEXT("hit")) || !Actor->TriggerSkill(TEXT("charge"))) return false;
                Actor->Tick(.36f);
                if (!Actor->UpdateSkillCharge(.55f) || !FMath::IsNearlyEqual(Actor->GetSkillPower(),.5f)) return false;
                if (!Actor->TriggerSkill(TEXT("release"),.55f) || Actor->UpdateSkillCharge(.82f)) return false;
                Actor->Tick(.52f);
                Actor->Tick(0.f);
                if (!Actor->TriggerSkill(TEXT("guard")) || Actor->TriggerSkill(TEXT("hit"))) return false;
                if (!FMath::IsNearlyEqual(Actor->GetSkillVolume(),.94f*.74f)) return false;
                if (!Actor->TriggerSkill(TEXT("charge")) || !Actor->TriggerSkill(TEXT("cancel"),.34f)) return false;
                if (!Actor->TriggerSkill(TEXT("charge")) || !Actor->TriggerSkill(TEXT("release"),2.f)) return false;
                if (!Actor->TriggerSkill(TEXT("hit")) || Actor->GetSkillPower()!=1.f) return false;
                Actor->Tick(Profile.Time);
                UE_LOG(LogTemp, Display, TEXT("TSUBUNOVA_SKILL_OK"));
            }
            else Actor->Tick(Profile.Time);
            Actor->SetActorTickEnabled(false);
            FAssetCompilingManager::Get().FinishAllCompilation();
        }
        Actor->Tick(0.f);
        // The first use of a large material can still be preparing a D3D12
        // pipeline. Prime this offscreen view without advancing skill time.
        if (Frame == 4)
        {
            World->SendAllEndOfFrameUpdates();
            View->CaptureScene();
        }
        if (Frame != 8) return true;
        FProcMeshSection* Section = Actor->Surface->GetProcMeshSection(0);
        if (!Section || Section->ProcVertexBuffer.Num() < 4) return false;
        if (Beam)
        {
            const auto& Vertices = Section->ProcVertexBuffer;
            if (Vertices.Num() != 4 * TsubuNova::BeamQuads) return false;
            const int32 Last = (TsubuNova::BeamSections - 1) * (1 + TsubuNova::BeamSides) * 4;
            const FVector Start = (Vertices[0].Position + Vertices[1].Position) * .5;
            const FVector End = (Vertices[Last + 2].Position + Vertices[Last + 3].Position) * .5;
            if (!Start.IsNearlyZero(.001) || !Actor->GetActorTransform().TransformPosition(End).Equals(Aim, .001)) return false;
        }
        if (Blade)
        {
            // The already recorded end must stay in world space after the actor moves.
            const auto& Vertices = Section->ProcVertexBuffer;
            if (Vertices.Num() != 4 * TsubuNova::BladeQuads) return false;
            const FVector TipA = Socket(0.,105.);
            const FVector TipB = Socket(1.,105.);
            bool bOld = false, bNew = false;
            for (const FProcMeshVertex& V : Vertices)
            {
                const FVector P = Actor->GetActorTransform().TransformPosition(V.Position);
                bOld |= P.Equals(TipA, .001);
                bNew |= P.Equals(TipB, .001);
            }
            if (!bOld || !bNew) return false;
        }
        World->SendAllEndOfFrameUpdates();
        View->CaptureScene();
        TArray<FColor> Pixels;
        if (!Target->GameThread_GetRenderTargetResource()->ReadPixels(Pixels) || Pixels.Num() != Width*Width) return false;
        int32 Lit = 0, Cyan = 0;
        for (FColor& Color : Pixels)
        {
            Color.A = 255;
            // The warm smoke fixture must not display the cyan slice metadata.
            if (Color.B > 160 && int32(Color.B) > int32(Color.R) + 80) ++Cyan;
            if (Color.R > 32 || Color.G > 32 || Color.B > 32) ++Lit;
        }
        TArray64<uint8> Png;
        FImageUtils::PNGCompressImageArray(Width, Width, Pixels, Png);
        FString Path = FPaths::ProjectDir() / FString::Printf(TEXT("Clip%d.png"),Capture);
        if (!FFileHelper::SaveArrayToFile(Png,*Path)) return false;
        UE_LOG(LogTemp, Display, TEXT("TSUBUNOVA_FRAME %d vertices %d lit %d cyan %d"),
            Capture, Section->ProcVertexBuffer.Num(), Lit, Cyan);
        if (!Profile.Contact && Index == 3)
        {
            if (!Actor->ChargeComplete() || !Actor->Hit()) return false;
            if (Actor->TriggerEvent(TEXT("missing")) || !Actor->TriggerEvent(TEXT("charge"))) return false;
            Actor->Tick(.73f);
            Actor->Tick(0.f);
            if (!Actor->TriggerEvent(TEXT("release"))) return false;
            Actor->Tick(1.f);
            Actor->Tick(0.f);
            Actor->Cancel();
            Actor->Play();
            return true;
        }
        if (Blade)
        {
            Actor->ClearWeaponEndpoints();
            Actor->SetActorLocation(FVector::ZeroVector);
            return true;
        }
        if (Capture + 1 < ViewsPerClip * TsubuNova::ClipCount) return true;
        UE_LOG(LogTemp, Display, TEXT("TSUBUNOVA_FRAMES_DONE"));
        FPlatformMisc::RequestExit(false);
        return false;
    }));
}
FAutoConsoleCommandWithWorld Verify(TEXT("TsubuNova.Probe"), TEXT("Verify the disposable probe project."),
    FConsoleCommandWithWorldDelegate::CreateStatic(&CheckFrame));
}
