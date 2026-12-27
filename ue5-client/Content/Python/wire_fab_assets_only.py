"""UE 5.8 Offline Editor Script: Wire Matrix Awakens Vehicles + MetaHuman Crowd into
all 4 real-Spain Cesium flagship maps cleanly via UnrealEditor-Cmd.exe (zero Slate re-entry).
"""

import os
import unreal

PRIORITY_VEHICLE_BPS = [
    "/Game/CitySampleVehicles/vehicle07_Car/BP_vehicle07_Car",
    "/Game/CitySampleVehicles/vehicle12_Car/BP_vehicle12_Car",
    "/Game/CitySampleVehicles/vehicle13_Car/BP_vehicle13_Car",
    "/Game/CitySampleVehicles/vehicle06_Car/BP_vehicle06_Car",
    "/Game/CitySampleVehicles/vehicle05_Car/BP_vehicle05_Car",
    "/Game/CitySampleVehicles/vehicle02_Car/BP_vehicle02_Car",
    "/Game/CitySampleVehicles/vehicle03_Car/BP_vehicle03_Car",
]

PRIORITY_CHARACTER_BPS = [
    "/Game/CitySampleCrowd/Blueprints/BP_CrowdCharacter",
]

MAPS = [
    "/Game/Maps/L_MadridCentro_GranVia",
    "/Game/Maps/L_Marbella_PuertoBanus",
    "/Game/Maps/L_Barcelona_GoticoRamblas",
    "/Game/Maps/L_Ibiza_MarinaBotafoch",
]


def try_set_prop(obj, names: tuple, value) -> bool:
    for name in names:
        try:
            obj.set_editor_property(name, value)
            return True
        except Exception:
            continue
    return False


def load_bp_class(pkg_path: str):
    if not unreal.EditorAssetLibrary.does_asset_exist(pkg_path):
        return None
    try:
        asset = unreal.EditorAssetLibrary.load_asset(pkg_path)
        return asset.generated_class() if asset else None
    except Exception as exc:
        unreal.log_warning(f"[VidaLoca Wire] Failed to load {pkg_path}: {exc}")
        return None


def spawn_or_update(actor_subsys, actor_cls, label: str, loc: tuple, rot_obj: unreal.Rotator):
    vec = unreal.Vector(*loc)
    for existing in actor_subsys.get_all_level_actors():
        if existing.get_actor_label() == label:
            try:
                existing.set_actor_location_and_rotation(vec, rot_obj, False, True)
            except Exception:
                try:
                    existing.set_actor_location(vec, False, True)
                except Exception:
                    pass
                try:
                    existing.set_actor_rotation(rot_obj, False)
                except Exception:
                    pass
            return existing
    try:
        spawned = actor_subsys.spawn_actor_from_class(actor_cls, vec, rot_obj)
        if spawned:
            spawned.set_actor_label(label)
        return spawned
    except Exception as exc:
        unreal.log_warning(f"[VidaLoca Wire] Spawn failed for {label}: {exc}")
        return None


CITY_STAGING = {
    "/Game/Maps/L_MadridCentro_GranVia": {
        "cars": [
            ("Fab_HeroVehicle_1", 0, (-450.0, -180.0, 4.0), 14.0),
            ("Fab_HeroVehicle_2", 1, (320.0, 190.0, 4.0), -164.0),
            ("Fab_HeroVehicle_3", 2, (-1150.0, 260.0, 4.0), 8.0),
        ],
        "chars": [
            ("Fab_HeroCharacter_1", (-820.0, -240.0, 0.0), 18.0),
            ("Fab_HeroCharacter_2", (-180.0, 170.0, 0.0), -152.0),
        ],
        "lights": [
            ("HeroCar_KeyLight", (-650.0, -480.0, 420.0), (255, 218, 168), 30.0, 2400.0),
            ("HeroCar_RimNeon", (520.0, 420.0, 360.0), (165, 208, 255), 16.0, 2200.0),
        ],
    },
    "/Game/Maps/L_Marbella_PuertoBanus": {
        "cars": [
            ("Fab_HeroVehicle_1", 3, (-520.0, -220.0, 4.0), 38.0),
            ("Fab_HeroVehicle_2", 4, (120.0, -140.0, 4.0), 28.0),
            ("Fab_HeroVehicle_3", 0, (720.0, -60.0, 4.0), 18.0),
        ],
        "chars": [
            ("Fab_HeroCharacter_1", (-240.0, 220.0, 0.0), -65.0),
            ("Fab_HeroCharacter_2", (420.0, 210.0, 0.0), -120.0),
        ],
        "lights": [
            ("HeroCar_KeyLight", (-480.0, -560.0, 440.0), (255, 208, 145), 32.0, 2600.0),
            ("HeroCar_RimNeon", (640.0, 380.0, 380.0), (255, 228, 188), 18.0, 2200.0),
        ],
    },
    "/Game/Maps/L_Barcelona_GoticoRamblas": {
        "cars": [
            ("Fab_HeroVehicle_1", 5, (-720.0, -90.0, 4.0), 4.0),
            ("Fab_HeroVehicle_2", 2, (-120.0, 110.0, 4.0), -12.0),
            ("Fab_HeroVehicle_3", 6, (560.0, -140.0, 4.0), 174.0),
        ],
        "chars": [
            ("Fab_HeroCharacter_1", (-420.0, 260.0, 0.0), -40.0),
            ("Fab_HeroCharacter_2", (240.0, -280.0, 0.0), 135.0),
        ],
        "lights": [
            ("HeroCar_KeyLight", (-540.0, -420.0, 420.0), (255, 205, 148), 28.0, 2400.0),
            ("HeroCar_RimNeon", (440.0, 360.0, 360.0), (168, 212, 255), 16.0, 2200.0),
        ],
    },
    "/Game/Maps/L_Ibiza_MarinaBotafoch": {
        "cars": [
            ("Fab_HeroVehicle_1", 1, (480.0, -240.0, 4.0), 145.0),
            ("Fab_HeroVehicle_2", 6, (-260.0, 160.0, 4.0), -32.0),
            ("Fab_HeroVehicle_3", 3, (-920.0, -180.0, 4.0), 22.0),
        ],
        "chars": [
            ("Fab_HeroCharacter_1", (140.0, 240.0, 0.0), -110.0),
            ("Fab_HeroCharacter_2", (-580.0, 210.0, 0.0), -45.0),
        ],
        "lights": [
            ("HeroCar_KeyLight", (420.0, -540.0, 440.0), (255, 216, 174), 30.0, 2500.0),
            ("HeroCar_RimNeon", (-640.0, 420.0, 380.0), (160, 222, 255), 18.0, 2300.0),
        ],
    },
}


def spawn_or_replace_class(actor_subsys, actor_cls, label: str, loc: tuple, rot_obj: unreal.Rotator):
    vec = unreal.Vector(*loc)
    for existing in actor_subsys.get_all_level_actors():
        if existing.get_actor_label() == label:
            if existing.get_class() == actor_cls:
                try:
                    existing.set_actor_location_and_rotation(vec, rot_obj, False, True)
                except Exception:
                    try:
                        existing.set_actor_location(vec, False, True)
                    except Exception:
                        pass
                    try:
                        existing.set_actor_rotation(rot_obj, False)
                    except Exception:
                        pass
                return existing
            try:
                actor_subsys.destroy_actor(existing)
            except Exception:
                pass
            break
    try:
        spawned = actor_subsys.spawn_actor_from_class(actor_cls, vec, rot_obj)
        if spawned:
            spawned.set_actor_label(label)
        return spawned
    except Exception as exc:
        unreal.log_warning(f"[VidaLoca Wire] Spawn failed for {label}: {exc}")
        return None


def main() -> None:
    vehicle_classes = []
    for p in PRIORITY_VEHICLE_BPS:
        cls = load_bp_class(p)
        if cls:
            vehicle_classes.append((p, cls))
    char_cls = None
    for p in PRIORITY_CHARACTER_BPS:
        c = load_bp_class(p)
        if c:
            char_cls = (p, c)
            break

    unreal.log(f"[VidaLoca Wire] Loaded {len(vehicle_classes)} vehicle classes, char={bool(char_cls)}")

    ion_token = os.environ.get("CESIUM_ION_TOKEN", "").strip()
    level_subsys = unreal.get_editor_subsystem(unreal.LevelEditorSubsystem)
    actor_subsys = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
    ue_subsys = unreal.get_editor_subsystem(unreal.UnrealEditorSubsystem)

    for map_path in MAPS:
        if not unreal.EditorAssetLibrary.does_asset_exist(map_path):
            unreal.log_warning(f"[VidaLoca Wire] Map missing: {map_path}")
            continue
        level_subsys.load_level(map_path)
        placed = 0
        staging = CITY_STAGING.get(map_path, CITY_STAGING[MAPS[0]])

        try:
            world = ue_subsys.get_editor_world()
            if world:
                ws = world.get_world_settings()
                if ws:
                    try_set_prop(ws, ("enable_world_bounds_checks", "bEnableWorldBoundsChecks"), False)
        except Exception:
            pass

        for actor in actor_subsys.get_all_level_actors():
            lbl = actor.get_actor_label()
            if lbl == "Spain_Photorealistic_3DTiles":
                try_set_prop(actor, ("maximum_screen_space_error", "MaximumScreenSpaceError"), 8.0)
                try_set_prop(actor, ("forbid_holes", "ForbidHoles"), False)
                if ion_token:
                    try_set_prop(actor, ("ion_access_token", "IonAccessToken"), ion_token)
            elif lbl in ("GranVia_WalkableRoadDeck", "District_WalkableRoadDeck"):
                try:
                    actor.set_actor_location(unreal.Vector(0.0, 0.0, -12.5), False, True)
                    actor.set_actor_scale3d(unreal.Vector(44.0, 16.0, 0.25))
                except Exception:
                    pass

        for label, v_idx, loc, yaw_deg in staging["cars"]:
            if not vehicle_classes:
                break
            _, vcls = vehicle_classes[v_idx % len(vehicle_classes)]
            rot_obj = unreal.Rotator(roll=0.0, pitch=0.0, yaw=yaw_deg)
            if spawn_or_replace_class(actor_subsys, vcls, label, loc, rot_obj):
                placed += 1

        if char_cls:
            _, ccls = char_cls
            for label, loc, yaw_deg in staging["chars"]:
                rot_obj = unreal.Rotator(roll=0.0, pitch=0.0, yaw=yaw_deg)
                if spawn_or_update(actor_subsys, ccls, label, loc, rot_obj):
                    placed += 1

        for llabel, lloc, lrgb, lint, lrad in staging["lights"]:
            la = spawn_or_update(
                actor_subsys,
                unreal.PointLight,
                llabel,
                lloc,
                unreal.Rotator(roll=0.0, pitch=0.0, yaw=0.0),
            )
            if la:
                comp = la.get_component_by_class(unreal.PointLightComponent)
                if comp:
                    try_set_prop(comp, ("intensity_units",), unreal.LightUnits.UNITLESS)
                    try_set_prop(comp, ("intensity",), lint)
                    try_set_prop(comp, ("attenuation_radius",), lrad)
                    try_set_prop(comp, ("light_color",), unreal.Color(lrgb[0], lrgb[1], lrgb[2], 255))
                placed += 1

        level_subsys.save_current_level()
        unreal.log(f"[VidaLoca Wire] Saved {map_path} (placed={placed})")


if __name__ == "__main__":
    main()
