using UnrealBuildTool;
public class GroundProbe : ModuleRules
{
    public GroundProbe(ReadOnlyTargetRules Target) : base(Target)
    {
        PCHUsage = PCHUsageMode.UseExplicitOrSharedPCHs;
        PrivateDependencyModuleNames.AddRange(new[] { "Core", "CoreUObject", "Engine", "Json", "MotionGround" });
    }
}
