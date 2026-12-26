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
        // Stale WAVs from a previous export must never enter the build.
        foreach (int Track in new int[] { /* TSUBUNOVA_TRACKS */ })
        {
            string Wave = System.IO.Path.Combine(PluginDirectory, "Audio", "Clip"+Track+".wav");
            if (System.IO.File.Exists(Wave))
                RuntimeDependencies.Add(Wave, StagedFileType.UFS);
        }
        PublicDependencyModuleNames.AddRange(new[] { "Core", "CoreUObject", "Engine", "ProceduralMeshComponent" });
    }
}
