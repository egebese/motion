using System;
using System.IO;
using System.Security.Cryptography;
using UnrealBuildTool;

public class MotionGround : ModuleRules
{
    public MotionGround(ReadOnlyTargetRules Target) : base(Target)
    {
        PCHUsage = PCHUsageMode.UseExplicitOrSharedPCHs;
        PublicDependencyModuleNames.Add("Core");
        PrivateDependencyModuleNames.Add("Projects");

        string Library;
        if (Target.Platform == UnrealTargetPlatform.Mac && Target.Architectures.Contains(UnrealArch.Arm64)
            && !Target.Architectures.Contains(UnrealArch.X64))
            Library = "Mac/libmotion_ground.dylib";
        else if (Target.Platform == UnrealTargetPlatform.Win64 && Target.Architecture == UnrealArch.X64)
            Library = "Win64/motion_ground.dll";
        else if (Target.Platform == UnrealTargetPlatform.Linux && Target.Architecture == UnrealArch.X64)
            Library = "Linux/libmotion_ground.so";
        else
            throw new BuildException("Motion Ground requires Mac arm64, Win64 x64 or Linux x64.");

        string Source = Path.Combine(PluginDirectory, "Source", "ThirdParty", Library);
        string Digest = Source + ".sha256";
        if (!File.Exists(Source) || !File.Exists(Digest))
            throw new BuildException($"Provision {Source} and its SHA-256 with Motion Ground's install.py before building.");
        ExternalDependencies.Add(Source);
        ExternalDependencies.Add(Digest);
        using (var Stream = File.OpenRead(Source))
        {
            string Actual = Convert.ToHexString(SHA256.HashData(Stream));
            if (!Actual.Equals(File.ReadAllText(Digest).Trim(), StringComparison.OrdinalIgnoreCase))
                throw new BuildException($"Motion Ground SHA-256 mismatch: {Source}");
        }

        string Staged = "Binaries/ThirdParty/MotionGround/" + Library;
        PrivateDefinitions.Add($"MOTION_GROUND_LIBRARY=\"{Staged}\"");
        RuntimeDependencies.Add("$(PluginDir)/" + Staged, Source, StagedFileType.NonUFS);
        RuntimeDependencies.Add("$(PluginDir)/Resources/LICENSE", StagedFileType.NonUFS);
        RuntimeDependencies.Add("$(PluginDir)/Resources/THIRD_PARTY.md", StagedFileType.NonUFS);
    }
}
