#pragma once

#include "TsubuNovaCueMap.h"
#include "TsubuNovaSkillPool.h"
#include "TsubuNovaEffectActor.h"
#include "Components/AudioComponent.h"
#include "HAL/FileManager.h"
#include "Interfaces/IPluginManager.h"
#include "Misc/Paths.h"
#include "Sound/SoundWaveProcedural.h"

namespace TsubuNovaKit
{
    inline void Silence(FTsubuNovaShot& Shot)
    {
        if (IsValid(Shot.Voice)) {
            Shot.Voice->Stop();
            Shot.Voice->SetSound(nullptr);
        }
        Shot.Stream = nullptr;
        Shot.Loop.Empty();
    }

    // Only the exporter's canonical 16-bit WAV, not a general WAV decoder.
    // Bound the read before allocating. No runtime path comes from JSON.
    inline bool ReadSlice(const FRow& Row, int32 Phase, TArray<uint8>& Data)
    {
        if (Row.Track < 0 || Channels < 1 || Channels > 2 || Row.Frames < 1 ||
            Row.Frames > 48000*30 || Phase < 0 || Phase >= 6) return false;
        const int32 Start = Row.Cues[2*Phase], End = Row.Cues[2*Phase+1];
        if (Start < 0 || Start >= End || End > Row.Frames) return false;
        const auto Plugin = IPluginManager::Get().FindPlugin(TEXT("TsubuNova"));
        if (!Plugin.IsValid()) return false;
        const FString Path = FPaths::Combine(Plugin->GetBaseDir(), TEXT("Audio"),
            FString::Printf(TEXT("Clip%d.wav"), Row.Track));
        TUniquePtr<FArchive> File(IFileManager::Get().CreateFileReader(*Path));
        const int32 Stride = 2*Channels, Bytes = Row.Frames*Stride;
        if (!File || File->TotalSize() != 44+Bytes) return false;
        uint8 Header[44] = {};
        File->Serialize(Header, 44);
        const auto U16 = [&](int I) { return int32(Header[I]) | (int32(Header[I+1]) << 8); };
        const auto U32 = [&](int I) { return uint32(U16(I)) | (uint32(U16(I+2)) << 16); };
        if (File->IsError() || FMemory::Memcmp(Header, "RIFF", 4) ||
            FMemory::Memcmp(Header+8, "WAVEfmt ", 8) || FMemory::Memcmp(Header+36, "data", 4) ||
            U32(4) != uint32(36+Bytes) || U32(16) != 16 || U16(20) != 1 || U16(22) != Channels ||
            U32(24) != 48000 || U32(28) != uint32(48000*Stride) || U16(32) != Stride ||
            U16(34) != 16 || U32(40) != uint32(Bytes)) return false;
        Data.SetNumUninitialized((End-Start)*Stride);
        File->Seek(44+Start*Stride);
        File->Serialize(Data.GetData(), Data.Num());
        return !File->IsError();
    }

    inline void Refill(FTsubuNovaShot& Shot)
    {
        if (!Shot.Stream || Shot.Loop.IsEmpty()) return;
        // Queue no more than a short cushion plus one loop. Audio commands
        // are only issued from the game thread.
        for (int I=0; I<8 && Shot.Stream->GetAvailableAudioByteCount()<19200*Channels; ++I)
            Shot.Stream->QueueAudio(Shot.Loop.GetData(), Shot.Loop.Num());
    }

    inline void PlaySlice(FTsubuNovaShot& Shot, const FRow& Row)
    {
        TArray<uint8> Data;
        if (Row.Track < 0 || !ReadSlice(Row, Shot.Phase, Data)) return;
        if (!IsValid(Shot.Voice)) {
            Shot.Voice = NewObject<UAudioComponent>(Shot.Effect);
            Shot.Voice->SetAutoActivate(false);
            Shot.Voice->bAutoDestroy = false;
            Shot.Voice->bAllowSpatialization = Channels==1;
            if (Channels==1) {
                FSoundAttenuationSettings Settings;
                Settings.bSpatialize = true;
                Settings.bAttenuate = true;
                Settings.DistanceAlgorithm = EAttenuationDistanceModel::Linear;
                Settings.AttenuationShape = EAttenuationShape::Sphere;
                Settings.AttenuationShapeExtents = FVector(NearMeters*100.f,0,0);
                Settings.FalloffDistance = (FarMeters-NearMeters)*100.f;
                Shot.Voice->AdjustAttenuation(Settings);
            }
            Shot.Voice->RegisterComponent();
        }
        Shot.Stream = NewObject<USoundWaveProcedural>(Shot.Voice);
        Shot.Stream->SetSampleRate(48000);
        Shot.Stream->NumChannels = Channels;
        Shot.Stream->SampleByteSize = 2;
        Shot.Stream->Duration = Shot.Phase==0 ? INDEFINITELY_LOOPING_DURATION : Shot.Span;
        Shot.Stream->bLooping = false;
        Shot.Stream->QueueAudio(Data.GetData(),Data.Num());
        if (Shot.Phase==0) {
            Shot.Loop = MoveTemp(Data);
            Refill(Shot);
        }
        Shot.Voice->SetWorldLocation(Shot.Phase>=2 && Shot.Phase<=4 ?
            Shot.Target : Shot.Effect->GetActorLocation());
        Shot.Voice->SetSound(Shot.Stream);
        Shot.Voice->SetVolumeMultiplier(Shot.Effect->GetSkillVolume());
        Shot.Voice->Play();
    }
}
