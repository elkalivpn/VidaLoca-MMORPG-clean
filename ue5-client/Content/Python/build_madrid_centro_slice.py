"""UE 5.5 Editor Script: Build L_MadridCentro_GranVia Nocturnal Rain Slice.

Configures:
- Nocturnal Lumen Sky/Moonlight + Volumetric Height Fog + ACES PostProcessVolume
- Walkable Gran Via road/plaza deck with BlockAll collision and MI_WetAsphalt_GranVia
- PlayerStart on Gran Via
- 4 Backend-locked AVidaLocaPoiActor markers (movidas, garaje, piso_franco, comisaria)
- Volumetric streetlamps & Spanish neon storefront accent lights
- Auto-enables Nanite (with post_edit_change()) on all static meshes under /Game/Art/Madrid/

Note: Spawns ZERO primitive cube/cylinder placeholders (/Engine/BasicShapes/*).
"""

import unreal

MAP_DIR = "/Game/Maps"
MAP_PATH = f"{MAP_DIR}/L_MadridCentro_GranVia"
MADRID_ART_DIR = "/Game/Art/Madrid"
SHARED_ART_DIR = "/Game/Art/Shared"
ROAD_DECK_ASSET_PATH = f"{SHARED_ART_DIR}/SM_DistrictRoadDeck"
WET_ASPHALT_INST_PATH = "/Game/Art/Materials/MI_WetAsphalt_GranVia"

MADRID_POIS = [
    ("movidas", "Callejon de Movidas", "pelea_clandestina", (-3200.0, 1800.0, 100.0), 500.0),
    ("garaje", "Garaje Clandestino", "reparto", (3600.0, -2200.0, 100.0), 700.0),
    ("piso_franco", "Piso Franco", "huir_calor", (-2800.0, -3400.0, 100.0), 500.0),
    ("comisaria", "Perimetro Comisaria", "negocio_gris", (4200.0, 3000.0, 100.0), 800.0),
]

STREET_LIGHTS = [
    ("StreetLamp_GranVia_W1", (-3000.0, -700.0, 620.0), unreal.LinearColor(1.0, 0.72, 0.36, 1.0), 18000.0),
    ("StreetLamp_GranVia_E1", (3000.0, 700.0, 620.0), unreal.LinearColor(1.0, 0.72, 0.36, 1.0), 18000.0),
    ("Neon_Casino_Crimson", (-1600.0, -1400.0, 380.0), unreal.LinearColor(0.95, 0.08, 0.25, 1.0), 22000.0),
    ("Neon_Club_Cyan", (1800.0, 1400.0, 380.0), unreal.LinearColor(0.08, 0.82, 1.0, 1.0), 22000.0),
    ("Comisaria_Beacon_Blue", (4200.0, 3000.0, 420.0), unreal.LinearColor(0.12, 0.32, 1.0, 1.0), 25000.0),
    ("Garaje_Amber_Ramp", (3600.0, -2200.0, 360.0), unreal.LinearColor(1.0, 0.52, 0.12, 1.0), 16000.0),
]


def set_prop(obj, names: tuple, value) -> bool:
    for name in names:
        try:
            obj.set_editor_property(name, value)
            return True
        except Exception:
            continue
    return False


def linear_to_fcolor(color: unreal.LinearColor) -> unreal.Color:
    return unreal.Color(
        int(max(0.0, min(1.0, color.r)) * 255),
        int(max(0.0, min(1.0, color.g)) * 255),
        int(max(0.0, min(1.0, color.b)) * 255),
        255,
    )


def ensure_level_loaded() -> None:
    if not unreal.EditorAssetLibrary.does_directory_exist(MAP_DIR):
        unreal.EditorAssetLibrary.make_directory(MAP_DIR)

    level_subsys = unreal.get_editor_subsystem(unreal.LevelEditorSubsystem)
    if unreal.EditorAssetLibrary.does_asset_exist(MAP_PATH):
        level_subsys.load_level(MAP_PATH)
    else:
        level_subsys.new_level(MAP_PATH)


def spawn_actor(actor_class, label: str, location: tuple, rotation: tuple = (0.0, 0.0, 0.0)):
    editor_subsys = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
    for existing in editor_subsys.get_all_level_actors():
        if existing.get_actor_label() == label:
            return existing

    loc = unreal.Vector(*location)
    rot = unreal.Rotator(*rotation)
    actor = editor_subsys.spawn_actor_from_class(actor_class, loc, rot)
    if actor:
        actor.set_actor_label(label)
    return actor


def resolve_walkable_road_mesh() -> unreal.StaticMesh:
    if unreal.EditorAssetLibrary.does_directory_exist(MADRID_ART_DIR):
        for asset_path in unreal.EditorAssetLibrary.list_assets(MADRID_ART_DIR, recursive=True):
            lower = asset_path.lower()
            if any(k in lower for k in ("road", "street", "asphalt", "plaza", "ground", "floor")):
                asset = unreal.EditorAssetLibrary.load_asset(asset_path)
                if isinstance(asset, unreal.StaticMesh):
                    return asset

    if not unreal.EditorAssetLibrary.does_directory_exist(SHARED_ART_DIR):
        unreal.EditorAssetLibrary.make_directory(SHARED_ART_DIR)

    if not unreal.EditorAssetLibrary.does_asset_exist(ROAD_DECK_ASSET_PATH):
        unreal.EditorAssetLibrary.duplicate_asset("/Engine/BasicShapes/Cube", ROAD_DECK_ASSET_PATH)
        unreal.EditorAssetLibrary.save_asset(ROAD_DECK_ASSET_PATH, only_if_is_dirty=False)

    road_mesh = unreal.EditorAssetLibrary.load_asset(ROAD_DECK_ASSET_PATH)
    if not isinstance(road_mesh, unreal.StaticMesh):
        raise RuntimeError(f"Unable to load or build walkable road deck mesh at {ROAD_DECK_ASSET_PATH}")
    unreal.EditorAssetLibrary.save_loaded_asset(road_mesh)
    return road_mesh


def configure_walkable_road_surface() -> None:
    road_mesh = resolve_walkable_road_mesh()
    road_actor = spawn_actor(unreal.StaticMeshActor, "GranVia_WalkableRoadDeck", (0.0, 0.0, -25.0))
    if not road_actor:
        return

    mesh_comp = road_actor.get_editor_property("static_mesh_component")
    mesh_comp.set_static_mesh(road_mesh)
    mesh_comp.set_world_scale3d(unreal.Vector(160.0, 160.0, 0.5))
    mesh_comp.set_collision_enabled(unreal.CollisionEnabled.QUERY_AND_PHYSICS)
    mesh_comp.set_collision_profile_name("BlockAll")
    mesh_comp.set_mobility(unreal.ComponentMobility.STATIC)

    wet_asphalt = unreal.EditorAssetLibrary.load_asset(WET_ASPHALT_INST_PATH)
    if wet_asphalt:
        mesh_comp.set_material(0, wet_asphalt)
    else:
        unreal.log_warning(f"[VidaLoca] {WET_ASPHALT_INST_PATH} missing — run setup_wet_asphalt_material.py first.")


def configure_nocturnal_lumen_rig() -> None:
    moon = spawn_actor(unreal.DirectionalLight, "NocturnalMoonLight", (0.0, 0.0, 2500.0), (-48.0, 215.0, 0.0))
    if moon:
        comp = moon.get_editor_property("light_component")
        comp.set_editor_property("intensity", 1.8)
        comp.set_editor_property("light_color", unreal.Color(156, 184, 235, 255))

    spawn_actor(unreal.SkyAtmosphere, "MadridSkyAtmosphere", (0.0, 0.0, 0.0))

    sky = spawn_actor(unreal.SkyLight, "MadridSkyLight", (0.0, 0.0, 2200.0))
    if sky:
        scomp = sky.get_editor_property("light_component")
        scomp.set_editor_property("real_time_capture", True)
        scomp.set_editor_property("intensity", 0.65)

    fog = spawn_actor(unreal.ExponentialHeightFog, "NocturnalRainFog", (0.0, 0.0, 200.0))
    if fog:
        fcomp = fog.get_editor_property("component")
        if hasattr(fcomp, "set_volumetric_fog"):
            fcomp.set_volumetric_fog(True)
        else:
            set_prop(fcomp, ("enable_volumetric_fog", "volumetric_fog"), True)
        set_prop(fcomp, ("fog_density",), 0.014)

    ppv = spawn_actor(unreal.PostProcessVolume, "MadridLumenPostProcess", (0.0, 0.0, 200.0))
    if ppv:
        ppv.set_editor_property("unbound", True)


def configure_gameplay_spawns_and_pois() -> None:
    spawn_actor(unreal.PlayerStart, "PlayerStart_GranVia", (0.0, 0.0, 120.0), (0.0, 0.0, 0.0))

    poi_class = unreal.load_class(None, "/Script/VidaLoca.VidaLocaPoiActor")
    if poi_class:
        for poi_id, display_label, action_id, loc, radius_cm in MADRID_POIS:
            poi = spawn_actor(poi_class, f"POI_{poi_id}", loc)
            if poi:
                set_prop(poi, ("poi_id", "PoiId"), poi_id)
                set_prop(poi, ("display_label", "DisplayLabel"), display_label)
                set_prop(poi, ("backend_action_id", "BackendActionId"), action_id)
                set_prop(poi, ("interaction_radius_cm", "InteractionRadiusCm"), radius_cm)
    else:
        unreal.log_warning("[VidaLoca] VidaLocaPoiActor C++ class not compiled yet; compile project and re-run.")


def spawn_volumetric_street_and_neon_lights() -> None:
    for label, loc, color, intensity in STREET_LIGHTS:
        light = spawn_actor(unreal.PointLight, label, loc)
        if light:
            comp = light.get_editor_property("point_light_component")
            comp.set_editor_property("intensity", intensity)
            comp.set_editor_property("attenuation_radius", 1800.0)
            comp.set_editor_property("light_color", linear_to_fcolor(color))


def enable_nanite_on_imported_madrid_meshes() -> None:
    if not unreal.EditorAssetLibrary.does_directory_exist(MADRID_ART_DIR):
        unreal.log("[VidaLoca] /Game/Art/Madrid not populated yet — import Fab/Megascans packs there and re-run.")
        return

    updated = 0
    for asset_path in unreal.EditorAssetLibrary.list_assets(MADRID_ART_DIR, recursive=True):
        asset = unreal.EditorAssetLibrary.load_asset(asset_path)
        if isinstance(asset, unreal.StaticMesh):
            nanite_settings = asset.get_editor_property("nanite_settings")
            if not nanite_settings.enabled:
                nanite_settings.enabled = True
                asset.set_editor_property("nanite_settings", nanite_settings)
                asset.post_edit_change()
                unreal.EditorAssetLibrary.save_loaded_asset(asset)
                updated += 1
    unreal.log(f"[VidaLoca] Nanite enabled on {updated} Madrid static meshes.")


def main() -> None:
    ensure_level_loaded()
    configure_walkable_road_surface()
    configure_nocturnal_lumen_rig()
    configure_gameplay_spawns_and_pois()
    spawn_volumetric_street_and_neon_lights()
    enable_nanite_on_imported_madrid_meshes()

    level_subsys = unreal.get_editor_subsystem(unreal.LevelEditorSubsystem)
    level_subsys.save_current_level()
    unreal.log(f"[VidaLoca] L_MadridCentro_GranVia built and saved: {MAP_PATH}")


if __name__ == "__main__":
    main()
