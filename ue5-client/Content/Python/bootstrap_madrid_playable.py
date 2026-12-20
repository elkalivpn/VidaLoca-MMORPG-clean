"""UE 5.5 One-Command Bootstrap for VidaLoca MMORPG (+18).

Run inside Unreal Editor 5.5 Output Log (Python):
    py Content/Python/bootstrap_madrid_playable.py

Executes in order:
  1. setup_wet_asphalt_material.py     (PBR ClearCoat wet asphalt master + instance)
  2. import_fab_and_metahuman_assets.py (Batch import from ImportStaging/ + auto Nanite)
  3. build_madrid_centro_slice.py       (L_MadridCentro_GranVia + Lumen + POIs)
  4. build_spain_flagship_districts.py  (Marbella, Barcelona, Ibiza flagship maps)
  5. setup_spain_cesium_hybrid.py       (Hybrid real-Spain Cesium 3D Tiles anchor)
  6. validate_phase1_qa_gate.py         (Full multi-district QA gate report)
"""

import os
import traceback
import unreal

SCRIPTS_ORDER = [
    "setup_wet_asphalt_material.py",
    "import_fab_and_metahuman_assets.py",
    "build_madrid_centro_slice.py",
    "build_spain_flagship_districts.py",
    "setup_spain_cesium_hybrid.py",
    "validate_phase1_qa_gate.py",
]


def run_editor_script(script_path: str) -> None:
    with open(script_path, "r", encoding="utf-8") as fh:
        source = fh.read()
    exec(
        compile(source, script_path, "exec"),
        {"__name__": "__main__", "__file__": script_path},
    )


def main() -> None:
    python_dir = os.path.join(unreal.Paths.project_dir(), "Content", "Python")
    unreal.log("[VidaLoca Bootstrap] Starting full UE 5.5 scene & asset bootstrap...")

    for index, filename in enumerate(SCRIPTS_ORDER, start=1):
        script_path = os.path.join(python_dir, filename)
        if not os.path.isfile(script_path):
            unreal.log_warning(
                f"[VidaLoca Bootstrap] ({index}/{len(SCRIPTS_ORDER)}) Missing script: {script_path}"
            )
            continue

        unreal.log(
            f"[VidaLoca Bootstrap] ({index}/{len(SCRIPTS_ORDER)}) Running {filename}..."
        )
        try:
            run_editor_script(script_path)
            unreal.log(
                f"[VidaLoca Bootstrap] ({index}/{len(SCRIPTS_ORDER)}) Completed {filename}."
            )
        except Exception as exc:
            unreal.log_error(
                f"[VidaLoca Bootstrap] Failed inside {filename}: {exc}\n{traceback.format_exc()}"
            )
            raise

    unreal.log(
        "[VidaLoca Bootstrap] Bootstrap finished. Press Play (Alt+P) and press [F1] for instant +18 guest login to AWS Lightsail /ws-native."
    )


if __name__ == "__main__":
    main()
