using UnrealBuildTool;
using System.Collections.Generic;

public class VidaLocaTarget : TargetRules
{
	public VidaLocaTarget(TargetInfo Target) : base(Target)
	{
		Type = TargetType.Game;
		DefaultBuildSettings = BuildSettingsVersion.Latest;
		IncludeOrderVersion = EngineIncludeOrderVersion.Latest;
		ExtraModuleNames.Add("VidaLoca");
	}
}
