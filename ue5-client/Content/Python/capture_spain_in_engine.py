"""UE 5.8 Editor Script: Capture REAL in-engine screenshots of all 4 Spanish flagship districts.

Uses slate post-tick callbacks (NON-blocking) so Cesium3DTileset can genuinely stream
Google Photorealistic 3D Tiles (asset 2275207) on the Tesla T4 GPU before each capture.

Outputs 8 PNG files (1920x1080) to C:/VidaLoca/captures/:
  - madrid_hero.png, madrid_street.png
  - marbella_hero.png, marbella_street.png
  - barcelona_hero.png, barcelona_street.png
  - ibiza_hero.png, ibiza_street.png
"""

import os
import time
import unreal

OUTPUT_DIR = r"C:\VidaLoca\captures"
STREAM_WAIT_SECONDS = 22.0
STREAM_MIN_TICKS = 120
SETTLE_TICKS = 12
RES_X = 1920
RES_Y = 1080

SHOTS = [
    {
        "city": "madrid",
        "map_path": "/Game/Maps/L_MadridCentro_GranVia",
        "shots": [
            ("madrid_hero.png", (-6500.0, -7200.0, 4200.0), (-26.0, 46.0, 0.0)),
            ("madrid_street.png", (-2400.0, -180.0, 220.0), (-3.0, 8.0, 0.0)),
        ],
    },
    {
        "city": "marbella",
        "map_path": "/Game/Maps/L_Marbella_PuertoBanus",
        "shots": [
            ("marbella_hero.png", (-7200.0, -6800.0, 3800.0), (-24.0, 42.0, 0.0)),
            ("marbella_street.png", (-2200.0, 150.0, 210.0), (-2.0, 12.0, 0.0)),
        ],
    },
    {
        "city": "barcelona",
        "map_path": "/Game/Maps/L_Barcelona_GoticoRamblas",
        "shots": [
            ("barcelona_hero.png", (-6800.0, -7000.0, 4100.0), (-25.0, 45.0, 0.0)),
            ("barcelona_street.png", (-2000.0, -100.0, 210.0), (-2.0, 15.0, 0.0)),
        ],
    },
    {
        "city": "ibiza",
        "map_path": "/Game/Maps/L_Ibiza_MarinaBotafoch",
        "shots": [
            ("ibiza_hero.png", (-6800.0, -6800.0, 3900.0), (-24.0, 44.0, 0.0)),
            ("ibiza_street.png", (-2100.0, 100.0, 210.0), (-3.0, 18.0, 0.0)),
        ],
    },
]

_state = {
    "handle": None,
    "city_idx": 0,
    "shot_idx": 0,
    "phase": "load_map",
    "phase_start": 0.0,
    "phase_ticks": 0,
    "tileset": None,
    "captured": [],
}


def find_cesium_tileset():
    actor_subsys = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
    for actor in actor_subsys.get_all_level_actors():
        if actor.get_actor_label() == "Spain_Photorealistic_3DTiles":
            return actor
    return None


def set_camera(loc_tuple, rot_tuple):
    ue_subsys = unreal.get_editor_subsystem(unreal.UnrealEditorSubsystem)
    ue_subsys.set_level_viewport_camera_info(
        unreal.Vector(*loc_tuple),
        unreal.Rotator(*rot_tuple),
    )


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


def on_tick(delta_time: float):
    st = _state
    st["phase_ticks"] += 1
    now = time.monotonic()

    if st["city_idx"] >= len(SHOTS):
        unreal.log(f"[VidaLoca Capture] Finished all captures: {st['captured']}")
        if st["handle"] is not None:
            unreal.unregister_slate_post_tick_callback(st["handle"])
            st["handle"] = None
        unreal.SystemLibrary.quit_editor()
        return

    city_cfg = SHOTS[st["city_idx"]]
    shot_name, cam_loc, cam_rot = city_cfg["shots"][st["shot_idx"]]

    if st["phase"] == "load_map":
        map_path = city_cfg["map_path"]
        if not unreal.EditorAssetLibrary.does_asset_exist(map_path):
            unreal.log_error(f"[VidaLoca Capture] Map missing: {map_path}")
            st["city_idx"] += 1
            st["shot_idx"] = 0
            st["phase_ticks"] = 0
            return

        level_subsys = unreal.get_editor_subsystem(unreal.LevelEditorSubsystem)
        unreal.log(f"[VidaLoca Capture] Loading map {map_path}...")
        level_subsys.load_level(map_path)
        st["tileset"] = find_cesium_tileset()
        has_token = False
        if st["tileset"]:
            for prop in ("ion_access_token", "IonAccessToken"):
                try:
                    val = st["tileset"].get_editor_property(prop)
                    has_token = bool(val and len(str(val)) > 20)
                    break
                except Exception:
                    continue
        unreal.log(
            f"[VidaLoca Capture] {city_cfg['city']} tileset={bool(st['tileset'])} has_ion_token={has_token}"
        )
        set_camera(cam_loc, cam_rot)
        st["phase"] = "wait_stream"
        st["phase_start"] = now
        st["phase_ticks"] = 0
        return

    if st["phase"] == "wait_stream":
        set_camera(cam_loc, cam_rot)
        elapsed = now - st["phase_start"]
        if st["phase_ticks"] % 30 == 0:
            prog = get_tileset_progress(st["tileset"])
            unreal.log(
                f"[VidaLoca Capture] Streaming {shot_name}: t={elapsed:.1f}s ticks={st['phase_ticks']} progress={prog}"
            )
        prog = get_tileset_progress(st["tileset"])
        done_by_progress = prog is not None and prog >= 99.5 and st["phase_ticks"] >= 45
        done_by_time = elapsed >= STREAM_WAIT_SECONDS and st["phase_ticks"] >= STREAM_MIN_TICKS
        if done_by_progress or done_by_time:
            st["phase"] = "capture"
            st["phase_ticks"] = 0
        return

    if st["phase"] == "capture":
        out_path = os.path.join(OUTPUT_DIR, shot_name)
        unreal.log(f"[VidaLoca Capture] Taking screenshot {out_path} ({RES_X}x{RES_Y})...")
        unreal.AutomationLibrary.take_high_res_screenshot(RES_X, RES_Y, out_path)
        st["captured"].append(out_path)
        st["phase"] = "settle"
        st["phase_ticks"] = 0
        return

    if st["phase"] == "settle":
        if st["phase_ticks"] < SETTLE_TICKS:
            return
        st["shot_idx"] += 1
        if st["shot_idx"] >= len(city_cfg["shots"]):
            st["city_idx"] += 1
            st["shot_idx"] = 0
            st["phase"] = "load_map"
        else:
            next_name, next_loc, next_rot = city_cfg["shots"][st["shot_idx"]]
            set_camera(next_loc, next_rot)
            unreal.log(f"[VidaLoca Capture] Positioning next shot {next_name}...")
            st["phase"] = "wait_stream"
            st["phase_start"] = now
        st["phase_ticks"] = 0


def main():
    os.makedirs(OUTPUT_DIR, exist_ok=True)
    unreal.log(f"[VidaLoca Capture] Starting UE 5.8 real-Spain capture to {OUTPUT_DIR}")
    _state["handle"] = unreal.register_slate_post_tick_callback(on_tick)


if __name__ == "__main__":
    main()
