"""
VidaLoca MMORPG (+18) — Unreal Engine 5.5 Batch Fab / MetaHuman Asset Importer
Run inside Unreal Editor Python Output Log:
  py Content/Python/import_fab_and_metahuman_assets.py

Expected staging directory structure (relative to ue5-client/):
  ImportStaging/
    Characters/  -> /Game/Art/Characters
    Vehicles/    -> /Game/Art/Vehicles
    Madrid/      -> /Game/Art/Madrid/Architecture
    Marbella/    -> /Game/Art/Marbella/Architecture
    Barcelona/   -> /Game/Art/Barcelona/Architecture
    Ibiza/       -> /Game/Art/Ibiza/Architecture
"""

import os
import unreal

PROJECT_DIR = unreal.Paths.project_dir()
STAGING_ROOT = os.path.join(PROJECT_DIR, "ImportStaging")

FOLDER_MAPPINGS = [
    ("Characters", "/Game/Art/Characters", False),
    ("Vehicles", "/Game/Art/Vehicles", False),
    ("Madrid", "/Game/Art/Madrid/Architecture", True),
    ("Marbella", "/Game/Art/Marbella/Architecture", True),
    ("Barcelona", "/Game/Art/Barcelona/Architecture", True),
    ("Ibiza", "/Game/Art/Ibiza/Architecture", True),
]

SUPPORTED_EXTS = {".glb", ".gltf", ".fbx", ".obj", ".png", ".jpg", ".jpeg", ".tga"}


def build_import_task(src_file: str, dest_path: str) -> unreal.AssetImportTask:
    task = unreal.AssetImportTask()
    task.filename = src_file
    task.destination_path = dest_path
    task.automated = True
    task.save = True
    task.replace_existing = True
    return task


def enable_nanite_under(dest_path: str) -> int:
    registry = unreal.AssetRegistryHelpers.get_asset_registry()
    assets = registry.get_assets_by_path(dest_path, recursive=True)
    updated = 0
    for data in assets:
        if data.asset_class_path.asset_name != "StaticMesh":
            continue
        mesh = unreal.EditorAssetLibrary.load_asset(str(data.package_name))
        if not mesh:
            continue
        nanite = mesh.get_editor_property("nanite_settings")
        if not nanite.enabled:
            nanite.enabled = True
            mesh.set_editor_property("nanite_settings", nanite)
            mesh.post_edit_change()
            unreal.EditorAssetLibrary.save_loaded_asset(mesh)
            updated += 1
    return updated


def main():
    asset_tools = unreal.AssetToolsHelpers.get_asset_tools()
    total_tasks = []
    nanite_targets = []

    if not os.path.isdir(STAGING_ROOT):
        os.makedirs(STAGING_ROOT, exist_ok=True)
        for sub, _, _ in FOLDER_MAPPINGS:
            os.makedirs(os.path.join(STAGING_ROOT, sub), exist_ok=True)
        unreal.log_warning(
            f"[VidaLoca Import] Created empty staging folders at {STAGING_ROOT}. "
            "Drop Fab/MetaHuman .fbx/.glb packs inside and re-run."
        )
        return

    for sub, dest_path, use_nanite in FOLDER_MAPPINGS:
        src_dir = os.path.join(STAGING_ROOT, sub)
        if not os.path.isdir(src_dir):
            continue
        for root, _, files in os.walk(src_dir):
            for fname in sorted(files):
                ext = os.path.splitext(fname)[1].lower()
                if ext not in SUPPORTED_EXTS:
                    continue
                total_tasks.append(build_import_task(os.path.join(root, fname), dest_path))
        if use_nanite:
            nanite_targets.append(dest_path)

    if not total_tasks:
        unreal.log_warning(f"[VidaLoca Import] No .glb/.fbx/.png assets found under {STAGING_ROOT}.")
    else:
        unreal.log(f"[VidaLoca Import] Importing {len(total_tasks)} assets into /Game/Art ...")
        asset_tools.import_asset_tasks(total_tasks)

        nanite_count = 0
        for dest_path in nanite_targets:
            nanite_count += enable_nanite_under(dest_path)

        unreal.EditorAssetLibrary.save_directory("/Game/Art", only_if_is_dirty=True, recursive=True)
        unreal.log(
            f"[VidaLoca Import] Completed {len(total_tasks)} imports; enabled Nanite on {nanite_count} StaticMeshes."
        )

    qa_script = os.path.join(PROJECT_DIR, "Content", "Python", "validate_phase1_qa_gate.py")
    if os.path.isfile(qa_script):
        unreal.log("[VidaLoca Import] Running validate_phase1_qa_gate.py ...")
        with open(qa_script, "r", encoding="utf-8") as fh:
            exec(compile(fh.read(), qa_script, "exec"), {"__name__": "__main__"})


if __name__ == "__main__":
    main()
