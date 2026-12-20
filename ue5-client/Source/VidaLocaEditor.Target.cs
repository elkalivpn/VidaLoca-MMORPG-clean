using UnrealBuildTool;
using System.Collections.Generic;

public class VidaLocaEditorTarget : TargetRules
{
	public VidaLocaEditorTarget(TargetInfo Target) : base(Target)
	{
		Type = TargetType.Editor;
		DefaultBuildSettings = BuildSettingsVersion.Latest;
		IncludeOrderVersion = EngineIncludeOrderVersion.Latest;
		ExtraModuleNames.Add("VidaLoca");
	}
}
