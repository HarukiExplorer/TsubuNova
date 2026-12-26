#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "WangaEffectActor.generated.h"

class UWangaEffectComponent;
class UMaterialInterface;
class UProceduralMeshComponent;

/**
 * Convenience actor: a UWangaEffectComponent plus full ProceduralMesh renderers for
 * every Wanga renderer kind:
 *   - sprite emitters: camera-facing billboards (procedural sprite shapes, additive/alpha)
 *   - ribbon/beam emitters: camera-facing strips expanded from runtime trail centerlines
 *   - mesh emitters: all 7 procedural mesh primitives transformed by each emitter hierarchy
 *
 * Geometry is rebuilt every tick with HDR vertex colours. Assign unlit two-sided
 * materials that multiply Vertex Color and feed Emissive; see Shaders/*.usf for the
 * sprite, trail and mesh material functions. Materials can be separate for additive
 * (section 0) and alpha (section 1) blending.
 */
UCLASS()
class WANGAVFX_API AWangaEffectActor : public AActor
{
    GENERATED_BODY()

public:
    AWangaEffectActor();

    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "Wanga")
    TObjectPtr<UWangaEffectComponent> Effect;

    /** ProceduralMesh component for sprite billboards (section 0 additive, section 1 alpha). */
    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "Wanga")
    TObjectPtr<UProceduralMeshComponent> Mesh;

    /** ProceduralMesh component for ribbon and beam strips. */
    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "Wanga")
    TObjectPtr<UProceduralMeshComponent> TrailMesh;

    /** ProceduralMesh component for 3D mesh emitter instances. */
    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "Wanga")
    TObjectPtr<UProceduralMeshComponent> SolidMesh;

    /** Additive, unlit, two-sided sprite material using Vertex Color and WangaShadeSprite. */
    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Wanga|Materials")
    TObjectPtr<UMaterialInterface> SpriteMaterial;

    /** Alpha-blended sprite material (section 1); falls back to SpriteMaterial when unset. */
    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Wanga|Materials")
    TObjectPtr<UMaterialInterface> SpriteAlphaMaterial;

    /** Additive trail material (ribbons + beams) using Vertex Color and WangaShadeTrail. */
    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Wanga|Materials")
    TObjectPtr<UMaterialInterface> TrailMaterial;

    /** Alpha-blended trail material (section 1); falls back to TrailMaterial when unset. */
    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Wanga|Materials")
    TObjectPtr<UMaterialInterface> TrailAlphaMaterial;

    /** Additive mesh material using Vertex Color (and optional WangaShadeMesh). */
    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Wanga|Materials")
    TObjectPtr<UMaterialInterface> MeshMaterial;

    /** Alpha-blended mesh material (section 1); falls back to MeshMaterial when unset. */
    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Wanga|Materials")
    TObjectPtr<UMaterialInterface> MeshAlphaMaterial;

    /** Fallback sprite edge softness when emitter metadata is unavailable (0..1). */
    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Wanga", meta = (ClampMin = "0.0", ClampMax = "1.0"))
    float SpriteSoftness = 0.65f;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Wanga")
    bool bRenderSprites = true;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Wanga")
    bool bRenderTrails = true;

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Wanga")
    bool bRenderMeshes = true;

    virtual void Tick(float DeltaSeconds) override;

private:
    /** Bit (ComponentIndex * 2 + Section) set when that ProceduralMesh section is populated. */
    uint32 ActiveSectionMask = 0;
};
