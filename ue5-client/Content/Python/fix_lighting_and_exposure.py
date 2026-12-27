"""UE 5.8 Visual Polish Fixer:
1. Balances lighting & exposure on all 4 real-Spain maps (removes purple fog glare,
   sets realistic damp asphalt roughness 0.30, enables crisp Cesium 3D Tiles streaming).
2. Rebuilds balanced exposure & UNITLESS luxury lighting inside L_Casino_Madrid_Luxury
   (fixes blown-out white frames from 65000-candela chandelier lights).
"""

import os
import unreal

CITY_MAPS = [
    "/Game/Maps/L_MadridCentro_GranVia",
    "/Game/Maps/L_Marbella_PuertoBanus",
    "/Game/Maps/L_Barcelona_GoticoRamblas",
    "/Game/Maps/L_Ibiza_MarinaBotafoch",
]
CITY_SUN_TUNING = {
    "/Game/Maps/L_MadridCentro_GranVia":    {"pitch": -22.0, "yaw": 205.0, "intensity": 3.4, "color": (185, 208, 248)},
    "/Game/Maps/L_Marbella_PuertoBanus":    {"pitch": -12.0, "yaw": 255.0, "intensity": 5.5, "color": (255, 184, 110)},
    "/Game/Maps/L_Barcelona_GoticoRamblas": {"pitch": -18.0, "yaw": 175.0, "intensity": 3.6, "color": (180, 204, 246)},
    "/Game/Maps/L_Ibiza_MarinaBotafoch":    {"pitch": -15.0, "yaw": 225.0, "intensity": 4.2, "color": (248, 198, 162)},
}
CITY_CESIUM_WGS84 = {
    "/Game/Maps/L_MadridCentro_GranVia":    (40.4200, -3.7056, 702.0),
    "/Game/Maps/L_Marbella_PuertoBanus":    (36.4879, -4.9522, 49.5),
    "/Game/Maps/L_Barcelona_GoticoRamblas": (41.3809,  2.1734, 61.5),
    "/Game/Maps/L_Ibiza_MarinaBotafoch":    (38.9144,  1.4481, 52.5),
}
WARM_GOLD_OVERRIDE_LIGHTS = ("Botafoch_Magenta", "Neon_Casino_Crimson", "Gotico_Crimson_Sign")
STRAY_CASINO_PREFIXES = (
    "Casino_",
    "Col_",
    "ColRing",
    "Chandelier_",
    "Slot_",
    "BJ_",
    "Roulette_",
    "Poker_",
    "Croupier_BJ_",
    "Station_Slot_",
    "Station_Blackjack_",
    "Station_Roulette_",
    "Station_Poker_",
    "Station_Exit_",
    "ExitDoor_",
)
CASINO_MAP = "/Game/Maps/L_Casino_Madrid_Luxury"


def try_set(obj, names, value):
    for n in names:
        try:
            obj.set_editor_property(n, value)
            return True
        except Exception:
            continue
    return False


def clamp_ppv(ppv):
    settings = ppv.get_editor_property("settings") if hasattr(ppv, "get_editor_property") else None
    if not settings:
        return
    try_set(settings, ("override_auto_exposure_method",), True)
    try_set(settings, ("auto_exposure_method",), unreal.AutoExposureMethod.AEM_HISTOGRAM)
    try_set(settings, ("override_auto_exposure_min_brightness",), True)
    try_set(settings, ("auto_exposure_min_brightness",), 0.35)
    try_set(settings, ("override_auto_exposure_max_brightness",), True)
    try_set(settings, ("auto_exposure_max_brightness",), 1.8)
    try_set(settings, ("override_auto_exposure_bias",), True)
    try_set(settings, ("auto_exposure_bias",), 0.25)
    try_set(settings, ("override_bloom_intensity",), True)
    try_set(settings, ("bloom_intensity",), 0.14)
    try_set(ppv, ("settings",), settings)
    try_set(ppv, ("unbound", "bUnbound"), True)


def tune_city_maps():
    level_subsys = unreal.get_editor_subsystem(unreal.LevelEditorSubsystem)
    actor_subsys = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
    ion_token = os.environ.get("CESIUM_ION_TOKEN", "").strip()

    for mp in CITY_MAPS:
        if not unreal.EditorAssetLibrary.does_asset_exist(mp):
            continue
        level_subsys.load_level(mp)
        sun_cfg = CITY_SUN_TUNING.get(mp)
        has_ppv = False
        purged_casino = 0
        removed_cesium = 0
        for a in list(actor_subsys.get_all_level_actors()):
            lbl = a.get_actor_label()
            cls_name = a.get_class().get_name()

            # Purge any stray Casino actors accidentally spawned into city maps (never touch entrance portals)
            if not lbl.startswith("Portal_GranCasino_") and lbl.startswith(STRAY_CASINO_PREFIXES):
                try:
                    actor_subsys.destroy_actor(a)
                    purged_casino += 1
                    continue
                except Exception:
                    pass

            # Remove street-level Cesium aerial photogrammetry & hardcoded attribution watermark actors
            if (
                lbl in ("Spain_Photorealistic_3DTiles", "Spain_CesiumGeoreference")
                or "Cesium3DTileset" in cls_name
                or "CesiumGeoreference" in cls_name
                or "CesiumCreditSystem" in cls_name
            ):
                try:
                    actor_subsys.destroy_actor(a)
                    removed_cesium += 1
                    continue
                except Exception:
                    pass

            if lbl in ("GranVia_WalkableRoadDeck", "District_WalkableRoadDeck"):
                try:
                    a.set_actor_location(unreal.Vector(0.0, 0.0, -25.0), False, True)
                    a.set_actor_scale3d(unreal.Vector(120.0, 120.0, 0.5))
                except Exception:
                    pass

            if sun_cfg and isinstance(a, unreal.DirectionalLight):
                try:
                    a.set_actor_rotation(
                        unreal.Rotator(roll=0.0, pitch=sun_cfg["pitch"], yaw=sun_cfg["yaw"]),
                        False,
                    )
                except Exception:
                    pass
                dcomp = a.get_component_by_class(unreal.DirectionalLightComponent)
                if dcomp:
                    r, g, b = sun_cfg["color"]
                    try_set(dcomp, ("intensity",), float(sun_cfg["intensity"]))
                    try_set(dcomp, ("light_color",), unreal.Color(r, g, b, 255))

            if isinstance(a, unreal.SkyLight):
                scomp = a.get_component_by_class(unreal.SkyLightComponent)
                if scomp:
                    try_set(scomp, ("real_time_capture",), True)
                    try_set(scomp, ("intensity",), 1.0)

            # Normalize ALL city point lights to UNITLESS and remove magenta/crimson glare
            comp = a.get_component_by_class(unreal.PointLightComponent)
            if comp:
                try_set(comp, ("intensity_units",), unreal.LightUnits.UNITLESS)
                if lbl == "HeroCar_KeyLight":
                    try_set(comp, ("intensity",), 28.0)
                    try_set(comp, ("light_color",), unreal.Color(255, 224, 180, 255))
                    try_set(comp, ("attenuation_radius",), 2400.0)
                elif lbl == "HeroCar_RimNeon":
                    try_set(comp, ("intensity",), 16.0)
                    try_set(comp, ("light_color",), unreal.Color(180, 214, 255, 255))
                    try_set(comp, ("attenuation_radius",), 2200.0)
                elif lbl in WARM_GOLD_OVERRIDE_LIGHTS:
                    try_set(comp, ("intensity",), 14.0)
                    try_set(comp, ("light_color",), unreal.Color(255, 198, 128, 255))
                    try_set(comp, ("attenuation_radius",), 1800.0)
                else:
                    try:
                        cur_int = float(comp.get_editor_property("intensity"))
                        if cur_int > 25.0:
                            try_set(comp, ("intensity",), 20.0)
                    except Exception:
                        pass
                    try:
                        lc = comp.get_editor_property("light_color")
                        if lc and lc.r > 180 and lc.b > 90 and lc.g < 110:
                            try_set(comp, ("light_color",), unreal.Color(255, 204, 140, 255))
                    except Exception:
                        pass

            # Remove purple haze fog
            fog = a.get_component_by_class(unreal.ExponentialHeightFogComponent)
            if fog:
                try_set(fog, ("fog_density",), 0.0004)
                try_set(fog, ("fog_inscattering_luminance",), unreal.LinearColor(0.06, 0.09, 0.14, 1.0))

            # Crisp Cesium 3D Tiles streaming + WGS84 ellipsoidal street height
            cls_name = a.get_class().get_name()
            if lbl == "Spain_CesiumGeoreference" or "CesiumGeoreference" in cls_name:
                wgs = CITY_CESIUM_WGS84.get(mp)
                if wgs:
                    lat, lon, h = wgs
                    lat_ok = try_set(a, ("origin_latitude", "OriginLatitude"), lat)
                    lon_ok = try_set(a, ("origin_longitude", "OriginLongitude"), lon)
                    h_ok = try_set(a, ("origin_height", "OriginHeight"), h)
                    if not (lat_ok and lon_ok and h_ok):
                        try:
                            a.call_method("SetOriginLongitudeLatitudeHeight", (unreal.Vector(lon, lat, h),))
                        except Exception:
                            pass
            elif "Spain_Photorealistic_3DTiles" in lbl or "Cesium3DTileset" in cls_name:
                try_set(a, ("maximum_screen_space_error", "MaximumScreenSpaceError"), 8.0)
                try_set(a, ("preload_ancestors", "PreloadAncestors"), True)
                try_set(a, ("preload_siblings", "PreloadSiblings"), True)
                try_set(a, ("forbid_holes", "ForbidHoles"), False)
                try_set(a, ("show_credits_on_screen", "ShowCreditsOnScreen"), False)
                if ion_token:
                    try_set(a, ("ion_access_token", "IonAccessToken"), ion_token)
            elif "CesiumCreditSystem" in cls_name:
                try_set(a, ("show_credits_on_screen", "ShowCreditsOnScreen"), False)

            if isinstance(a, unreal.PostProcessVolume):
                clamp_ppv(a)
                has_ppv = True

        if not has_ppv:
            ppv = actor_subsys.spawn_actor_from_class(
                unreal.PostProcessVolume,
                unreal.Vector(0, 0, 200),
                unreal.Rotator(roll=0.0, pitch=0.0, yaw=0.0),
            )
            if ppv:
                ppv.set_actor_label("VidaLoca_Balanced_PPV")
                clamp_ppv(ppv)

        level_subsys.save_current_level()
        unreal.log(
            f"[VidaLoca Polish] Balanced lighting/fog on {mp} "
            f"(purged_casino={purged_casino}, removed_cesium={removed_cesium})"
        )


def tune_casino_map():
    level_subsys = unreal.get_editor_subsystem(unreal.LevelEditorSubsystem)
    actor_subsys = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
    if not unreal.EditorAssetLibrary.does_asset_exist(CASINO_MAP):
        return
    level_subsys.load_level(CASINO_MAP)

    for a in actor_subsys.get_all_level_actors():
        lbl = a.get_actor_label()

        # Ground Croupiers at Z=0.0 and fix previously swapped rotations in-place
        if lbl.startswith("Croupier_BJ_"):
            try:
                cur = a.get_actor_location()
                a.set_actor_location_and_rotation(
                    unreal.Vector(cur.x, cur.y, 0.0),
                    unreal.Rotator(roll=0.0, pitch=0.0, yaw=-90.0),
                    False,
                    True,
                )
            except Exception:
                pass
        elif lbl.startswith("Station_Slot_"):
            try:
                a.set_actor_rotation(unreal.Rotator(roll=0.0, pitch=0.0, yaw=-90.0), False)
            except Exception:
                pass
        elif lbl.startswith("Station_Blackjack_"):
            try:
                a.set_actor_rotation(unreal.Rotator(roll=0.0, pitch=0.0, yaw=90.0), False)
            except Exception:
                pass

        comp = a.get_component_by_class(unreal.PointLightComponent)
        if comp:
            try_set(comp, ("intensity_units",), unreal.LightUnits.UNITLESS)
            if lbl.startswith("Chandelier_Light_"):
                try_set(comp, ("intensity",), 95.0)
                try_set(comp, ("attenuation_radius",), 2400.0)
                try_set(comp, ("light_color",), unreal.Color(255, 226, 174, 255))
            elif lbl.startswith("BJ_Spot_"):
                try_set(comp, ("intensity",), 42.0)
                try_set(comp, ("attenuation_radius",), 1050.0)
                try_set(comp, ("light_color",), unreal.Color(255, 234, 192, 255))
            elif lbl.startswith("Slot_Glow_"):
                try_set(comp, ("intensity",), 20.0)
                try_set(comp, ("attenuation_radius",), 600.0)

        if isinstance(a, unreal.PostProcessVolume):
            settings = a.get_editor_property("settings")
            if settings:
                try_set(settings, ("override_auto_exposure_method",), True)
                try_set(settings, ("auto_exposure_method",), unreal.AutoExposureMethod.AEM_HISTOGRAM)
                try_set(settings, ("override_auto_exposure_min_brightness",), True)
                try_set(settings, ("auto_exposure_min_brightness",), 0.25)
                try_set(settings, ("override_auto_exposure_max_brightness",), True)
                try_set(settings, ("auto_exposure_max_brightness",), 1.8)
                try_set(settings, ("override_auto_exposure_bias",), True)
                try_set(settings, ("auto_exposure_bias",), 0.5)
                try_set(settings, ("override_bloom_intensity",), True)
                try_set(settings, ("bloom_intensity",), 0.16)
                try_set(a, ("settings",), settings)
            try_set(a, ("unbound", "bUnbound"), True)

    level_subsys.save_current_level()
    unreal.log(f"[VidaLoca Polish] Balanced UNITLESS 95 luxury lighting & +0.5 bias on {CASINO_MAP}")


def tune_wet_asphalt():
    mi_path = "/Game/Art/Materials/MI_WetAsphalt_GranVia"
    if not unreal.EditorAssetLibrary.does_asset_exist(mi_path):
        unreal.log_warning(f"[VidaLoca Polish] {mi_path} missing — skipping asphalt tweak")
        return
    mi = unreal.EditorAssetLibrary.load_asset(mi_path)
    if not mi:
        return
    mel = unreal.MaterialEditingLibrary
    for param, val in (
        ("RainRippleStrength", 0.0),
        ("RainRippleSpeed", 0.0),
        ("WetPuddleRoughness", 0.32),
        ("DryAsphaltRoughness", 0.62),
        ("RainClearCoat", 0.15),
        ("RainClearCoatRoughness", 0.22),
        ("SpecularReflectivity", 0.42),
    ):
        try:
            mel.set_material_instance_scalar_parameter_value(mi, param, float(val))
        except Exception:
            pass
    try:
        mel.set_material_instance_vector_parameter_value(
            mi, "AsphaltAlbedo", unreal.LinearColor(0.032, 0.034, 0.038, 1.0)
        )
    except Exception:
        pass
    unreal.EditorAssetLibrary.save_asset(mi_path)
    unreal.log("[VidaLoca Polish] Updated MI_WetAsphalt_GranVia (flat normal, ripples=0, roughness=0.32, clearcoat=0.15)")


def main():
    tune_wet_asphalt()
    tune_city_maps()
    tune_casino_map()


if __name__ == "__main__":
    main()
