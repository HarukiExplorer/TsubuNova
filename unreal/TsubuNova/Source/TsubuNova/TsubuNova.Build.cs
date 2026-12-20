// Keep the module name out of the global namespace used by the C# exports.
namespace UnrealBuildTool.Rules;

public class TsubuNova : ModuleRules
{
    public TsubuNova(ReadOnlyTargetRules Target) : base(Target)
    {
        PCHUsage = PCHUsageMode.UseExplicitOrSharedPCHs;
        PrivateDependencyModuleNames.AddRange(new[] { "RHI", "Projects" });
        string Folder = System.IO.Path.Combine(PluginDirectory, "Bakes");
        if(System.IO.Directory.Exists(Folder))
            foreach(string File in System.IO.Directory.GetFiles(Folder, "Volume*.bytes"))
                RuntimeDependencies.Add(File, StagedFileType.UFS);
        PublicDependencyModuleNames.AddRange(new[] { "Core", "CoreUObject", "Engine", "ProceduralMeshComponent" });
    }
}
