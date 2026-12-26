// Thin runtime module that links the Wanga runtime C ABI library (built from crates/wanga-ffi)
// and exposes its include directory to the WangaVFX module.
//
// Before building the plugin, build the runtime and copy the library into lib/<Platform>/:
//   cargo build -p wanga-ffi --release
//   Win64: wanga_ffi.dll + wanga_ffi.dll.lib (MSVC import library emitted by Cargo)
//   Linux: libwanga_ffi.so   Mac: libwanga_ffi.dylib
using System.IO;
using UnrealBuildTool;

public class WangaRuntime : ModuleRules
{
    public WangaRuntime(ReadOnlyTargetRules Target) : base(Target)
    {
        PCHUsage = PCHUsageMode.UseExplicitOrSharedPCHs;
        PublicSystemIncludePaths.Add(Path.Combine(ModuleDirectory, "include"));
        PublicDependencyModuleNames.Add("Core");
        string LibDir = Path.Combine(ModuleDirectory, "lib", Target.Platform.ToString());

        if (Target.Platform == UnrealTargetPlatform.Win64)
        {
            PublicAdditionalLibraries.Add(Path.Combine(LibDir, "wanga_ffi.dll.lib"));
            RuntimeDependencies.Add("$(BinaryOutputDir)/wanga_ffi.dll", Path.Combine(LibDir, "wanga_ffi.dll"));
        }
        else if (Target.Platform == UnrealTargetPlatform.Linux)
        {
            PublicAdditionalLibraries.Add(Path.Combine(LibDir, "libwanga_ffi.so"));
            RuntimeDependencies.Add("$(BinaryOutputDir)/libwanga_ffi.so", Path.Combine(LibDir, "libwanga_ffi.so"));
        }
        else if (Target.Platform == UnrealTargetPlatform.Mac)
        {
            PublicAdditionalLibraries.Add(Path.Combine(LibDir, "libwanga_ffi.dylib"));
            RuntimeDependencies.Add("$(BinaryOutputDir)/libwanga_ffi.dylib", Path.Combine(LibDir, "libwanga_ffi.dylib"));
        }
    }
}
