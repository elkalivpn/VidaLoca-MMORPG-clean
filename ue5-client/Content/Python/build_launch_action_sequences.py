"""UE 5.8 Offline Sequencer Builder: Authors 5 cinematic, camera-animated action LevelSequences
under /Game/VidaLoca/Sequences/ across all 4 real-Spain open-world districts + Luxury 3D Casino.
"""

import unreal

SEQ_DIR = "/Game/VidaLoca/Sequences"

# Each entry: (seq_name, map_path, num_frames_30fps, keyframes[(frame, loc, rot_pitch_yaw_roll, focal_mm)])
SEQUENCES = [
    (
        "LS_Action_Madrid_GranVia",
        "/Game/Maps/L_MadridCentro_GranVia",
        240,
        [
            (0,   (-1380.0, -520.0, 145.0), (-8.0,  22.0, 0.0), 32.0),
            (80,  (-680.0,  -360.0, 165.0), (-10.0, 14.0, 0.0), 35.0),
            (160, (120.0,   -180.0, 260.0), (-18.0, 132.0, 0.0), 28.0),
            (240, (620.0,    440.0, 520.0), (-26.0, -148.0, 0.0), 24.0),
        ],
    ),
    (
        "LS_Action_Casino_Luxury",
        "/Game/Maps/L_Casino_Madrid_Luxury",
        240,
        [
            (0,   (-1480.0,   0.0, 195.0), (-8.0,   0.0, 0.0), 28.0),
            (80,  (-620.0, -680.0, 185.0), (-10.0, -45.0, 0.0), 32.0),
            (160, (240.0,   640.0, 210.0), (-14.0,  95.0, 0.0), 32.0),
            (240, (1080.0,  120.0, 280.0), (-16.0, 178.0, 0.0), 26.0),
        ],
    ),
    (
        "LS_Action_Marbella_Banus",
        "/Game/Maps/L_Marbella_PuertoBanus",
        180,
        [
            (0,   (-1280.0, -480.0, 155.0), (-6.0,  24.0, 0.0), 35.0),
            (90,  (-260.0,  -220.0, 190.0), (-12.0, 12.0, 0.0), 32.0),
            (180, (540.0,    380.0, 460.0), (-24.0, -145.0, 0.0), 24.0),
        ],
    ),
    (
        "LS_Action_Barcelona_Gotico",
        "/Game/Maps/L_Barcelona_GoticoRamblas",
        180,
        [
            (0,   (-1320.0,  360.0, 165.0), (-9.0, -18.0, 0.0), 30.0),
            (90,  (-380.0,   140.0, 175.0), (-11.0, 16.0, 0.0), 35.0),
            (180, (480.0,   -380.0, 440.0), (-22.0, 140.0, 0.0), 26.0),
        ],
    ),
    (
        "LS_Action_Ibiza_Marina",
        "/Game/Maps/L_Ibiza_MarinaBotafoch",
        180,
        [
            (0,   (-1260.0, -420.0, 170.0), (-8.0,  20.0, 0.0), 32.0),
            (90,  (-220.0,   210.0, 210.0), (-13.0, -28.0, 0.0), 30.0),
            (180, (560.0,    420.0, 480.0), (-25.0, -140.0, 0.0), 24.0),
        ],
    ),
]


def add_key(channel, frame_num: int, val: float):
    fn = unreal.FrameNumber(int(frame_num))
    channel.add_key(fn, float(val), interpolation=unreal.MovieSceneKeyInterpolation.AUTO)


def create_sequence(seq_name: str, map_path: str, total_frames: int, keyframes: list):
    if not unreal.EditorAssetLibrary.does_asset_exist(map_path):
        unreal.log_warning(f"[VidaLoca Seq] Map missing, skipping: {map_path}")
        return

    level_subsys = unreal.get_editor_subsystem(unreal.LevelEditorSubsystem)
    actor_subsys = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
    level_subsys.load_level(map_path)

    asset_path = f"{SEQ_DIR}/{seq_name}"
    if unreal.EditorAssetLibrary.does_asset_exist(asset_path):
        unreal.EditorAssetLibrary.delete_asset(asset_path)

    asset_tools = unreal.AssetToolsHelpers.get_asset_tools()
    factory = unreal.LevelSequenceFactoryNew()
    seq = asset_tools.create_asset(seq_name, SEQ_DIR, unreal.LevelSequence, factory)
    if not seq:
        unreal.log_error(f"[VidaLoca Seq] Failed to create {asset_path}")
        return

    seq.set_display_rate(unreal.FrameRate(30, 1))
    seq.set_playback_start(0)
    seq.set_playback_end(total_frames)

    cam_label = f"CineCam_{seq_name}"
    cam_actor = None
    for a in actor_subsys.get_all_level_actors():
        if a.get_actor_label() == cam_label:
            cam_actor = a
            break
    if not cam_actor:
        loc0 = unreal.Vector(*keyframes[0][1])
        rot0 = unreal.Rotator(*keyframes[0][2])
        cam_actor = actor_subsys.spawn_actor_from_class(unreal.CineCameraActor, loc0, rot0)
        if cam_actor:
            cam_actor.set_actor_label(cam_label)

    if not cam_actor:
        unreal.log_error(f"[VidaLoca Seq] Could not spawn CineCameraActor for {seq_name}")
        return

    # Configure cinematic lens (35mm anamorphic-like feel)
    try:
        cine_comp = cam_actor.get_cine_camera_component()
        cine_comp.set_editor_property("current_focal_length", float(keyframes[0][3]))
        cine_comp.set_editor_property("current_aperture", 2.8)
    except Exception:
        pass

    binding = seq.add_possessable(cam_actor)

    # Transform track with smooth AUTO/cubic keyframes
    tx_track = binding.add_track(unreal.MovieScene3DTransformTrack)
    tx_sec = tx_track.add_section()
    tx_sec.set_range(0, total_frames)
    channels = tx_sec.get_all_channels()
    # UE5 channel order: Loc X,Y,Z (0,1,2), Rot Roll,Pitch,Yaw (3,4,5), Scale X,Y,Z (6,7,8)
    for frame, loc, rot, _focal in keyframes:
        if len(channels) >= 6:
            add_key(channels[0], frame, loc[0])
            add_key(channels[1], frame, loc[1])
            add_key(channels[2], frame, loc[2])
            add_key(channels[3], frame, rot[2])  # roll
            add_key(channels[4], frame, rot[0])  # pitch
            add_key(channels[5], frame, rot[1])  # yaw

    # Camera Cut track referencing our CineCameraActor
    cut_track = seq.add_track(unreal.MovieSceneCameraCutTrack)
    cut_sec = cut_track.add_section()
    cut_sec.set_range(0, total_frames)
    try:
        cut_binding_id = unreal.MovieSceneObjectBindingID()
        cut_binding_id.set_editor_property("guid", binding.get_id())
        cut_sec.set_camera_binding_id(cut_binding_id)
    except Exception as exc:
        unreal.log_warning(f"[VidaLoca Seq] CameraCut binding warning: {exc}")

    unreal.EditorAssetLibrary.save_asset(asset_path)
    level_subsys.save_current_level()
    unreal.log(f"[VidaLoca Seq] Created & saved {asset_path} ({total_frames} frames @ 30fps on {map_path})")


def main():
    for args in SEQUENCES:
        create_sequence(*args)
    unreal.log(f"[VidaLoca Seq] ALL {len(SEQUENCES)} ACTION SEQUENCES BUILT!")


if __name__ == "__main__":
    main()
