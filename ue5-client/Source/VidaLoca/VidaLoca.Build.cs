using UnrealBuildTool;

public class VidaLoca : ModuleRules
{
	public VidaLoca(ReadOnlyTargetRules Target) : base(Target)
	{
		PCHUsage = PCHUsageMode.UseExplicitOrSharedPCHs;

		PublicIncludePaths.Add(ModuleDirectory);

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
			"ChaosVehicles",
			"Niagara",
			"AIModule",
			"NavigationSystem"
		});
	}
}
