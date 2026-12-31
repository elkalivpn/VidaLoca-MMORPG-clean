"""Single-map, zero-reentry capture hook for Unreal Editor 5.8.

Only activates when C:\\VidaLoca\\CAPTURE_CURRENT_CITY.txt exists (JSON config).
NEVER calls load_level() inside a Slate tick callback — operates strictly on the
map already passed on the UnrealEditor.exe command line.
"""

import json
import os
import time
import traceback
import unreal

CONFIG_PATH = r"C:\VidaLoca\CAPTURE_CURRENT_CITY.txt"
CAPTURES_DIR = r"C:\VidaLoca\captures"
FRAMES_DIR = r"C:\VidaLoca\trailer_frames"

WARMUP_TICKS = 40
STREAM_WAIT_SECONDS = 20.0
STREAM_MIN_TICKS = 80
SETTLE_TICKS = 6
QUIT_DELAY_TICKS = 25
RES_X = 1920
RES_Y = 1080

_st = {
    "handle": None,
    "cfg": None,
    "phase": "warmup",
    "phase_start": 0.0,
    "ticks": 0,
    "frame_idx": 0,
    "tileset": None,
    "shots": [],
    "done_written": False,
}


def _lerp3(a, b, t):
    return (
        a[0] + (b[0] - a[0]) * t,
        a[1] + (b[1] - a[1]) * t,
        a[2] + (b[2] - a[2]) * t,
    )


def _set_cam(loc, rot):
    ue = unreal.get_editor_subsystem(unreal.UnrealEditorSubsystem)
    ue.set_level_viewport_camera_info(unreal.Vector(*loc), unreal.Rotator(*rot))


def _find_tileset():
    sub = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
    for actor in sub.get_all_level_actors():
        if actor.get_actor_label() == "Spain_Photorealistic_3DTiles":
            return actor
    return None


def _tileset_progress(ts):
    if not ts:
        return None
    for m in ("compute_load_progress", "get_load_progress"):
        fn = getattr(ts, m, None)
        if callable(fn):
            try:
                return float(fn())
            except Exception:
                pass
    return None


def _finish():
    cfg = _st["cfg"]
    city = cfg["city"]
    if not _st["done_written"]:
        done_path = os.path.join(CAPTURES_DIR, f"{city}_DONE.txt")
        with open(done_path, "w", encoding="utf-8") as fh:
            json.dump(
                {
                    "city": city,
                    "shots": _st["shots"],
                    "frames": _st["frame_idx"],
                },
                fh,
                indent=2,
            )
        _st["done_written"] = True
        _st["ticks"] = 0
        unreal.log(f"[VidaLoca CityCap] DONE {city}: {len(_st['shots'])} shots, {_st['frame_idx']} frames")

    if _st["ticks"] < QUIT_DELAY_TICKS:
        return
    if _st["handle"] is not None:
        unreal.unregister_slate_post_tick_callback(_st["handle"])
        _st["handle"] = None
    unreal.SystemLibrary.quit_editor()


def _on_tick(delta_time: float):
    try:
        _st["ticks"] += 1
        now = time.monotonic()
        cfg = _st["cfg"]
        city = cfg["city"]

        if _st["phase"] == "warmup":
            if _st["ticks"] >= WARMUP_TICKS:
                _st["tileset"] = _find_tileset()
                _set_cam(cfg["hero_cam"][0], cfg["hero_cam"][1])
                _st["phase"] = "wait_hero"
                _st["phase_start"] = now
                _st["ticks"] = 0
                unreal.log(f"[VidaLoca CityCap] Warmup done for {city}, tileset={bool(_st['tileset'])}")
            return

        if _st["phase"] == "wait_hero":
            _set_cam(cfg["hero_cam"][0], cfg["hero_cam"][1])
            prog = _tileset_progress(_st["tileset"])
            elapsed = now - _st["phase_start"]
            if _st["ticks"] % 30 == 0:
                unreal.log(f"[VidaLoca CityCap] {city} hero stream t={elapsed:.1f}s prog={prog}")
            if (prog is not None and prog >= 99.0 and _st["ticks"] >= 40) or (
                elapsed >= STREAM_WAIT_SECONDS and _st["ticks"] >= STREAM_MIN_TICKS
            ):
                out = os.path.join(CAPTURES_DIR, f"{city}_hero.png")
                unreal.AutomationLibrary.take_high_res_screenshot(RES_X, RES_Y, out)
                _st["shots"].append(out)
                _st["phase"] = "settle_hero"
                _st["ticks"] = 0
            return

        if _st["phase"] == "settle_hero":
            if _st["ticks"] >= SETTLE_TICKS:
                _set_cam(cfg["street_cam"][0], cfg["street_cam"][1])
                _st["phase"] = "wait_street"
                _st["phase_start"] = now
                _st["ticks"] = 0
            return

        if _st["phase"] == "wait_street":
            _set_cam(cfg["street_cam"][0], cfg["street_cam"][1])
            prog = _tileset_progress(_st["tileset"])
            elapsed = now - _st["phase_start"]
            if (prog is not None and prog >= 99.0 and _st["ticks"] >= 30) or (
                elapsed >= 12.0 and _st["ticks"] >= 50
            ):
                out = os.path.join(CAPTURES_DIR, f"{city}_street.png")
                unreal.AutomationLibrary.take_high_res_screenshot(RES_X, RES_Y, out)
                _st["shots"].append(out)
                _st["phase"] = "settle_street"
                _st["ticks"] = 0
            return

        if _st["phase"] == "settle_street":
            if _st["ticks"] >= SETTLE_TICKS:
                _st["phase"] = "frames"
                _st["ticks"] = 0
            return

        if _st["phase"] == "frames":
            if _st["ticks"] % 2 != 1:
                return
            total_frames = int(cfg.get("frames", 45))
            if _st["frame_idx"] >= total_frames:
                _st["phase"] = "finish"
                _st["ticks"] = 0
                return
            t = _st["frame_idx"] / max(1, total_frames - 1)
            loc = _lerp3(cfg["fly_start"][0], cfg["fly_end"][0], t)
            rot = _lerp3(cfg["fly_start"][1], cfg["fly_end"][1], t)
            _set_cam(loc, rot)
            out = os.path.join(FRAMES_DIR, f"{city}_{_st['frame_idx'] + 1:04d}.png")
            unreal.AutomationLibrary.take_high_res_screenshot(RES_X, RES_Y, out)
            _st["frame_idx"] += 1
            return

        if _st["phase"] == "finish":
            _finish()
    except Exception as exc:
        unreal.log_error(f"[VidaLoca CityCap] Error: {exc}\n{traceback.format_exc()}")
        try:
            os.makedirs(CAPTURES_DIR, exist_ok=True)
            with open(os.path.join(CAPTURES_DIR, "CAPTURE_ERROR.txt"), "w", encoding="utf-8") as fh:
                fh.write(f"{exc}\n{traceback.format_exc()}")
        except Exception:
            pass
        if _st["handle"] is not None:
            unreal.unregister_slate_post_tick_callback(_st["handle"])
            _st["handle"] = None
        unreal.SystemLibrary.quit_editor()


def _boot():
    if not os.path.isfile(CONFIG_PATH):
        return
    try:
        with open(CONFIG_PATH, "r", encoding="utf-8-sig") as fh:
            cfg = json.load(fh)
        os.remove(CONFIG_PATH)
        os.makedirs(CAPTURES_DIR, exist_ok=True)
        os.makedirs(FRAMES_DIR, exist_ok=True)
        _st["cfg"] = cfg
        unreal.log(f"[VidaLoca CityCap] Armed for city={cfg.get('city')} (zero load_level re-entry)")
        _st["handle"] = unreal.register_slate_post_tick_callback(_on_tick)
    except Exception as exc:
        unreal.log_error(f"[VidaLoca CityCap] Boot error: {exc}")


_boot()
