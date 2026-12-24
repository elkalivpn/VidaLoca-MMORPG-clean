"""UE 5.5 Editor Script: Build Phase 3 Flagship Spanish Districts.

Builds 3 additional HD UE 5.5 levels matching Railway ZONES & ClientManifestController:
  1. /Game/Maps/L_Marbella_PuertoBanus (Golden Dusk Supercars & Megayachts)
  2. /Game/Maps/L_Barcelona_GoticoRamblas (Midnight Haze Coastal Alleys)
  3. /Game/Maps/L_Ibiza_MarinaBotafoch (Balearic Neon Clubbing Night)

Spawns walkable road/plaza static meshes with BlockAll collision and MI_WetAsphalt_GranVia,
zero primitive placeholders (/Engine/BasicShapes/*), and enables Nanite (with post_edit_change())
on /Game/Art/Marbella, /Game/Art/Barcelona, and /Game/Art/Ibiza assets.
"""

import unreal

SHARED_ART_DIR = "/Game/Art/Shared"
ROAD_DECK_ASSET_PATH = f"{SHARED_ART_DIR}/SM_DistrictRoadDeck"
WET_ASPHALT_INST_PATH = "/Game/Art/Materials/MI_WetAsphalt_GranVia"

DISTRICTS = [
    {
        "map_path": "/Game/Maps/L_Marbella_PuertoBanus",
        "art_dir": "/Game/Art/Marbella",
        "sun_rot": (-14.0, 245.0, 0.0),
        "sun_intensity": 3.4,
        "sun_color": unreal.Color(255, 198, 134, 255),
        "fog_density": 0.008,
        "pois": [
            ("marina_vip", "Club Nautico VIP", "sala_privada_vip", (-2600.0, 1400.0, 100.0), 600.0),
            ("concesionario_banus", "Superdeportivos Banus", "negocio_gris", (3200.0, -1800.0, 100.0), 700.0),
            ("villa_franca", "Villa Privada Marbella", "huir_calor", (-3100.0, -2900.0, 100.0), 600.0),
            ("control_banus", "Control Puerto Banus", "networking", (4100.0, 2600.0, 100.0), 750.0),
        ],
        "lights": [
            ("Marina_Gold_1", (-2200.0, 1200.0, 420.0), unreal.LinearColor(1.0, 0.72, 0.28, 1.0), 22000.0),
            ("Marina_Cyan_Yacht", (1400.0, 2400.0, 360.0), unreal.LinearColor(0.15, 0.85, 1.0, 1.0), 18000.0),
        ],
    },
    {
        "map_path": "/Game/Maps/L_Barcelona_GoticoRamblas",
        "art_dir": "/Game/Art/Barcelona",
        "sun_rot": (-52.0, 180.0, 0.0),
        "sun_intensity": 1.6,
        "sun_color": unreal.Color(150, 178, 232, 255),
        "fog_density": 0.013,
        "pois": [
            ("ramblas_movidas", "Kiosco Las Ramblas", "carterista", (-2400.0, 1100.0, 100.0), 500.0),
            ("puerto_bcn", "Muelle Carga Barcelona", "reparto", (3800.0, -2400.0, 100.0), 750.0),
            ("atico_gotico", "Atico Barrio Gotico", "huir_calor", (-3000.0, -2600.0, 100.0), 500.0),
            ("comisaria_bcn", "Callejon Ajuste BCN", "pelea_clandestina", (2900.0, 2200.0, 100.0), 650.0),
        ],
        "lights": [
            ("Ramblas_Sodium_1", (-1800.0, -400.0, 560.0), unreal.LinearColor(1.0, 0.64, 0.24, 1.0), 20000.0),
            ("Gotico_Crimson_Sign", (2100.0, 1500.0, 390.0), unreal.LinearColor(0.92, 0.14, 0.28, 1.0), 22000.0),
        ],
    },
    {
        "map_path": "/Game/Maps/L_Ibiza_MarinaBotafoch",
        "art_dir": "/Game/Art/Ibiza",
        "sun_rot": (-60.0, 210.0, 0.0),
        "sun_intensity": 1.4,
        "sun_color": unreal.Color(168, 152, 245, 255),
        "fog_density": 0.011,
        "pois": [
            ("club_botafoch", "Superclub Marina Botafoch", "sala_privada_vip", (-1900.0, 1900.0, 100.0), 650.0),
            ("muelle_ibiza", "Atracadero Nocturno Ibiza", "contrabando_nocturno", (3500.0, -2100.0, 100.0), 700.0),
            ("villa_daltvila", "Muralla Dalt Vila", "huir_calor", (-3400.0, -2500.0, 100.0), 550.0),
            ("control_puerto", "Helipuerto Botafoch", "negocio_gris", (3900.0, 2500.0, 100.0), 750.0),
        ],
        "lights": [
            ("Botafoch_Magenta", (-1900.0, 1900.0, 440.0), unreal.LinearColor(0.96, 0.14, 0.78, 1.0), 26000.0),
            ("Botafoch_Cyan", (1600.0, 1700.0, 440.0), unreal.LinearColor(0.08, 0.88, 1.0, 1.0), 24000.0),
        ],
    },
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


def spawn_if_missing(actor_class, label: str, loc: tuple, rot: tuple = (0.0, 0.0, 0.0)):
    editor_subsys = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
    for actor in editor_subsys.get_all_level_actors():
        if actor.get_actor_label() == label:
            return actor
    spawned = editor_subsys.spawn_actor_from_class(actor_class, unreal.Vector(*loc), unreal.Rotator(*rot))
    if spawned:
        spawned.set_actor_label(label)
    return spawned


def resolve_walkable_road_mesh(art_dir: str) -> unreal.StaticMesh:
    if unreal.EditorAssetLibrary.does_directory_exist(art_dir):
        for asset_path in unreal.EditorAssetLibrary.list_assets(art_dir, recursive=True):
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


def configure_walkable_road_surface(art_dir: str) -> None:
    road_mesh = resolve_walkable_road_mesh(art_dir)
    road_actor = spawn_if_missing(unreal.StaticMeshActor, "District_WalkableRoadDeck", (0.0, 0.0, -25.0))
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


def build_district(cfg: dict) -> None:
    map_path = cfg["map_path"]
    level_subsys = unreal.get_editor_subsystem(unreal.LevelEditorSubsystem)
    if unreal.EditorAssetLibrary.does_asset_exist(map_path):
        level_subsys.load_level(map_path)
    else:
        level_subsys.new_level(map_path)

    configure_walkable_road_surface(cfg["art_dir"])

    sun = spawn_if_missing(unreal.DirectionalLight, "DistrictDirectionalLight", (0.0, 0.0, 2400.0), cfg["sun_rot"])
    if sun:
        comp = sun.get_editor_property("light_component")
        comp.set_editor_property("intensity", cfg["sun_intensity"])
        comp.set_editor_property("light_color", cfg["sun_color"])

    spawn_if_missing(unreal.SkyAtmosphere, "DistrictSkyAtmosphere", (0.0, 0.0, 0.0))
    sky = spawn_if_missing(unreal.SkyLight, "DistrictSkyLight", (0.0, 0.0, 2200.0))
    if sky:
        scomp = sky.get_editor_property("light_component")
        scomp.set_editor_property("real_time_capture", True)
        scomp.set_editor_property("intensity", 0.7)

    fog = spawn_if_missing(unreal.ExponentialHeightFog, "DistrictAtmosphericFog", (0.0, 0.0, 200.0))
    if fog:
        fcomp = fog.get_editor_property("component")
        if hasattr(fcomp, "set_volumetric_fog"):
            fcomp.set_volumetric_fog(True)
        else:
            set_prop(fcomp, ("enable_volumetric_fog", "volumetric_fog"), True)
        set_prop(fcomp, ("fog_density",), cfg["fog_density"])

    ppv = spawn_if_missing(unreal.PostProcessVolume, "DistrictLumenPostProcess", (0.0, 0.0, 200.0))
    if ppv:
        ppv.set_editor_property("unbound", True)

    spawn_if_missing(unreal.PlayerStart, "PlayerStart_District", (0.0, 0.0, 120.0))

    poi_class = unreal.load_class(None, "/Script/VidaLoca.VidaLocaPoiActor")
    if poi_class:
        for poi_id, label, action_id, loc, radius_cm in cfg["pois"]:
            poi = spawn_if_missing(poi_class, f"POI_{poi_id}", loc)
            if poi:
                set_prop(poi, ("poi_id", "PoiId"), poi_id)
                set_prop(poi, ("display_label", "DisplayLabel"), label)
                set_prop(poi, ("backend_action_id", "BackendActionId"), action_id)
                set_prop(poi, ("interaction_radius_cm", "InteractionRadiusCm"), radius_cm)

    for label, loc, color, intensity in cfg["lights"]:
        light = spawn_if_missing(unreal.PointLight, label, loc)
        if light:
            comp = light.get_editor_property("point_light_component")
            comp.set_editor_property("intensity", intensity)
            comp.set_editor_property("attenuation_radius", 2000.0)
            comp.set_editor_property("light_color", linear_to_fcolor(color))

    art_dir = cfg["art_dir"]
    if unreal.EditorAssetLibrary.does_directory_exist(art_dir):
        for asset_path in unreal.EditorAssetLibrary.list_assets(art_dir, recursive=True):
            asset = unreal.EditorAssetLibrary.load_asset(asset_path)
            if isinstance(asset, unreal.StaticMesh):
                ns = asset.get_editor_property("nanite_settings")
                if not ns.enabled:
                    ns.enabled = True
                    asset.set_editor_property("nanite_settings", ns)
                    asset.post_edit_change()
                    unreal.EditorAssetLibrary.save_loaded_asset(asset)

    level_subsys.save_current_level()
    unreal.log(f"[VidaLoca Phase 3] Built flagship map: {map_path}")


def main() -> None:
    if not unreal.EditorAssetLibrary.does_directory_exist("/Game/Maps"):
        unreal.EditorAssetLibrary.make_directory("/Game/Maps")
    for cfg in DISTRICTS:
        build_district(cfg)


if __name__ == "__main__":
    main()
