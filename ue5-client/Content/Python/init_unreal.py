"""Auto-run hook for Unreal Editor 5.8 startup.

Checks for C:\\VidaLoca\\AUTO_RUN_CAPTURE.flag. Only when that flag exists does it
remove the flag and launch wire_fab_assets_and_capture.main(auto_quit=True) after
a short Slate warm-up so normal manual Editor sessions are never affected.
"""

import os
import traceback
import unreal

FLAG_PATH = r"C:\VidaLoca\AUTO_RUN_CAPTURE.flag"
_warmup = {"handle": None, "ticks": 0}


def _on_warmup_tick(delta_time: float):
    _warmup["ticks"] += 1
    if _warmup["ticks"] < 25:
        return
    if _warmup["handle"] is not None:
        unreal.unregister_slate_post_tick_callback(_warmup["handle"])
        _warmup["handle"] = None

    try:
        import sys
        py_dir = os.path.join(unreal.Paths.project_dir(), "Content", "Python")
        if py_dir not in sys.path:
            sys.path.insert(0, py_dir)
        import wire_fab_assets_and_capture
        unreal.log("[VidaLoca AutoRun] Launching wire_fab_assets_and_capture.main(auto_quit=True)...")
        wire_fab_assets_and_capture.main(auto_quit=True)
    except Exception as exc:
        unreal.log_error(f"[VidaLoca AutoRun] Failed: {exc}\n{traceback.format_exc()}")
        try:
            os.makedirs(r"C:\VidaLoca\captures", exist_ok=True)
            with open(r"C:\VidaLoca\captures\CAPTURE_ERROR.txt", "w", encoding="utf-8") as fh:
                fh.write(f"{exc}\n{traceback.format_exc()}")
        except Exception:
            pass


def _maybe_autorun():
    if os.path.isfile(FLAG_PATH):
        try:
            os.remove(FLAG_PATH)
        except Exception:
            pass
        unreal.log("[VidaLoca AutoRun] Flag detected — scheduling live UE 5.8 capture after warm-up.")
        _warmup["handle"] = unreal.register_slate_post_tick_callback(_on_warmup_tick)


_maybe_autorun()
