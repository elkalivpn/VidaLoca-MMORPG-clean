using UnrealBuildTool;
using System.Collections.Generic;

public class VidaLocaEditorTarget : TargetRules
{
	public VidaLocaEditorTarget(TargetInfo Target) : base(Target)
	{
		Type = TargetType.Editor;
		DefaultBuildSettings = BuildSettingsVersion.V5;
		IncludeOrderVersion = EngineIncludeOrderVersion.Unreal5_5;
		ExtraModuleNames.Add("VidaLoca");
	}
}
