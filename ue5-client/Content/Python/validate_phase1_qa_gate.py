"""UE 5.5 Multi-District QA Gate Validator.

Verifies VERTICAL_SLICE_MADRID_HD.md & Phase 3 Flagship District rules inside Unreal Editor:
1. All 4 flagship district maps exist and load cleanly
2. PlayerStart present in each district
3. Walkable floor static mesh with active collision present in each district
4. Zero primitive placeholder meshes (/Engine/BasicShapes/*)
5. All required district POIs placed in each district
6. Nanite enabled on imported StaticMeshes in each district's /Game/Art/<District>/
7. Lumen GI + Reflections + VSM + TSR enabled in DefaultEngine.ini
8. Wet asphalt material, MetaHuman, and Chaos Vehicle assets present
"""

import os
import unreal

FLAGSHIP_DISTRICTS = [
    {
        "map_path": "/Game/Maps/L_MadridCentro_GranVia",
        "art_dir": "/Game/Art/Madrid",
        "required_pois": {"movidas", "garaje", "piso_franco", "comisaria"},
    },
    {
        "map_path": "/Game/Maps/L_Marbella_PuertoBanus",
        "art_dir": "/Game/Art/Marbella",
        "required_pois": {"marina_vip", "concesionario_banus", "villa_franca", "control_banus"},
    },
    {
        "map_path": "/Game/Maps/L_Barcelona_GoticoRamblas",
        "art_dir": "/Game/Art/Barcelona",
        "required_pois": {"ramblas_movidas", "puerto_bcn", "atico_gotico", "comisaria_bcn"},
    },
    {
        "map_path": "/Game/Maps/L_Ibiza_MarinaBotafoch",
        "art_dir": "/Game/Art/Ibiza",
        "required_pois": {"club_botafoch", "muelle_ibiza", "villa_daltvila", "control_puerto"},
    },
]

REQUIRED_RENDERER_FLAGS = [
    "r.DynamicGlobalIlluminationMethod=1",
    "r.ReflectionMethod=1",
    "r.Shadow.Virtual.Enable=1",
    "r.AntiAliasingMethod=4",
]
REQUIRED_CONTENT_ASSETS = [
    "/Game/Art/Materials/M_WetAsphalt_Madrid",
    "/Game/Art/Materials/MI_WetAsphalt_GranVia",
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


def check_player_start() -> bool:
    actor_subsys = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
    for actor in actor_subsys.get_all_level_actors():
        if isinstance(actor, unreal.PlayerStart):
            return True
    return False


def check_walkable_floor_collision() -> bool:
    actor_subsys = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
    for actor in actor_subsys.get_all_level_actors():
        for comp in actor.get_components_by_class(unreal.StaticMeshComponent):
            mesh = comp.get_editor_property("static_mesh")
            if not mesh:
                continue
            collision_enabled = comp.get_collision_enabled()
            if collision_enabled not in (
                unreal.CollisionEnabled.QUERY_AND_PHYSICS,
                unreal.CollisionEnabled.PHYSICS_ONLY,
            ):
                continue
            _, extent = actor.get_actor_bounds(False)
            if extent.x >= 2000.0 and extent.y >= 2000.0:
                return True
    return False


def actor_is_class(actor, target_class) -> bool:
    if not actor or not target_class:
        return False
    actor_cls = actor.get_class()
    if actor_cls == target_class:
        return True
    try:
        return bool(unreal.MathLibrary.class_is_child_of(actor_cls, target_class))
    except Exception:
        return False


def check_required_pois(required_pois: set) -> list:
    found = set()
    actor_subsys = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
    poi_class = unreal.load_class(None, "/Script/VidaLoca.VidaLocaPoiActor")
    if not poi_class:
        return sorted(required_pois)
    for actor in actor_subsys.get_all_level_actors():
        if actor_is_class(actor, poi_class):
            for prop_name in ("poi_id", "PoiId"):
                try:
                    found.add(actor.get_editor_property(prop_name))
                    break
                except Exception:
                    continue
    return sorted(required_pois - found)


def check_nanite_meshes(art_dir: str) -> list:
    non_nanite = []
    if not unreal.EditorAssetLibrary.does_directory_exist(art_dir):
        return [f"MISSING_DIR:{art_dir}"]
    for asset_path in unreal.EditorAssetLibrary.list_assets(art_dir, recursive=True):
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


def check_cesium_hybrid() -> list:
    missing = []
    actor_subsys = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
    georef_class = unreal.load_class(None, "/Script/CesiumRuntime.CesiumGeoreference")
    tileset_class = unreal.load_class(None, "/Script/CesiumRuntime.Cesium3DTileset")
    if not georef_class or not tileset_class:
        return ["CesiumRuntime_not_loaded"]
    actors = actor_subsys.get_all_level_actors()
    if not any(actor_is_class(a, georef_class) for a in actors):
        missing.append("CesiumGeoreference")
    if not any(actor_is_class(a, tileset_class) for a in actors):
        missing.append("Cesium3DTileset")
    return missing


def validate_district(cfg: dict) -> dict:
    map_path = cfg["map_path"]
    if not unreal.EditorAssetLibrary.does_asset_exist(map_path):
        return {"missing_map": True}

    level_subsys = unreal.get_editor_subsystem(unreal.LevelEditorSubsystem)
    level_subsys.load_level(map_path)

    issues = {}
    if not check_player_start():
        issues["missing_player_start"] = True
    if not check_walkable_floor_collision():
        issues["missing_walkable_floor_collision"] = True

    placeholder_violations = check_no_primitive_placeholders()
    if placeholder_violations:
        issues["placeholder_violations"] = placeholder_violations

    missing_pois = check_required_pois(cfg["required_pois"])
    if missing_pois:
        issues["missing_pois"] = missing_pois

    non_nanite = check_nanite_meshes(cfg["art_dir"])
    if non_nanite:
        issues["non_nanite_meshes"] = non_nanite

    cesium_missing = check_cesium_hybrid()
    if cesium_missing:
        issues["cesium_hybrid_missing"] = cesium_missing

    return issues


def main() -> None:
    district_issues = {}
    for cfg in FLAGSHIP_DISTRICTS:
        issues = validate_district(cfg)
        if issues:
            district_issues[cfg["map_path"]] = issues

    report = {
        "district_issues": district_issues,
        "missing_renderer_flags": check_renderer_ini(),
        "missing_art_assets": check_required_assets(),
    }

    unreal.log(f"[VidaLoca QA Gate] Report: {report}")
    if any(report.values()):
        unreal.log_warning("[VidaLoca QA Gate] INCOMPLETE — resolve listed items across flagship districts.")
    else:
        unreal.log("[VidaLoca QA Gate] PASS — all 4 flagship districts, PlayerStart, collision, and art ready.")


if __name__ == "__main__":
    main()
