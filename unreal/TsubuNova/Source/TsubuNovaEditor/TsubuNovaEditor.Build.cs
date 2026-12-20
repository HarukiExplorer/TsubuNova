namespace UnrealBuildTool.Rules;

public class TsubuNovaEditor : ModuleRules
{
    public TsubuNovaEditor(ReadOnlyTargetRules Target) : base(Target)
    {
        PCHUsage = PCHUsageMode.UseExplicitOrSharedPCHs;
        PrivateDependencyModuleNames.AddRange(new[] { "Core", "CoreUObject", "Engine", "UnrealEd",
            "AssetTools", "MaterialEditor" });
    }
}
