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
    try_set(settings, ("auto_exposure_min_brightness",), 0.75)
    try_set(settings, ("override_auto_exposure_max_brightness",), True)
    try_set(settings, ("auto_exposure_max_brightness",), 1.65)
    try_set(settings, ("override_auto_exposure_bias",), True)
    try_set(settings, ("auto_exposure_bias",), -0.35)
    try_set(settings, ("override_bloom_intensity",), True)
    try_set(settings, ("bloom_intensity",), 0.18)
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
        has_ppv = False
        for a in actor_subsys.get_all_level_actors():
            lbl = a.get_actor_label()
            # Tame blinding purple/neon accent lights
            if lbl in ("HeroCar_KeyLight", "HeroCar_RimNeon"):
                comp = a.get_component_by_class(unreal.PointLightComponent)
                if comp:
                    try_set(comp, ("intensity_units",), unreal.LightUnits.UNITLESS)
                    if lbl == "HeroCar_KeyLight":
                        try_set(comp, ("intensity",), 14.0)
                        try_set(comp, ("light_color",), unreal.Color(255, 214, 165, 255))
                    else:
                        try_set(comp, ("intensity",), 8.0)
                        try_set(comp, ("light_color",), unreal.Color(120, 195, 255, 255))
                    try_set(comp, ("attenuation_radius",), 1800.0)

            # Reduce purple haze fog
            fog = a.get_component_by_class(unreal.ExponentialHeightFogComponent)
            if fog:
                try_set(fog, ("fog_density",), 0.0008)
                try_set(fog, ("fog_inscattering_luminance",), unreal.LinearColor(0.08, 0.12, 0.22, 1.0))

            # Crisp Cesium 3D Tiles streaming
            if "Spain_Photorealistic_3DTiles" in lbl or "Cesium" in a.get_class().get_name():
                try_set(a, ("maximum_screen_space_error", "MaximumScreenSpaceError"), 4.0)
                try_set(a, ("preload_ancestors", "PreloadAncestors"), True)
                try_set(a, ("preload_siblings", "PreloadSiblings"), True)
                try_set(a, ("forbid_holes", "ForbidHoles"), True)
                if ion_token:
                    try_set(a, ("ion_access_token", "IonAccessToken"), ion_token)

            if isinstance(a, unreal.PostProcessVolume):
                clamp_ppv(a)
                has_ppv = True

        if not has_ppv:
            ppv = actor_subsys.spawn_actor_from_class(
                unreal.PostProcessVolume, unreal.Vector(0, 0, 200), unreal.Rotator(0, 0, 0)
            )
            if ppv:
                ppv.set_actor_label("VidaLoca_Balanced_PPV")
                clamp_ppv(ppv)

        level_subsys.save_current_level()
        unreal.log(f"[VidaLoca Polish] Balanced lighting/fog/Cesium on {mp}")


def tune_casino_map():
    level_subsys = unreal.get_editor_subsystem(unreal.LevelEditorSubsystem)
    actor_subsys = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
    if not unreal.EditorAssetLibrary.does_asset_exist(CASINO_MAP):
        return
    level_subsys.load_level(CASINO_MAP)

    for a in actor_subsys.get_all_level_actors():
        lbl = a.get_actor_label()
        comp = a.get_component_by_class(unreal.PointLightComponent)
        if comp:
            try_set(comp, ("intensity_units",), unreal.LightUnits.UNITLESS)
            if lbl.startswith("Chandelier_Light_"):
                try_set(comp, ("intensity",), 22.0)
                try_set(comp, ("attenuation_radius",), 2000.0)
                try_set(comp, ("light_color",), unreal.Color(255, 224, 168, 255))
            elif lbl.startswith("BJ_Spot_"):
                try_set(comp, ("intensity",), 11.0)
                try_set(comp, ("attenuation_radius",), 850.0)
                try_set(comp, ("light_color",), unreal.Color(255, 232, 188, 255))
            elif lbl.startswith("Slot_Glow_"):
                try_set(comp, ("intensity",), 5.5)
                try_set(comp, ("attenuation_radius",), 480.0)

        if isinstance(a, unreal.PostProcessVolume):
            settings = a.get_editor_property("settings")
            if settings:
                try_set(settings, ("override_auto_exposure_method",), True)
                try_set(settings, ("auto_exposure_method",), unreal.AutoExposureMethod.AEM_HISTOGRAM)
                try_set(settings, ("override_auto_exposure_min_brightness",), True)
                try_set(settings, ("auto_exposure_min_brightness",), 0.9)
                try_set(settings, ("override_auto_exposure_max_brightness",), True)
                try_set(settings, ("auto_exposure_max_brightness",), 1.8)
                try_set(settings, ("override_auto_exposure_bias",), True)
                try_set(settings, ("auto_exposure_bias",), -0.6)
                try_set(settings, ("override_bloom_intensity",), True)
                try_set(settings, ("bloom_intensity",), 0.16)
                try_set(a, ("settings",), settings)
            try_set(a, ("unbound", "bUnbound"), True)

    level_subsys.save_current_level()
    unreal.log(f"[VidaLoca Polish] Balanced UNITLESS luxury lighting & exposure on {CASINO_MAP}")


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
        ("WetPuddleRoughness", 0.28),
        ("DryAsphaltRoughness", 0.58),
        ("RainClearCoat", 0.22),
        ("SpecularReflectivity", 0.45),
    ):
        try:
            mel.set_material_instance_scalar_parameter_value(mi, param, float(val))
        except Exception:
            pass
    unreal.EditorAssetLibrary.save_asset(mi_path)
    unreal.log("[VidaLoca Polish] Updated MI_WetAsphalt_GranVia roughness=0.28 / clearcoat=0.22")


def main():
    tune_wet_asphalt()
    tune_city_maps()
    tune_casino_map()


if __name__ == "__main__":
    main()
