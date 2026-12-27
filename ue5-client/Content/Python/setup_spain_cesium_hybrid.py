"""UE 5.5 Editor Script: Attach Hybrid Real-Spain Cesium for Unreal 3D Tiles to flagship maps.

Configures each flagship Spanish district map with:
  - CesiumGeoreference anchored at the real GPS coordinates (WGS84 lat/lon/height)
  - Cesium3DTileset pointing at Google Photorealistic 3D Tiles (Cesium ion asset 2275207)

If CesiumRuntime is not installed/loaded yet, logs a warning and returns cleanly.
If CESIUM_ION_TOKEN is set in the environment, applies it automatically to the tileset.
"""

import os
import unreal

GOOGLE_PHOTOREALISTIC_3D_TILES_ASSET_ID = 2275207

SPAIN_DISTRICTS_GPS = [
    {
        "map_path": "/Game/Maps/L_MadridCentro_GranVia",
        "city": "Madrid (Gran Via / Callao)",
        "latitude": 40.4200,
        "longitude": -3.7056,
        "height": 702.0,
    },
    {
        "map_path": "/Game/Maps/L_Marbella_PuertoBanus",
        "city": "Marbella (Puerto Banus)",
        "latitude": 36.4879,
        "longitude": -4.9522,
        "height": 49.5,
    },
    {
        "map_path": "/Game/Maps/L_Barcelona_GoticoRamblas",
        "city": "Barcelona (Las Ramblas / Gotico)",
        "latitude": 41.3809,
        "longitude": 2.1734,
        "height": 61.5,
    },
    {
        "map_path": "/Game/Maps/L_Ibiza_MarinaBotafoch",
        "city": "Ibiza (Marina Botafoch)",
        "latitude": 38.9144,
        "longitude": 1.4481,
        "height": 52.5,
    },
]


def try_set_prop(obj, prop_names: tuple, value) -> bool:
    for name in prop_names:
        try:
            obj.set_editor_property(name, value)
            return True
        except Exception:
            continue
    return False


def find_or_spawn(actor_class, label: str):
    actor_subsys = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
    for actor in actor_subsys.get_all_level_actors():
        if actor.get_actor_label() == label:
            return actor
    spawned = actor_subsys.spawn_actor_from_class(
        actor_class, unreal.Vector(0.0, 0.0, 0.0), unreal.Rotator(0.0, 0.0, 0.0)
    )
    if spawned:
        spawned.set_actor_label(label)
    return spawned


def configure_district(cfg: dict, georef_class, tileset_class, ion_token: str) -> None:
    map_path = cfg["map_path"]
    if not unreal.EditorAssetLibrary.does_asset_exist(map_path):
        unreal.log_warning(f"[VidaLoca Cesium] Map missing, skipping: {map_path}")
        return

    level_subsys = unreal.get_editor_subsystem(unreal.LevelEditorSubsystem)
    level_subsys.load_level(map_path)

    georef = find_or_spawn(georef_class, "Spain_CesiumGeoreference")
    if georef:
        lat_ok = try_set_prop(georef, ("origin_latitude", "OriginLatitude"), cfg["latitude"])
        lon_ok = try_set_prop(georef, ("origin_longitude", "OriginLongitude"), cfg["longitude"])
        h_ok = try_set_prop(georef, ("origin_height", "OriginHeight"), cfg["height"])
        if not (lat_ok and lon_ok and h_ok):
            try:
                georef.call_method(
                    "SetOriginLongitudeLatitudeHeight",
                    (unreal.Vector(cfg["longitude"], cfg["latitude"], cfg["height"]),),
                )
            except Exception as exc:
                unreal.log_warning(
                    f"[VidaLoca Cesium] Could not set origin on {map_path}: {exc}"
                )

    tileset = find_or_spawn(tileset_class, "Spain_Photorealistic_3DTiles")
    if tileset:
        try_set_prop(tileset, ("georeference", "Georeference"), georef)
        try_set_prop(
            tileset,
            ("ion_asset_id", "IonAssetID"),
            GOOGLE_PHOTOREALISTIC_3D_TILES_ASSET_ID,
        )
        try_set_prop(tileset, ("maximum_screen_space_error", "MaximumScreenSpaceError"), 8.0)
        try_set_prop(tileset, ("preload_ancestors", "PreloadAncestors"), True)
        try_set_prop(tileset, ("preload_siblings", "PreloadSiblings"), True)
        try_set_prop(tileset, ("forbid_holes", "ForbidHoles"), False)
        try_set_prop(tileset, ("show_credits_on_screen", "ShowCreditsOnScreen"), False)
        if ion_token:
            try_set_prop(tileset, ("ion_access_token", "IonAccessToken"), ion_token)
        else:
            unreal.log_warning(
                f"[VidaLoca Cesium] CESIUM_ION_TOKEN not set for {cfg['city']} — set your free Cesium ion token in the Cesium panel or env to stream Google 3D Tiles."
            )

    level_subsys.save_current_level()
    unreal.log(
        f"[VidaLoca Cesium] Configured {cfg['city']} ({cfg['latitude']}, {cfg['longitude']}, {cfg['height']}m) -> {map_path}"
    )


def main() -> None:
    georef_class = unreal.load_class(None, "/Script/CesiumRuntime.CesiumGeoreference")
    tileset_class = unreal.load_class(None, "/Script/CesiumRuntime.Cesium3DTileset")
    if not georef_class or not tileset_class:
        unreal.log_warning(
            "[VidaLoca Cesium] CesiumForUnreal plugin (CesiumRuntime) not loaded — skipping hybrid real-Spain 3D tiles setup."
        )
        return

    ion_token = os.environ.get("CESIUM_ION_TOKEN", "").strip()
    for cfg in SPAIN_DISTRICTS_GPS:
        configure_district(cfg, georef_class, tileset_class, ion_token)


if __name__ == "__main__":
    main()
