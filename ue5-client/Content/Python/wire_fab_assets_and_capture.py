"""UE 5.8 LIVE Editor Script: Auto-wire Fab Vehicles & MetaHumans into all 4 real-Spain
districts and capture REAL 1080p screenshots + 360 smooth cinematic trailer frames.

Run inside the LIVE Unreal Editor 5.8 Output Log (Python):
    py Content/Python/wire_fab_assets_and_capture.py

Because it runs inside an active editor session, `register_slate_post_tick_callback`
stays alive so Cesium3DTileset can genuinely stream Google Photorealistic 3D Tiles
(asset 2275207) on the Tesla T4 GPU before each capture!
"""

import json
import os
import time
import unreal

CAPTURES_DIR = r"C:\VidaLoca\captures"
FRAMES_DIR = r"C:\VidaLoca\trailer_frames"
DONE_MARKER = os.path.join(CAPTURES_DIR, "CAPTURE_DONE.txt")

STREAM_WAIT_SECONDS = 22.0
STREAM_MIN_TICKS = 90
SETTLE_TICKS = 8
FRAMES_PER_CITY = 90
RES_X = 1920
RES_Y = 1080

VEHICLE_KEYWORDS = (
    "citysamplevehicle",
    "sportscar",
    "sportscoupe",
    "policecruiser",
    "police",
    "vehicle",
    "supercar",
    "coupe",
    "sedan",
    "bp_veh",
    "bp_car",
)
VEHICLE_EXCLUDE = ("anim", "wheel", "chaos", "controller", "component", "hud", "ui", "data", "widget", "sound")

CHARACTER_KEYWORDS = (
    "metahuman",
    "bp_mh",
    "citysamplecrowd",
    "crowd",
    "bp_character",
    "character",
)
CHARACTER_EXCLUDE = ("anim", "abp", "controller", "component", "hud", "ui", "data", "widget", "vidaloca", "npc")

DISTRICTS = [
    {
        "city": "madrid",
        "map_path": "/Game/Maps/L_MadridCentro_GranVia",
        "hero_cam": ((-7800.0, -8200.0, 4800.0), (-26.0, 46.0, 0.0)),
        "street_cam": ((-1850.0, -240.0, 210.0), (-4.0, 10.0, 0.0)),
        "fly_start": ((-9200.0, -6800.0, 4200.0), (-22.0, 36.0, 0.0)),
        "fly_end": ((-2600.0, -1800.0, 950.0), (-12.0, 28.0, 0.0)),
    },
    {
        "city": "marbella",
        "map_path": "/Game/Maps/L_Marbella_PuertoBanus",
        "hero_cam": ((-7600.0, -7200.0, 4000.0), (-24.0, 42.0, 0.0)),
        "street_cam": ((-1800.0, 210.0, 200.0), (-3.0, 12.0, 0.0)),
        "fly_start": ((-8800.0, -6200.0, 3800.0), (-21.0, 34.0, 0.0)),
        "fly_end": ((-2400.0, -1600.0, 900.0), (-11.0, 26.0, 0.0)),
    },
    {
        "city": "barcelona",
        "map_path": "/Game/Maps/L_Barcelona_GoticoRamblas",
        "hero_cam": ((-7400.0, -7500.0, 4400.0), (-25.0, 45.0, 0.0)),
        "street_cam": ((-1750.0, -180.0, 205.0), (-3.0, 14.0, 0.0)),
        "fly_start": ((-8600.0, -6400.0, 4100.0), (-22.0, 35.0, 0.0)),
        "fly_end": ((-2200.0, -1400.0, 920.0), (-11.0, 25.0, 0.0)),
    },
    {
        "city": "ibiza",
        "map_path": "/Game/Maps/L_Ibiza_MarinaBotafoch",
        "hero_cam": ((-7300.0, -7100.0, 4100.0), (-24.0, 44.0, 0.0)),
        "street_cam": ((-1800.0, 180.0, 205.0), (-4.0, 16.0, 0.0)),
        "fly_start": ((-8500.0, -6000.0, 3900.0), (-21.0, 35.0, 0.0)),
        "fly_end": ((-2300.0, -1500.0, 900.0), (-11.0, 27.0, 0.0)),
    },
]

_state = {
    "handle": None,
    "city_idx": 0,
    "phase": "load_map",
    "phase_start": 0.0,
    "phase_ticks": 0,
    "frame_idx": 0,
    "tileset": None,
    "captured_shots": [],
    "captured_frames": 0,
    "found_vehicles": [],
    "found_characters": [],
}


def try_set_prop(obj, names: tuple, value) -> bool:
    for name in names:
        try:
            obj.set_editor_property(name, value)
            return True
        except Exception:
            continue
    return False


def lerp_tuple(a: tuple, b: tuple, t: float) -> tuple:
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))


def set_camera(loc_tuple: tuple, rot_tuple: tuple) -> None:
    ue_subsys = unreal.get_editor_subsystem(unreal.UnrealEditorSubsystem)
    ue_subsys.set_level_viewport_camera_info(
        unreal.Vector(*loc_tuple),
        unreal.Rotator(*rot_tuple),
    )


def discover_fab_blueprints() -> tuple:
    """Scan /Game/ for imported Fab vehicle & MetaHuman/character Blueprint assets."""
    reg = unreal.AssetRegistryHelpers.get_asset_registry()
    all_assets = reg.get_assets_by_path("/Game", recursive=True)

    vehicles = []
    characters = []
    for ad in all_assets:
        cls_name = str(ad.asset_class_path.asset_name) if hasattr(ad, "asset_class_path") else ""
        if cls_name != "Blueprint":
            continue
        pkg = str(ad.package_name)
        name = str(ad.asset_name)
        lower = f"{pkg}/{name}".lower()

        if any(k in lower for k in VEHICLE_KEYWORDS) and not any(x in name.lower() for x in VEHICLE_EXCLUDE):
            vehicles.append(pkg)
        elif any(k in lower for k in CHARACTER_KEYWORDS) and not any(x in name.lower() for x in CHARACTER_EXCLUDE):
            characters.append(pkg)

    vehicles = sorted(set(vehicles))
    characters = sorted(set(characters))
    unreal.log(f"[VidaLoca Fab] Discovered {len(vehicles)} vehicle BPs, {len(characters)} character/MetaHuman BPs")
    if vehicles:
        unreal.log(f"[VidaLoca Fab] Vehicles sample: {vehicles[:6]}")
    if characters:
        unreal.log(f"[VidaLoca Fab] Characters sample: {characters[:6]}")
    return vehicles, characters


def load_bp_generated_class(pkg_path: str):
    asset = unreal.EditorAssetLibrary.load_asset(pkg_path)
    if not asset:
        return None
    try:
        return asset.generated_class()
    except Exception:
        return None


def spawn_hero_actor_if_missing(bp_class, label: str, loc: tuple, rot: tuple):
    actor_subsys = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
    for actor in actor_subsys.get_all_level_actors():
        if actor.get_actor_label() == label:
            return actor
    try:
        spawned = actor_subsys.spawn_actor_from_class(
            bp_class, unreal.Vector(*loc), unreal.Rotator(*rot)
        )
        if spawned:
            spawned.set_actor_label(label)
        return spawned
    except Exception as exc:
        unreal.log_warning(f"[VidaLoca Fab] Could not spawn {label}: {exc}")
        return None


def wire_district_fab_and_cesium(cfg: dict, vehicle_bps: list, char_bps: list) -> None:
    map_path = cfg["map_path"]
    level_subsys = unreal.get_editor_subsystem(unreal.LevelEditorSubsystem)
    level_subsys.load_level(map_path)

    # Disable World Bounds Checks for Cesium compatibility
    world = unreal.get_editor_subsystem(unreal.UnrealEditorSubsystem).get_editor_world()
    if world:
        ws = world.get_world_settings()
        if ws:
            try_set_prop(ws, ("enable_world_bounds_checks", "bEnableWorldBoundsChecks"), False)

    # Tune Cesium tileset sharpness
    actor_subsys = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
    for actor in actor_subsys.get_all_level_actors():
        if actor.get_actor_label() == "Spain_Photorealistic_3DTiles":
            try_set_prop(actor, ("maximum_screen_space_error", "MaximumScreenSpaceError"), 8.0)

    # Place up to 2 hero Fab vehicles + 1 MetaHuman/Character on wet asphalt deck
    placements = [
        ("Fab_HeroVehicle_1", (-550.0, -180.0, 115.0), (0.0, 12.0, 0.0)),
        ("Fab_HeroVehicle_2", (420.0, 260.0, 115.0), (0.0, -165.0, 0.0)),
    ]
    for i, (label, loc, rot) in enumerate(placements):
        if not vehicle_bps:
            break
        bp_path = vehicle_bps[i % len(vehicle_bps)]
        bp_cls = load_bp_generated_class(bp_path)
        if bp_cls:
            spawn_hero_actor_if_missing(bp_cls, label, loc, rot)

    if char_bps:
        mh_cls = load_bp_generated_class(char_bps[0])
        if mh_cls:
            spawn_hero_actor_if_missing(
                mh_cls, "Fab_HeroCharacter_1", (-900.0, -240.0, 115.0), (0.0, 8.0, 0.0)
            )

    level_subsys.save_current_level()
    unreal.log(f"[VidaLoca Fab] Wired & saved {map_path}")


def find_cesium_tileset():
    actor_subsys = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
    for actor in actor_subsys.get_all_level_actors():
        if actor.get_actor_label() == "Spain_Photorealistic_3DTiles":
            return actor
    return None


def get_tileset_progress(tileset):
    if not tileset:
        return None
    for method in ("compute_load_progress", "get_load_progress"):
        fn = getattr(tileset, method, None)
        if callable(fn):
            try:
                return float(fn())
            except Exception:
                pass
    return None


def finish_capture():
    st = _state
    if st["handle"] is not None:
        unreal.unregister_slate_post_tick_callback(st["handle"])
        st["handle"] = None

    summary = {
        "completed": True,
        "found_vehicles": st["found_vehicles"],
        "found_characters": st["found_characters"],
        "captured_shots": st["captured_shots"],
        "captured_frames": st["captured_frames"],
    }
    with open(DONE_MARKER, "w", encoding="utf-8") as fh:
        json.dump(summary, fh, indent=2)
    unreal.log(f"[VidaLoca Capture] ALL DONE -> {DONE_MARKER} ({st['captured_shots']} shots, {st['captured_frames']} frames)")


def on_tick(delta_time: float):
    st = _state
    st["phase_ticks"] += 1
    now = time.monotonic()

    if st["city_idx"] >= len(DISTRICTS):
        finish_capture()
        return

    cfg = DISTRICTS[st["city_idx"]]
    city = cfg["city"]

    if st["phase"] == "load_map":
        level_subsys = unreal.get_editor_subsystem(unreal.LevelEditorSubsystem)
        unreal.log(f"[VidaLoca Capture] Loading {cfg['map_path']}...")
        level_subsys.load_level(cfg["map_path"])
        st["tileset"] = find_cesium_tileset()
        set_camera(*cfg["hero_cam"])
        st["phase"] = "wait_hero"
        st["phase_start"] = now
        st["phase_ticks"] = 0
        return

    if st["phase"] == "wait_hero":
        set_camera(*cfg["hero_cam"])
        elapsed = now - st["phase_start"]
        prog = get_tileset_progress(st["tileset"])
        if st["phase_ticks"] % 30 == 0:
            unreal.log(f"[VidaLoca Capture] Streaming {city} hero: t={elapsed:.1f}s prog={prog}")
        if (prog is not None and prog >= 99.0 and st["phase_ticks"] >= 45) or (
            elapsed >= STREAM_WAIT_SECONDS and st["phase_ticks"] >= STREAM_MIN_TICKS
        ):
            out = os.path.join(CAPTURES_DIR, f"{city}_hero.png")
            unreal.AutomationLibrary.take_high_res_screenshot(RES_X, RES_Y, out)
            st["captured_shots"].append(out)
            st["phase"] = "settle_hero"
            st["phase_ticks"] = 0
        return

    if st["phase"] == "settle_hero":
        if st["phase_ticks"] >= SETTLE_TICKS:
            set_camera(*cfg["street_cam"])
            st["phase"] = "wait_street"
            st["phase_start"] = now
            st["phase_ticks"] = 0
        return

    if st["phase"] == "wait_street":
        set_camera(*cfg["street_cam"])
        elapsed = now - st["phase_start"]
        prog = get_tileset_progress(st["tileset"])
        if (prog is not None and prog >= 99.0 and st["phase_ticks"] >= 35) or (
            elapsed >= 12.0 and st["phase_ticks"] >= 60
        ):
            out = os.path.join(CAPTURES_DIR, f"{city}_street.png")
            unreal.AutomationLibrary.take_high_res_screenshot(RES_X, RES_Y, out)
            st["captured_shots"].append(out)
            st["phase"] = "settle_street"
            st["phase_ticks"] = 0
        return

    if st["phase"] == "settle_street":
        if st["phase_ticks"] >= SETTLE_TICKS:
            st["frame_idx"] = 0
            st["phase"] = "trailer_frame"
            st["phase_ticks"] = 0
        return

    if st["phase"] == "trailer_frame":
        if st["phase_ticks"] % 3 != 1:
            return
        if st["frame_idx"] >= FRAMES_PER_CITY:
            st["city_idx"] += 1
            st["phase"] = "load_map"
            st["phase_ticks"] = 0
            return
        t = st["frame_idx"] / max(1, FRAMES_PER_CITY - 1)
        loc = lerp_tuple(cfg["fly_start"][0], cfg["fly_end"][0], t)
        rot = lerp_tuple(cfg["fly_start"][1], cfg["fly_end"][1], t)
        set_camera(loc, rot)
        out = os.path.join(FRAMES_DIR, f"{city}_{st['frame_idx'] + 1:04d}.png")
        unreal.AutomationLibrary.take_high_res_screenshot(RES_X, RES_Y, out)
        st["frame_idx"] += 1
        st["captured_frames"] += 1


def main() -> None:
    os.makedirs(CAPTURES_DIR, exist_ok=True)
    os.makedirs(FRAMES_DIR, exist_ok=True)
    if os.path.exists(DONE_MARKER):
        os.remove(DONE_MARKER)

    # Phase A: discover & wire Fab vehicles + MetaHumans into all 4 real-Spain maps
    vehicles, characters = discover_fab_blueprints()
    _state["found_vehicles"] = vehicles
    _state["found_characters"] = characters
    for cfg in DISTRICTS:
        if unreal.EditorAssetLibrary.does_asset_exist(cfg["map_path"]):
            wire_district_fab_and_cesium(cfg, vehicles, characters)

    # Phase B: non-blocking slate post-tick capture of 8 PNGs + 360 trailer frames
    unreal.log("[VidaLoca Capture] Starting live UE 5.8 + Cesium capture pipeline...")
    _state["handle"] = unreal.register_slate_post_tick_callback(on_tick)


if __name__ == "__main__":
    main()
