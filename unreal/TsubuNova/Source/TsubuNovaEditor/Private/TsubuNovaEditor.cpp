#include "CoreMinimal.h"
#include "AssetToolsModule.h"
#include "Factories/MaterialFactoryNew.h"
#include "HAL/IConsoleManager.h"
#include "IAssetTools.h"
#include "MaterialEditingLibrary.h"
#include "Materials/Material.h"
#include "Materials/MaterialExpressionCustom.h"
#include "Materials/MaterialExpressionComponentMask.h"
#include "Materials/MaterialExpressionTextureCoordinate.h"
#include "Materials/MaterialExpressionVertexColor.h"
#include "Materials/MaterialExpressionVectorParameter.h"
#include "Materials/MaterialExpressionScalarParameter.h"
#include "Materials/MaterialExpressionDepthFade.h"
#include "Materials/MaterialExpressionTextureObjectParameter.h"
#include "Materials/MaterialExpressionUtils.h"
#include "Engine/Texture2D.h"
#include "Misc/PackageName.h"
#include "Modules/ModuleManager.h"
#include "UObject/Package.h"
#include "UObject/SavePackage.h"

namespace
{
void InstallTsubuNovaMaterial()
{
    const FString Path = TEXT("/Game/TsubuNova/M_TsubuNovaOptics");
    if (FindPackage(nullptr, *Path) || FPackageName::DoesPackageExist(Path))
    {
        UE_LOG(LogTemp, Display, TEXT("TsubuNova: %s already exists, left unchanged."), *Path);
        return;
    }
    auto& Tools = FModuleManager::LoadModuleChecked<FAssetToolsModule>("AssetTools").Get();
    UMaterial* Mat = Cast<UMaterial>(Tools.CreateAsset(TEXT("M_TsubuNovaOptics"), TEXT("/Game/TsubuNova"),
        UMaterial::StaticClass(), NewObject<UMaterialFactoryNew>()));
    if (!Mat) { UE_LOG(LogTemp, Error, TEXT("TsubuNova: material creation failed")); return; }

    Mat->PreEditChange(nullptr);
    Mat->BlendMode = BLEND_AlphaComposite;
    Mat->RefractionMethod = RM_2DOffset;
    Mat->SetShadingModel(MSM_Unlit);
    Mat->TwoSided = true;
    auto Node = [Mat](UClass* Class, int32 X, int32 Y) {
        return UMaterialEditingLibrary::CreateMaterialExpression(Mat, Class, X, Y);
    };
    auto* Tex = Node(UMaterialExpressionTextureCoordinate::StaticClass(), -840, 0);
    auto* Info = CastChecked<UMaterialExpressionTextureCoordinate>(
        Node(UMaterialExpressionTextureCoordinate::StaticClass(), -840, 250));
    Info->CoordinateIndex = 1;
    auto* Phase = CastChecked<UMaterialExpressionTextureCoordinate>(
        Node(UMaterialExpressionTextureCoordinate::StaticClass(), -840, 720));
    Phase->CoordinateIndex = 2;
    auto* Tint = Node(UMaterialExpressionVertexColor::StaticClass(), -840, 500);
    auto* Glow = CastChecked<UMaterialExpressionCustom>(Node(UMaterialExpressionCustom::StaticClass(), -450, 0));
    Glow->Description = TEXT("TsubuNova procedural light and coverage");
    Glow->OutputType = CMOT_Float4;
    Glow->Inputs.SetNum(9);
    auto* Falloff=CastChecked<UMaterialExpressionScalarParameter>(
        Node(UMaterialExpressionScalarParameter::StaticClass(),-1150,1610));
    Falloff->ParameterName=TEXT("TsubuNovaContactCm");
    Falloff->DefaultValue=0.f;
    auto* DepthFade=CastChecked<UMaterialExpressionDepthFade>(
        Node(UMaterialExpressionDepthFade::StaticClass(),-840,1610));
    DepthFade->OpacityDefault=1.f;
    DepthFade->FadeDistance.Connect(0,Falloff);
    auto* Color=CastChecked<UMaterialExpressionVectorParameter>(
        Node(UMaterialExpressionVectorParameter::StaticClass(),-840,1220));
    Color->ParameterName=TEXT("TsubuNovaColor");
    Color->DefaultValue=FLinearColor::White;
    auto* Intensity=CastChecked<UMaterialExpressionScalarParameter>(
        Node(UMaterialExpressionScalarParameter::StaticClass(),-840,1470));
    Intensity->ParameterName=TEXT("TsubuNovaIntensity");
    Intensity->DefaultValue=1.f;
    auto* Atlas=CastChecked<UMaterialExpressionTextureObjectParameter>(
        Node(UMaterialExpressionTextureObjectParameter::StaticClass(), -840, 940));
    Atlas->ParameterName=TEXT("TsubuNovaVolume");
    Atlas->Texture=LoadObject<UTexture2D>(nullptr,TEXT("/Engine/EngineResources/WhiteSquareTexture.WhiteSquareTexture"));
    Atlas->SamplerType=MaterialExpressionUtils::GetSamplerTypeForTexture(Atlas->Texture);
    auto Connect = [Glow](int32 I, FName Name, UMaterialExpression* Expression) {
        Glow->Inputs[I].InputName = Name;
        Glow->Inputs[I].Input.Connect(0, Expression);
    };
    Connect(0, TEXT("TsubuNovaUV"), Tex);
    Connect(1, TEXT("TsubuNovaInfo"), Info);
    Connect(2, TEXT("TsubuNovaTint"), Tint);
    Connect(3, TEXT("TsubuNovaPhase"), Phase);
    Connect(4, TEXT("AtlasTex"), Atlas);
    Connect(5, TEXT("TsubuNovaColor"), Color);
    Connect(6, TEXT("TsubuNovaIntensity"), Intensity);
    Connect(7, TEXT("TsubuNovaContactCm"), Falloff);
    constexpr bool bContactDepth=false;
    if(bContactDepth) Connect(8, TEXT("TsubuNovaVisibility"), DepthFade);
    else Connect(8, TEXT("TsubuNovaVisibility"), Falloff);
    static const char* const Lines[] = {
#include "TsubuNovaOptics.inl"
#include "TsubuNovaSlice.inl"
    };
    FString ShaderText;
    for(const char* Line : Lines) ShaderText += UTF8_TO_TCHAR(Line);
    // Restore the integer tag after perspective interpolation. A baked slice
    // at 61.999996 must not be evaluated as a live gas particle.
    Glow->Code = FString(TEXT("struct TsubuNovaSurfaceFunctions {\n")) + ShaderText + TEXT(
        "}; TsubuNovaSurfaceFunctions F;\n"
        "float4 response=float4(TsubuNovaColor.rgb*TsubuNovaIntensity,saturate(TsubuNovaIntensity));\n"
        "float tnKind=floor(TsubuNovaInfo.y+.5);\n"
        "if(TsubuNovaContactCm>0. && (tnKind<8. || tnKind>=61.)) response*=smoothstep(0.,1.,TsubuNovaVisibility);\n"
        "if(tnKind>=62.) return response*F.fxSlice(float3(TsubuNovaUV,TsubuNovaInfo.x),TsubuNovaTint.rgb,TsubuNovaPhase.x*(30./.875),AtlasTex,AtlasTexSampler);\n"
        "if(tnKind>=8.) return response*F.fxSurface(TsubuNovaUV.x,TsubuNovaUV.y,tnKind+TsubuNovaPhase.x,TsubuNovaInfo.x,TsubuNovaTint.r,TsubuNovaTint.g,TsubuNovaTint.b,TsubuNovaPhase.y);\n"
        "float2 q=abs(TsubuNovaUV); float style=fmod(tnKind,4.0); bool streak=tnKind>3.5;\n"
        "float r=streak?q.x:length(q); float e=exp2(-9.*r*r);\n"
        "if(style>2.5) e=1.-smoothstep(.55,.95,1.6*q.x+q.y);\n"
        "else if(style>1.5) e=exp2(-5.*r*r)*(1.-smoothstep(.65,1.,r));\n"
        "else if(style>.5) e=exp2(-42.*r*r)+.6*exp2(-62.*min(q.x,q.y))*(1.-smoothstep(0.,1.,length(q)));\n"
        "else {\n"
        "float width=min(1.,length(float2(ddx(TsubuNovaUV.x),ddy(TsubuNovaUV.x))));\n"
        "float inv=rsqrt(1.+2.56*width*width);\n"
        "float rr=r*r*inv*inv;\n"
        "e=(exp2(-9.*rr)+.7*exp2(-55.*rr))*(streak?inv:inv*inv);\n"
        "}\n"
        "if(streak) e*=(1.-q.y)*smoothstep(0.,.055,q.y);\n"
        "return response*float4(TsubuNovaTint.rgb*e*TsubuNovaInfo.x,0.0);");
    auto Mask = [&](bool IsAlpha,int32 Y) {
        auto* Channel=CastChecked<UMaterialExpressionComponentMask>(
            Node(UMaterialExpressionComponentMask::StaticClass(),-210,Y));
        Channel->Input.Connect(0,Glow);
        Channel->R=!IsAlpha;
        Channel->G=!IsAlpha;
        Channel->B=!IsAlpha;
        Channel->A=IsAlpha;
        return Channel;
    };
    auto* Lens = CastChecked<UMaterialExpressionCustom>(Node(UMaterialExpressionCustom::StaticClass(),-390,440));
    Lens->OutputType=CMOT_Float2;
    Lens->Inputs.SetNum(3);
    Lens->Inputs[0].InputName=TEXT("UV0");
    Lens->Inputs[0].Input.Connect(0,Tex);
    Lens->Inputs[1].InputName=TEXT("Params0");
    Lens->Inputs[1].Input.Connect(0,Info);
    Lens->Inputs[2].InputName=TEXT("TsubuNovaIntensity");
    Lens->Inputs[2].Input.Connect(0,Intensity);
    Lens->Code=TEXT("if(floor(Params0.y+.5)!=8.) return float2(0.,0.);"
        "float d=length(UV0); float weight=(1.-smoothstep(.33,1.,d))*smoothstep(.20,.26,d);"
        "return float2(-UV0.x,UV0.y)*.056*weight*saturate(TsubuNovaIntensity)/max(.25,d);");
    if (!UMaterialEditingLibrary::ConnectMaterialProperty(Mask(false,0), TEXT(""), MP_EmissiveColor)
        || !UMaterialEditingLibrary::ConnectMaterialProperty(Mask(true,185), TEXT(""), MP_Opacity)
        || !UMaterialEditingLibrary::ConnectMaterialProperty(Lens, TEXT(""), MP_Refraction))
    {
        UE_LOG(LogTemp, Error, TEXT("TsubuNova: failed to connect emissive output."));
        return;
    }
    Mat->PostEditChange();
    Mat->MarkPackageDirty();
    UPackage* Package = Mat->GetOutermost();
    FSavePackageArgs Args;
    Args.TopLevelFlags = RF_Public | RF_Standalone;
    const FString Filename = FPackageName::LongPackageNameToFilename(Path, FPackageName::GetAssetPackageExtension());
    if (UPackage::SavePackage(Package, Mat, *Filename, Args))
    {
        UE_LOG(LogTemp, Display, TEXT("TsubuNova: saved %s"), *Filename);
    }
    else
    {
        UE_LOG(LogTemp, Error, TEXT("TsubuNova: please save %s manually."), *Path);
    }
}
}

class FTsubuNovaEditorModule final : public IModuleInterface
{
    TUniquePtr<FAutoConsoleCommand> Install;
public:
    virtual void StartupModule() override
    {
        Install = MakeUnique<FAutoConsoleCommand>(TEXT("TsubuNova.InstallMaterial"),
            TEXT("Install /Game/TsubuNova/M_TsubuNovaOptics once. Never overwrites an existing package."),
            FConsoleCommandDelegate::CreateStatic(&InstallTsubuNovaMaterial));
    }
    virtual void ShutdownModule() override { Install.Reset(); }
};

IMPLEMENT_MODULE(FTsubuNovaEditorModule, TsubuNovaEditor)
