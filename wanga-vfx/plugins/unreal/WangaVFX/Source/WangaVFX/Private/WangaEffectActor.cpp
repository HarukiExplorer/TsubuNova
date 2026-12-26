#include "WangaEffectActor.h"
#include "WangaEffectComponent.h"
#include "ProceduralMeshComponent.h"
#include "Camera/PlayerCameraManager.h"
#include "Kismet/GameplayStatics.h"

namespace
{
    constexpr float WangaMetersToUnreal = 100.0f;

    struct FSectionGeom
    {
        TArray<FVector> Verts;
        TArray<int32> Tris;
        TArray<FVector> Normals;
        TArray<FVector2D> UV0;
        TArray<FVector2D> UV1;
        TArray<FVector2D> UV2;
        TArray<FVector2D> UV3;
        TArray<FLinearColor> Colors;
        TArray<FProcMeshTangent> Tangents;

        bool IsEmpty() const { return Verts.Num() == 0 || Tris.Num() == 0; }

        void AddVert(const FVector& P, const FVector& N, const FVector2D& InUV0, const FVector2D& InUV1,
            const FVector2D& InUV2, const FVector2D& InUV3, const FLinearColor& C, const FVector& TanX)
        {
            Verts.Add(P);
            Normals.Add(N);
            UV0.Add(InUV0);
            UV1.Add(InUV1);
            UV2.Add(InUV2);
            UV3.Add(InUV3);
            Colors.Add(C);
            Tangents.Add(FProcMeshTangent(TanX, false));
        }

        void AddTri(int32 A, int32 B, int32 C)
        {
            Tris.Add(A);
            Tris.Add(B);
            Tris.Add(C);
        }
    };

    struct FUnitMesh
    {
        TArray<FVector> Verts;
        TArray<int32> Tris;
        TArray<FVector> Normals;
        TArray<FVector2D> UVs;
    };

    void AddFlatTri(FUnitMesh& M, const FVector& A, const FVector& B, const FVector& C, const FVector2D& UA,
        const FVector2D& UB, const FVector2D& UC)
    {
        const FVector N = FVector::CrossProduct(B - A, C - A).GetSafeNormal();
        const int32 Base = M.Verts.Num();
        M.Verts.Add(A);
        M.Verts.Add(B);
        M.Verts.Add(C);
        M.Normals.Add(N);
        M.Normals.Add(N);
        M.Normals.Add(N);
        M.UVs.Add(UA);
        M.UVs.Add(UB);
        M.UVs.Add(UC);
        M.Tris.Add(Base);
        M.Tris.Add(Base + 1);
        M.Tris.Add(Base + 2);
    }

    void AddFlatQuad(FUnitMesh& M, const FVector& A, const FVector& B, const FVector& C, const FVector& D)
    {
        const FVector N = FVector::CrossProduct(B - A, C - A).GetSafeNormal();
        const int32 Base = M.Verts.Num();
        M.Verts.Add(A);
        M.Verts.Add(B);
        M.Verts.Add(C);
        M.Verts.Add(D);
        for (int32 i = 0; i < 4; ++i)
        {
            M.Normals.Add(N);
        }
        M.UVs.Add(FVector2D(0.0, 0.0));
        M.UVs.Add(FVector2D(1.0, 0.0));
        M.UVs.Add(FVector2D(1.0, 1.0));
        M.UVs.Add(FVector2D(0.0, 1.0));
        M.Tris.Add(Base);
        M.Tris.Add(Base + 1);
        M.Tris.Add(Base + 2);
        M.Tris.Add(Base);
        M.Tris.Add(Base + 2);
        M.Tris.Add(Base + 3);
    }

    void AddBox(FUnitMesh& M, const FVector& H)
    {
        // +X / -X
        AddFlatQuad(M, FVector(H.X, -H.Y, -H.Z), FVector(H.X, H.Y, -H.Z), FVector(H.X, H.Y, H.Z), FVector(H.X, -H.Y, H.Z));
        AddFlatQuad(M, FVector(-H.X, H.Y, -H.Z), FVector(-H.X, -H.Y, -H.Z), FVector(-H.X, -H.Y, H.Z), FVector(-H.X, H.Y, H.Z));
        // +Y / -Y
        AddFlatQuad(M, FVector(H.X, H.Y, -H.Z), FVector(-H.X, H.Y, -H.Z), FVector(-H.X, H.Y, H.Z), FVector(H.X, H.Y, H.Z));
        AddFlatQuad(M, FVector(-H.X, -H.Y, -H.Z), FVector(H.X, -H.Y, -H.Z), FVector(H.X, -H.Y, H.Z), FVector(-H.X, -H.Y, H.Z));
        // +Z / -Z
        AddFlatQuad(M, FVector(-H.X, -H.Y, H.Z), FVector(H.X, -H.Y, H.Z), FVector(H.X, H.Y, H.Z), FVector(-H.X, H.Y, H.Z));
        AddFlatQuad(M, FVector(H.X, -H.Y, -H.Z), FVector(-H.X, -H.Y, -H.Z), FVector(-H.X, H.Y, -H.Z), FVector(H.X, H.Y, -H.Z));
    }

    FUnitMesh BuildOrb()
    {
        FUnitMesh M;
        const int32 Lat = 12;
        const int32 Lon = 18;
        const float R = 0.5f;
        for (int32 La = 0; La <= Lat; ++La)
        {
            const float Theta = PI * static_cast<float>(La) / static_cast<float>(Lat);
            const float SinT = FMath::Sin(Theta);
            const float CosT = FMath::Cos(Theta);
            for (int32 Lo = 0; Lo <= Lon; ++Lo)
            {
                const float Phi = 2.0f * PI * static_cast<float>(Lo) / static_cast<float>(Lon);
                const FVector Dir(SinT * FMath::Cos(Phi), CosT, SinT * FMath::Sin(Phi));
                M.Verts.Add(Dir * R);
                M.Normals.Add(Dir);
                M.UVs.Add(FVector2D(static_cast<float>(Lo) / Lon, static_cast<float>(La) / Lat));
            }
        }
        for (int32 La = 0; La < Lat; ++La)
        {
            for (int32 Lo = 0; Lo < Lon; ++Lo)
            {
                const int32 I0 = La * (Lon + 1) + Lo;
                const int32 I1 = I0 + 1;
                const int32 I2 = I0 + Lon + 1;
                const int32 I3 = I2 + 1;
                M.Tris.Add(I0);
                M.Tris.Add(I2);
                M.Tris.Add(I1);
                M.Tris.Add(I1);
                M.Tris.Add(I2);
                M.Tris.Add(I3);
            }
        }
        return M;
    }

    FUnitMesh BuildCrystal()
    {
        FUnitMesh M;
        const int32 Sides = 6;
        const float R = 0.32f;
        const FVector Top(0.0, 0.70, 0.0);
        const FVector Bottom(0.0, -0.62, 0.0);
        TArray<FVector> Ring;
        for (int32 i = 0; i < Sides; ++i)
        {
            const float A = 2.0f * PI * static_cast<float>(i) / static_cast<float>(Sides);
            Ring.Add(FVector(R * FMath::Cos(A), 0.0, R * FMath::Sin(A)));
        }
        for (int32 i = 0; i < Sides; ++i)
        {
            const FVector& A = Ring[i];
            const FVector& B = Ring[(i + 1) % Sides];
            AddFlatTri(M, Top, A, B, FVector2D(0.5, 1.0), FVector2D(0.0, 0.45), FVector2D(1.0, 0.45));
            AddFlatTri(M, Bottom, B, A, FVector2D(0.5, 0.0), FVector2D(1.0, 0.55), FVector2D(0.0, 0.55));
        }
        return M;
    }

    FUnitMesh BuildTorus(float MajorR, float MinorR, int32 Lon, int32 Lat, bool bKnot)
    {
        FUnitMesh M;
        const int32 Segs = Lon;
        const int32 Ring = Lat;
        for (int32 i = 0; i <= Segs; ++i)
        {
            const float U = 2.0f * PI * static_cast<float>(i) / static_cast<float>(Segs);
            FVector Center;
            FVector Tangent;
            if (bKnot)
            {
                const float Eps = 0.001f;
                auto Curve = [MajorR, MinorR](float T) -> FVector
                {
                    const float Cu = 0.30f + 0.12f * FMath::Cos(3.0f * T);
                    const float Scale = MajorR / 0.42f;
                    return FVector(Cu * FMath::Cos(2.0f * T), 0.12f * FMath::Sin(3.0f * T), Cu * FMath::Sin(2.0f * T)) * Scale;
                };
                Center = Curve(U);
                Tangent = (Curve(U + Eps) - Curve(U - Eps)).GetSafeNormal();
            }
            else
            {
                Center = FVector(MajorR * FMath::Cos(U), 0.0, MajorR * FMath::Sin(U));
                Tangent = FVector(-FMath::Sin(U), 0.0, FMath::Cos(U));
            }
            FVector N = FVector::CrossProduct(Tangent, FVector::UpVector).GetSafeNormal();
            if (N.IsNearlyZero())
            {
                N = FVector(1.0, 0.0, 0.0);
            }
            const FVector B = FVector::CrossProduct(Tangent, N).GetSafeNormal();
            for (int32 j = 0; j <= Ring; ++j)
            {
                const float V = 2.0f * PI * static_cast<float>(j) / static_cast<float>(Ring);
                const FVector Radial = N * FMath::Cos(V) + B * FMath::Sin(V);
                const float Tube = bKnot ? MinorR * 0.45f : MinorR;
                M.Verts.Add(Center + Radial * Tube);
                M.Normals.Add(Radial);
                M.UVs.Add(FVector2D(static_cast<float>(i) / Segs, static_cast<float>(j) / Ring));
            }
        }
        for (int32 i = 0; i < Segs; ++i)
        {
            for (int32 j = 0; j < Ring; ++j)
            {
                const int32 I0 = i * (Ring + 1) + j;
                const int32 I1 = I0 + 1;
                const int32 I2 = I0 + Ring + 1;
                const int32 I3 = I2 + 1;
                M.Tris.Add(I0);
                M.Tris.Add(I2);
                M.Tris.Add(I1);
                M.Tris.Add(I1);
                M.Tris.Add(I2);
                M.Tris.Add(I3);
            }
        }
        return M;
    }

    FUnitMesh BuildTentacle()
    {
        FUnitMesh M;
        const int32 Segs = 16;
        const int32 Ring = 10;
        for (int32 i = 0; i <= Segs; ++i)
        {
            const float T = static_cast<float>(i) / static_cast<float>(Segs);
            const float Y = T - 0.5f;
            const float SwayX = FMath::Sin(T * PI) * 0.16f;
            const float Radius = FMath::Lerp(0.13f, 0.025f, T);
            const FVector Center(SwayX, Y * 0.85f, 0.0);
            for (int32 j = 0; j <= Ring; ++j)
            {
                const float A = 2.0f * PI * static_cast<float>(j) / static_cast<float>(Ring);
                const FVector Radial(FMath::Cos(A), 0.0, FMath::Sin(A));
                M.Verts.Add(Center + Radial * Radius);
                M.Normals.Add(Radial);
                M.UVs.Add(FVector2D(static_cast<float>(j) / Ring, T));
            }
        }
        for (int32 i = 0; i < Segs; ++i)
        {
            for (int32 j = 0; j < Ring; ++j)
            {
                const int32 I0 = i * (Ring + 1) + j;
                const int32 I1 = I0 + 1;
                const int32 I2 = I0 + Ring + 1;
                const int32 I3 = I2 + 1;
                M.Tris.Add(I0);
                M.Tris.Add(I2);
                M.Tris.Add(I1);
                M.Tris.Add(I1);
                M.Tris.Add(I2);
                M.Tris.Add(I3);
            }
        }
        return M;
    }

    const TArray<FUnitMesh>& UnitMeshes()
    {
        static const TArray<FUnitMesh> Meshes = []()
        {
            TArray<FUnitMesh> Out;
            // 0 orb
            Out.Add(BuildOrb());
            // 1 crystal
            Out.Add(BuildCrystal());
            // 2 block
            {
                FUnitMesh M;
                AddBox(M, FVector(0.42, 0.42, 0.42));
                Out.Add(MoveTemp(M));
            }
            // 3 ring (torus around Y)
            Out.Add(BuildTorus(0.38f, 0.085f, 32, 10, false));
            // 4 tentacle
            Out.Add(BuildTentacle());
            // 5 monolith
            {
                FUnitMesh M;
                AddBox(M, FVector(0.22, 0.65, 0.16));
                Out.Add(MoveTemp(M));
            }
            // 6 torus knot
            Out.Add(BuildTorus(0.42f, 0.30f, 48, 10, true));
            return Out;
        }();
        return Meshes;
    }

    FVector MatrixColumn(const TArray<float>& M, int32 Col)
    {
        if (M.Num() < 16)
        {
            return (Col == 0) ? FVector(1.0, 0.0, 0.0) : (Col == 1) ? FVector(0.0, 1.0, 0.0) : (Col == 2) ? FVector(0.0, 0.0, 1.0) : FVector::ZeroVector;
        }
        return FVector(M[Col * 4 + 0], M[Col * 4 + 1], M[Col * 4 + 2]);
    }

}

AWangaEffectActor::AWangaEffectActor()
{
    PrimaryActorTick.bCanEverTick = true;

    Mesh = CreateDefaultSubobject<UProceduralMeshComponent>(TEXT("WangaSprites"));
    RootComponent = Mesh;
    Mesh->SetCollisionEnabled(ECollisionEnabled::NoCollision);
    Mesh->SetCastShadow(false);

    TrailMesh = CreateDefaultSubobject<UProceduralMeshComponent>(TEXT("WangaTrails"));
    TrailMesh->SetupAttachment(RootComponent);
    TrailMesh->SetCollisionEnabled(ECollisionEnabled::NoCollision);
    TrailMesh->SetCastShadow(false);

    SolidMesh = CreateDefaultSubobject<UProceduralMeshComponent>(TEXT("WangaMeshes"));
    SolidMesh->SetupAttachment(RootComponent);
    SolidMesh->SetCollisionEnabled(ECollisionEnabled::NoCollision);
    SolidMesh->SetCastShadow(false);

    // UWangaEffectComponent is an ActorComponent (not a SceneComponent), so it does not attach.
    Effect = CreateDefaultSubobject<UWangaEffectComponent>(TEXT("WangaEffect"));
}

void AWangaEffectActor::Tick(float DeltaSeconds)
{
    Super::Tick(DeltaSeconds);
    if (Effect == nullptr || Mesh == nullptr || TrailMesh == nullptr || SolidMesh == nullptr)
    {
        return;
    }

    // Section layout on each ProceduralMesh component: 0 additive, 1 alpha.
    enum
    {
        SprAdd = 0, SprAlpha = 1,
        TrailAdd = 2, TrailAlpha = 3,
        SolidAdd = 4, SolidAlpha = 5,
        SectionCount = 6
    };
    FSectionGeom Sections[SectionCount];

    TArray<FWangaEmitterInfo> Emitters;
    Effect->GatherEmitters(Emitters);
    int32 MaxEmitterIndex = -1;
    for (const FWangaEmitterInfo& E : Emitters)
    {
        MaxEmitterIndex = FMath::Max(MaxEmitterIndex, E.Index);
    }
    TArray<const FWangaEmitterInfo*> EmitterByIndex;
    EmitterByIndex.SetNumZeroed(MaxEmitterIndex + 1);
    for (const FWangaEmitterInfo& E : Emitters)
    {
        if (EmitterByIndex.IsValidIndex(E.Index))
        {
            EmitterByIndex[E.Index] = &E;
        }
    }
    auto FindEmitter = [&EmitterByIndex](int32 Index) -> const FWangaEmitterInfo*
    {
        return EmitterByIndex.IsValidIndex(Index) ? EmitterByIndex[Index] : nullptr;
    };

    FVector CamLoc = GetActorLocation();
    FVector CamFwd = GetActorForwardVector();
    FVector CamRight = GetActorRightVector();
    FVector CamUp = GetActorUpVector();
    if (const APlayerCameraManager* Cam = UGameplayStatics::GetPlayerCameraManager(this, 0))
    {
        CamLoc = Cam->GetCameraLocation();
        const FRotationMatrix CamMatrix(Cam->GetCameraRotation());
        CamFwd = CamMatrix.GetScaledAxis(EAxis::X).GetSafeNormal();
        CamRight = CamMatrix.GetScaledAxis(EAxis::Y).GetSafeNormal();
        CamUp = CamMatrix.GetScaledAxis(EAxis::Z).GetSafeNormal();
    }
    const FVector CamPos = CamLoc;
    const FTransform ToWorld = GetActorTransform();
    const float ActorScale = FMath::Max(static_cast<float>(ToWorld.GetScale3D().GetMax()), 0.001f);

    // ------------------------------------------------------------------ sprites
    if (bRenderSprites || bRenderMeshes)
    {
        TArray<FWangaParticle> Particles;
        Effect->GatherParticles(Particles);
        for (const FWangaParticle& P : Particles)
        {
            const FWangaEmitterInfo* Em = FindEmitter(P.EmitterIndex);
            if (Em == nullptr)
            {
                continue;
            }
            if (Em->RendererKind == 0 && bRenderSprites)
            {
                FSectionGeom& G = Sections[(Em->Blend == 1) ? SprAlpha : SprAdd];
                const FVector Center = ToWorld.TransformPosition(P.Position);
                const float Half = FMath::Max(P.Size * 0.5f * ActorScale, 0.25f);
                FVector AxisR = CamRight;
                FVector AxisU = CamUp;
                if (Em->Alignment == 1)
                {
                    const FVector Vel = ToWorld.TransformVectorNoScale(P.Velocity);
                    const FVector Proj = (Vel - CamFwd * FVector::DotProduct(Vel, CamFwd)).GetSafeNormal();
                    if (!Proj.IsNearlyZero())
                    {
                        AxisU = Proj;
                        const FVector Side = FVector::CrossProduct(CamFwd, Proj).GetSafeNormal();
                        AxisR = Side.IsNearlyZero() ? CamRight : Side;
                    }
                }
                const float Stretch = FMath::Max(Em->Stretch, 0.0f);
                if (Stretch > 0.0f)
                {
                    AxisU *= (1.0f + Stretch);
                    AxisR *= 1.0f / FMath::Max(1.0f, 1.0f + Stretch * 0.5f);
                }
                const FVector N = (-CamFwd).GetSafeNormal();
                const FLinearColor Col = P.Color;
                const float Soft = FMath::Clamp(Em->Softness, 0.0f, 1.0f);
                const FVector2D S1(static_cast<float>(P.Sprite), P.Seed);
                const FVector2D S2(P.AgeNorm, Soft);
                const FVector2D S3(Em->Dispersion, FMath::Max(Em->Stretch, 0.0f));
                const int32 Base = G.Verts.Num();
                G.AddVert(Center - AxisR * Half - AxisU * Half, N, FVector2D(0, 0), S1, S2, S3, Col, AxisR);
                G.AddVert(Center + AxisR * Half - AxisU * Half, N, FVector2D(1, 0), S1, S2, S3, Col, AxisR);
                G.AddVert(Center + AxisR * Half + AxisU * Half, N, FVector2D(1, 1), S1, S2, S3, Col, AxisR);
                G.AddVert(Center - AxisR * Half + AxisU * Half, N, FVector2D(0, 1), S1, S2, S3, Col, AxisR);
                G.AddTri(Base, Base + 1, Base + 2);
                G.AddTri(Base, Base + 2, Base + 3);
            }
            else if (Em->RendererKind == 3 && bRenderMeshes)
            {
                FSectionGeom& G = Sections[(Em->Blend == 1) ? SolidAlpha : SolidAdd];
                const TArray<FUnitMesh>& Meshes = UnitMeshes();
                const FUnitMesh& UM = Meshes[FMath::Clamp(Em->MeshKind, 0, Meshes.Num() - 1)];
                FVector BX = MatrixColumn(Em->WorldMatrix, 0).GetSafeNormal();
                FVector BY = MatrixColumn(Em->WorldMatrix, 1).GetSafeNormal();
                FVector BZ = MatrixColumn(Em->WorldMatrix, 2).GetSafeNormal();
                if (BX.IsNearlyZero()) { BX = FVector(1.0, 0.0, 0.0); }
                if (BY.IsNearlyZero()) { BY = FVector(0.0, 1.0, 0.0); }
                if (BZ.IsNearlyZero()) { BZ = FVector(0.0, 0.0, 1.0); }
                // Particle positions are world-space after emitter transforms; use them directly.
                const float Sz = P.Size * ActorScale;
                const float Soft = FMath::Clamp(Em->Softness, 0.0f, 1.0f);
                const FVector2D S1(P.Seed, P.AgeNorm);
                const FVector2D S2(Soft, Em->Stretch);
                const FVector2D S3(static_cast<float>(Em->MeshKind), Em->Dispersion);
                const int32 Base = G.Verts.Num();
                for (int32 v = 0; v < UM.Verts.Num(); ++v)
                {
                    const FVector L = UM.Verts[v];
                    const FVector Offset = (BX * L.X + BY * L.Y + BZ * L.Z) * Sz;
                    const FVector Pos = ToWorld.TransformPosition(P.Position + Offset);
                    FVector N = ToWorld.TransformVectorNoScale(BX * UM.Normals[v].X + BY * UM.Normals[v].Y + BZ * UM.Normals[v].Z).GetSafeNormal();
                    if (N.IsNearlyZero())
                    {
                        N = (-CamFwd).GetSafeNormal();
                    }
                    const FVector Tan = ToWorld.TransformVectorNoScale(BX).GetSafeNormal();
                    G.AddVert(Pos, N, UM.UVs[v], S1, S2, S3, P.Color, Tan);
                }
                for (int32 idx = 0; idx < UM.Tris.Num(); idx += 3)
                {
                    G.AddTri(Base + UM.Tris[idx], Base + UM.Tris[idx + 1], Base + UM.Tris[idx + 2]);
                }
            }
        }
    }

    // ------------------------------------------------------------ ribbons/beams
    if (bRenderTrails)
    {
        TArray<FWangaTrailPoint> Points;
        Effect->GatherTrailPoints(Points);
        int32 Start = 0;
        while (Start < Points.Num())
        {
            const int32 EmitterIdx = Points[Start].EmitterIndex;
            const int32 StrandId = Points[Start].StrandId;
            int32 End = Start + 1;
            while (End < Points.Num() && Points[End].EmitterIndex == EmitterIdx && Points[End].StrandId == StrandId)
            {
                ++End;
            }
            const FWangaEmitterInfo* Em = FindEmitter(EmitterIdx);
            const int32 Count = End - Start;
            if (Em != nullptr && Count >= 2)
            {
                FSectionGeom& G = Sections[(Em->Blend == 1) ? TrailAlpha : TrailAdd];
                const float Soft = FMath::Clamp(Em->Softness, 0.0f, 1.0f);
                const int32 Base = G.Verts.Num();
                for (int32 k = Start; k < End; ++k)
                {
                    const FWangaTrailPoint& Pt = Points[k];
                    const FVector Pos = ToWorld.TransformPosition(Pt.Position);
                    const FVector Prev = ToWorld.TransformPosition(Points[FMath::Max(k - 1, Start)].Position);
                    const FVector Next = ToWorld.TransformPosition(Points[FMath::Min(k + 1, End - 1)].Position);
                    FVector Tangent = (Next - Prev).GetSafeNormal();
                    if (Tangent.IsNearlyZero())
                    {
                        Tangent = CamUp;
                    }
                    const FVector ToCam = (CamPos - Pos).GetSafeNormal();
                    FVector Side = FVector::CrossProduct(Tangent, ToCam).GetSafeNormal();
                    if (Side.IsNearlyZero())
                    {
                        Side = FVector::CrossProduct(Tangent, CamUp).GetSafeNormal();
                        if (Side.IsNearlyZero())
                        {
                            Side = CamRight;
                        }
                    }
                    const float HalfW = FMath::Max(Pt.Width * ActorScale, 0.1f);
                    FVector Normal = (ToCam - Tangent * FVector::DotProduct(ToCam, Tangent)).GetSafeNormal();
                    if (Normal.IsNearlyZero())
                    {
                        Normal = (-CamFwd).GetSafeNormal();
                    }
                    const FVector2D S1(static_cast<float>(Pt.Mode), Pt.Seed);
                    const FVector2D S2(Pt.AgeNorm, Soft);
                    const FVector2D S3(Em->Dispersion, static_cast<float>(Pt.BranchDepth));
                    G.AddVert(Pos - Side * HalfW, Normal, FVector2D(Pt.S, 0.0), S1, S2, S3, Pt.Color, Tangent);
                    G.AddVert(Pos + Side * HalfW, Normal, FVector2D(Pt.S, 1.0), S1, S2, S3, Pt.Color, Tangent);
                }
                for (int32 s = 0; s < Count - 1; ++s)
                {
                    const int32 A = Base + s * 2;
                    G.AddTri(A, A + 1, A + 2);
                    G.AddTri(A + 1, A + 3, A + 2);
                }
            }
            Start = End;
        }
    }

    // --------------------------------------------------------- commit sections
    auto Commit = [this](int32 CompIdx, UProceduralMeshComponent* Comp, FSectionGeom& Add, FSectionGeom& Alpha,
        UMaterialInterface* MatAdd, UMaterialInterface* MatAlpha)
    {
        if (Comp == nullptr)
        {
            return;
        }
        FSectionGeom* Geoms[2] = { &Add, &Alpha };
        UMaterialInterface* Mats[2] = { MatAdd, MatAlpha != nullptr ? MatAlpha : MatAdd };
        for (int32 Sect = 0; Sect < 2; ++Sect)
        {
            const uint32 Bit = 1u << (CompIdx * 2 + Sect);
            FSectionGeom& G = *Geoms[Sect];
            if (!G.IsEmpty())
            {
                Comp->CreateMeshSection_LinearColor(Sect, G.Verts, G.Tris, G.Normals, G.UV0, G.UV1, G.UV2, G.UV3, G.Colors, G.Tangents, false);
                ActiveSectionMask |= Bit;
            }
            else if ((ActiveSectionMask & Bit) != 0)
            {
                Comp->ClearMeshSection(Sect);
                ActiveSectionMask &= ~Bit;
            }
            if (Mats[Sect] != nullptr && Comp->GetMaterial(Sect) != Mats[Sect])
            {
                Comp->SetMaterial(Sect, Mats[Sect]);
            }
        }
    };
    Commit(0, Mesh, Sections[SprAdd], Sections[SprAlpha], SpriteMaterial, SpriteAlphaMaterial);
    Commit(1, TrailMesh, Sections[TrailAdd], Sections[TrailAlpha], TrailMaterial, TrailAlphaMaterial);
    Commit(2, SolidMesh, Sections[SolidAdd], Sections[SolidAlpha], MeshMaterial, MeshAlphaMaterial);
}
