using UnrealBuildTool;

public class VidaLoca : ModuleRules
{
	public VidaLoca(ReadOnlyTargetRules Target) : base(Target)
	{
		PCHUsage = PCHUsageMode.UseExplicitOrSharedPCHs;

		PublicDependencyModuleNames.AddRange(new string[]
		{
			"Core",
			"CoreUObject",
			"Engine",
			"InputCore",
			"EnhancedInput",
			"HTTP",
			"WebSockets",
			"Json",
			"JsonUtilities",
			"UMG",
			"Slate",
			"SlateCore",
			"ChaosVehicles"
		});
	}
}
