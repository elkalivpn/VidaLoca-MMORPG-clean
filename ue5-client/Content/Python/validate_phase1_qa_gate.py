"""UE 5.5 Phase 1 QA Gate Validator.

Verifies VERTICAL_SLICE_MADRID_HD.md rules inside Unreal Editor:
1. Zero primitive placeholder meshes (/Engine/BasicShapes/*)
2. Nanite enabled on imported StaticMeshes in /Game/Art/Madrid/
3. Lumen GI + Reflections + VSM + TSR enabled in DefaultEngine.ini
4. All 4 Madrid Centro POIs placed (movidas, garaje, piso_franco, comisaria)
5. MetaHuman + Chaos Vehicle assets present for final Phase 1 sign-off
"""

import os
import unreal

REQUIRED_POIS = {"movidas", "garaje", "piso_franco", "comisaria"}
REQUIRED_RENDERER_FLAGS = [
    "r.DynamicGlobalIlluminationMethod=1",
    "r.ReflectionMethod=1",
    "r.Shadow.Virtual.Enable=1",
    "r.AntiAliasingMethod=4",
]
REQUIRED_CONTENT_ASSETS = [
    "/Game/Art/Materials/M_WetAsphalt_Madrid",
    "/Game/Art/Vehicles/BP_SportsCoupe",
    "/Game/Art/Vehicles/BP_PoliceCruiser",
]


def check_no_primitive_placeholders() -> list:
    violations = []
    actor_subsys = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
    for actor in actor_subsys.get_all_level_actors():
        for comp in actor.get_components_by_class(unreal.StaticMeshComponent):
            mesh = comp.get_editor_property("static_mesh")
            if mesh and "/Engine/BasicShapes" in mesh.get_path_name():
                violations.append(f"{actor.get_actor_label()} -> {mesh.get_path_name()}")
    return violations


def check_required_pois() -> set:
    found = set()
    actor_subsys = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
    poi_class = unreal.load_class(None, "/Script/VidaLoca.VidaLocaPoiActor")
    if not poi_class:
        return REQUIRED_POIS.copy()
    for actor in actor_subsys.get_all_level_actors():
        if actor.is_a(poi_class):
            found.add(actor.get_editor_property("PoiId"))
    return REQUIRED_POIS - found


def check_nanite_meshes() -> list:
    non_nanite = []
    if not unreal.EditorAssetLibrary.does_directory_exist("/Game/Art/Madrid"):
        return ["MISSING_DIR:/Game/Art/Madrid"]
    for asset_path in unreal.EditorAssetLibrary.list_assets("/Game/Art/Madrid", recursive=True):
        asset = unreal.EditorAssetLibrary.load_asset(asset_path)
        if isinstance(asset, unreal.StaticMesh):
            if not asset.get_editor_property("nanite_settings").enabled:
                non_nanite.append(asset_path)
    return non_nanite


def check_renderer_ini() -> list:
    ini_path = os.path.join(unreal.Paths.project_config_dir(), "DefaultEngine.ini")
    with open(ini_path, "r", encoding="utf-8") as fh:
        content = fh.read()
    return [flag for flag in REQUIRED_RENDERER_FLAGS if flag not in content]


def check_required_assets() -> list:
    missing = [
        path for path in REQUIRED_CONTENT_ASSETS
        if not unreal.EditorAssetLibrary.does_asset_exist(path)
    ]
    if not unreal.EditorAssetLibrary.does_directory_exist("/Game/Art/Characters"):
        missing.append("MISSING_DIR:/Game/Art/Characters (MetaHuman)")
    return missing


def main() -> None:
    placeholder_violations = check_no_primitive_placeholders()
    missing_pois = check_required_pois()
    non_nanite = check_nanite_meshes()
    missing_flags = check_renderer_ini()
    missing_assets = check_required_assets()

    report = {
        "placeholder_violations": placeholder_violations,
        "missing_pois": sorted(missing_pois),
        "non_nanite_meshes": non_nanite,
        "missing_renderer_flags": missing_flags,
        "missing_art_assets": missing_assets,
    }

    unreal.log(f"[VidaLoca Phase 1 QA Gate] Report: {report}")
    if any(report.values()):
        unreal.log_warning("[VidaLoca Phase 1 QA Gate] INCOMPLETE — resolve listed items before Phase 2.")
    else:
        unreal.log("[VidaLoca Phase 1 QA Gate] PASS — ready for 1080p 60 FPS visual capture & Phase 2.")


if __name__ == "__main__":
    main()
