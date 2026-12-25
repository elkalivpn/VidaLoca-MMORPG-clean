"""UE 5.8 Sequencer Builder for Real In-Engine Multi-City + Luxury Casino Trailer.

Creates 5 smooth ACineCameraActor LevelSequence assets under /Game/Cinematics/:
  - LS_Trailer_Madrid    (150 frames @ 30 FPS = 5s)
  - LS_Trailer_Casino    (150 frames @ 30 FPS = 5s)
  - LS_Trailer_Marbella  (120 frames @ 30 FPS = 4s)
  - LS_Trailer_Barcelona (120 frames @ 30 FPS = 4s)
  - LS_Trailer_Ibiza     (120 frames @ 30 FPS = 4s)

Run headless with:
  UnrealEditor-Cmd.exe VidaLoca.uproject -NullRHI -ExecutePythonScript=Content/Python/render_real_trailer_mrq.py -unattended -nop4 -nosplash
"""

import unreal

SEQ_DIR = "/Game/Cinematics"
FPS = 30

SCENES = [
    {
        "name": "LS_Trailer_Madrid",
        "map_path": "/Game/Maps/L_MadridCentro_GranVia",
        "frames": 150,
        "start_loc": (-1850.0, -340.0, 210.0),
        "start_rot": (-6.0, 12.0, 0.0),
        "end_loc": (650.0, 140.0, 185.0),
        "end_rot": (-4.0, -14.0, 0.0),
    },
    {
        "name": "LS_Trailer_Casino",
        "map_path": "/Game/Maps/L_Casino_Madrid_Luxury",
        "frames": 150,
        "start_loc": (-1450.0, -120.0, 210.0),
        "start_rot": (-7.0, 6.0, 0.0),
        "end_loc": (950.0, 160.0, 225.0),
        "end_rot": (-9.0, -12.0, 0.0),
    },
    {
        "name": "LS_Trailer_Marbella",
        "map_path": "/Game/Maps/L_Marbella_PuertoBanus",
        "frames": 120,
        "start_loc": (-1750.0, -280.0, 230.0),
        "start_rot": (-8.0, 14.0, 0.0),
        "end_loc": (580.0, 180.0, 200.0),
        "end_rot": (-5.0, -12.0, 0.0),
    },
    {
        "name": "LS_Trailer_Barcelona",
        "map_path": "/Game/Maps/L_Barcelona_GoticoRamblas",
        "frames": 120,
        "start_loc": (-1650.0, -220.0, 220.0),
        "start_rot": (-6.0, 10.0, 0.0),
        "end_loc": (560.0, 160.0, 195.0),
        "end_rot": (-4.0, -10.0, 0.0),
    },
    {
        "name": "LS_Trailer_Ibiza",
        "map_path": "/Game/Maps/L_Ibiza_MarinaBotafoch",
        "frames": 120,
        "start_loc": (-1720.0, -240.0, 225.0),
        "start_rot": (-7.0, 13.0, 0.0),
        "end_loc": (590.0, 170.0, 200.0),
        "end_rot": (-5.0, -11.0, 0.0),
    },
]


def add_transform_keys(binding, end_frame: int, s_loc, s_rot, e_loc, e_rot):
    track = binding.add_track(unreal.MovieScene3DTransformTrack)
    section = track.add_section()
    section.set_range(0, end_frame)
    channels = section.get_all_channels()
    # UE transform channels order: Loc X,Y,Z, Rot X(Roll),Y(Pitch),Z(Yaw), Scale X,Y,Z
    start_vals = [s_loc[0], s_loc[1], s_loc[2], s_rot[2], s_rot[0], s_rot[1]]
    end_vals = [e_loc[0], e_loc[1], e_loc[2], e_rot[2], e_rot[0], e_rot[1]]
    for idx in range(min(6, len(channels))):
        ch = channels[idx]
        ch.add_key(unreal.FrameNumber(0), float(start_vals[idx]))
        ch.add_key(unreal.FrameNumber(end_frame), float(end_vals[idx]))


def build_sequence(cfg):
    level_subsys = unreal.get_editor_subsystem(unreal.LevelEditorSubsystem)
    actor_subsys = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
    asset_tools = unreal.AssetToolsHelpers.get_asset_tools()

    map_path = cfg["map_path"]
    if not unreal.EditorAssetLibrary.does_asset_exist(map_path):
        unreal.log_warning(f"[VidaLoca Trailer] Missing map: {map_path}")
        return False

    level_subsys.load_level(map_path)
    seq_path = f"{SEQ_DIR}/{cfg['name']}"
    if unreal.EditorAssetLibrary.does_asset_exist(seq_path):
        unreal.EditorAssetLibrary.delete_asset(seq_path)

    factory = unreal.LevelSequenceFactoryNew()
    seq = asset_tools.create_asset(cfg["name"], SEQ_DIR, unreal.LevelSequence, factory)
    if not seq:
        unreal.log_error(f"[VidaLoca Trailer] Failed to create {seq_path}")
        return False

    seq.set_display_rate(unreal.FrameRate(FPS, 1))
    seq.set_playback_start(0)
    seq.set_playback_end(cfg["frames"])

    # Remove old trailer camera if present
    for existing in actor_subsys.get_all_level_actors():
        if existing.get_actor_label() == f"Cam_{cfg['name']}":
            actor_subsys.destroy_actor(existing)

    cam_actor = actor_subsys.spawn_actor_from_class(
        unreal.CineCameraActor,
        unreal.Vector(*cfg["start_loc"]),
        unreal.Rotator(*cfg["start_rot"]),
    )
    if not cam_actor:
        unreal.log_error(f"[VidaLoca Trailer] Failed to spawn CineCameraActor in {map_path}")
        return False
    cam_actor.set_actor_label(f"Cam_{cfg['name']}")
    try:
        cine_comp = cam_actor.get_cine_camera_component()
        if cine_comp:
            cine_comp.set_editor_property("current_focal_length", 24.0)
    except Exception:
        pass

    binding = seq.add_possessable(cam_actor)
    add_transform_keys(
        binding,
        cfg["frames"],
        cfg["start_loc"],
        cfg["start_rot"],
        cfg["end_loc"],
        cfg["end_rot"],
    )

    cut_track = seq.add_track(unreal.MovieSceneCameraCutTrack)
    cut_section = cut_track.add_section()
    cut_section.set_range(0, cfg["frames"])
    try:
        cut_section.set_camera_binding_id(binding.get_binding_id())
    except Exception:
        bid = unreal.MovieSceneObjectBindingID()
        bid.set_editor_property("guid", binding.get_id())
        cut_section.set_camera_binding_id(bid)

    unreal.EditorAssetLibrary.save_asset(seq_path)
    level_subsys.save_current_level()
    unreal.log(f"[VidaLoca Trailer] Saved {seq_path} ({cfg['frames']} frames @ {FPS} FPS)")
    return True


def main():
    ok_count = 0
    for cfg in SCENES:
        try:
            if build_sequence(cfg):
                ok_count += 1
        except Exception as exc:
            unreal.log_error(f"[VidaLoca Trailer] Error building {cfg['name']}: {exc}")
    unreal.log(f"[VidaLoca Trailer] Built {ok_count}/{len(SCENES)} sequences")


if __name__ == "__main__":
    main()
