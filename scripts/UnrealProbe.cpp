// Test-only: compiled into the disposable project, never a game export.
#include "CoreMinimal.h"
#include "Containers/Ticker.h"
#include "TsubuNovaEffectActor.h"
#include "TsubuNovaCore.h"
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
void CheckFrame(UWorld* World)
{
    if (!World || !World->IsGameWorld()) return;
    APlayerCameraManager* Camera = UGameplayStatics::GetPlayerCameraManager(World, 0);
    if (!Camera) return;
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
        const int32 Index = Step / 5;
        const int32 Frame = Step++ % 5;
        const float Distance[] = { 575.f, 425.f, 495.f, 920.f };
        const float Height[] = { 120.f, 55.f, 54.f, 84.f };
        const float Time[] = { 1.4f, .41f, .85f, 1.48f };
        const bool Beam = Index == 2;
        const FVector Aim(15., 181., 108.);
        const FRotator Rot = Camera->GetCameraRotation();
        if (Frame == 0)
        {
            View->SetWorldLocationAndRotation(
                (Beam ? Aim * .5 : FVector(0.,0.,Height[Index])) - Rot.Vector() * Distance[Index], Rot);
            if (Beam) Actor->SetTargetLocation(Aim);
            else Actor->ClearTargetLocation();
            Actor->EffectIndex = Index;
            Actor->RestartEffect();
            Actor->Tick(Time[Index]);
            Actor->SetActorTickEnabled(false);
            FAssetCompilingManager::Get().FinishAllCompilation();
        }
        Actor->Tick(0.f);
        if (Frame != 4) return true;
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
        FString Path = FPaths::ProjectDir() / FString::Printf(TEXT("Clip%d.png"),Index);
        if (!FFileHelper::SaveArrayToFile(Png,*Path)) return false;
        UE_LOG(LogTemp, Display, TEXT("TSUBUNOVA_FRAME %d vertices %d lit %d cyan %d"),
            Index, Section->ProcVertexBuffer.Num(), Lit, Cyan);
        if (Index < 3) return true;
        if (!Actor->ChargeComplete() || !Actor->Hit()) return false;
        Actor->Cancel();
        Actor->Play();
        UE_LOG(LogTemp, Display, TEXT("TSUBUNOVA_FRAMES_DONE"));
        FPlatformMisc::RequestExit(false);
        return false;
    }));
}
FAutoConsoleCommandWithWorld Verify(TEXT("TsubuNova.Probe"), TEXT("Verify the disposable probe project."),
    FConsoleCommandWithWorldDelegate::CreateStatic(&CheckFrame));
}
