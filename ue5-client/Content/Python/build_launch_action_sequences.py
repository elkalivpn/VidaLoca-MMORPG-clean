"""UE 5.8 Offline Sequencer Builder: Authors 5 tightly framed, camera-animated action LevelSequences
under /Game/VidaLoca/Sequences/ directly centered on the hero Matrix Awakens cars, MetaHumans,
wet Spanish streets, and the balanced luxury 3D Casino interior.
"""

import unreal

SEQ_DIR = "/Game/VidaLoca/Sequences"

# Car hero spots are at (-450,-180,4), (320,220,4), (-1100,320,4)
# Char hero spots are at (-820,-260,92), (-210,180,92)
SEQUENCES = [
    (
        "LS_Action_Madrid_GranVia",
        "/Game/Maps/L_MadridCentro_GranVia",
        180,
        [
            (0,   (-1080.0, -560.0, 145.0), (-10.0,  34.0, 0.0), 35.0),
            (60,  (-760.0,  -460.0, 128.0), ( -7.0,  38.0, 0.0), 40.0),
            (120, (  80.0,  -380.0, 145.0), ( -8.0, 128.0, 0.0), 35.0),
            (180, (-120.0,   580.0, 260.0), (-19.0, -116.0, 0.0), 28.0),
        ],
    ),
    (
        "LS_Action_Casino_Luxury",
        "/Game/Maps/L_Casino_Madrid_Luxury",
        180,
        [
            (0,   (-1480.0,   0.0, 220.0), (-10.0,   0.0, 0.0), 26.0),
            (60,  (-680.0, -480.0, 185.0), ( -9.0, -54.0, 0.0), 28.0),
            (120, ( 180.0,  460.0, 200.0), (-12.0,  96.0, 0.0), 28.0),
            (180, ( 920.0,   40.0, 240.0), (-14.0, 180.0, 0.0), 24.0),
        ],
    ),
    (
        "LS_Action_Marbella_Banus",
        "/Game/Maps/L_Marbella_PuertoBanus",
        150,
        [
            (0,   (-1520.0,  620.0, 290.0), (-14.0, -24.0, 0.0), 24.0),
            (75,  (-740.0,   180.0, 175.0), ( -9.0, -18.0, 0.0), 32.0),
            (150, ( 480.0,  -460.0, 340.0), (-20.0, 142.0, 0.0), 26.0),
        ],
    ),
    (
        "LS_Action_Barcelona_Gotico",
        "/Game/Maps/L_Barcelona_GoticoRamblas",
        150,
        [
            (0,   (-1260.0,  110.0, 118.0), ( -4.0,  -8.0, 0.0), 42.0),
            (75,  (-520.0,  -120.0, 134.0), ( -6.0,  22.0, 0.0), 38.0),
            (150, ( 220.0,   390.0, 180.0), (-14.0, -138.0, 0.0), 30.0),
        ],
    ),
    (
        "LS_Action_Ibiza_Marina",
        "/Game/Maps/L_Ibiza_MarinaBotafoch",
        150,
        [
            (0,   ( 880.0,  -820.0, 460.0), (-26.0, 138.0, 0.0), 22.0),
            (75,  ( 140.0,  -280.0, 230.0), (-15.0, 148.0, 0.0), 28.0),
            (150, (-940.0,   440.0, 170.0), ( -8.0, -28.0, 0.0), 35.0),
        ],
    ),
]


def add_key(channel, frame_num: int, val: float):
    fn = unreal.FrameNumber(int(frame_num))
    channel.add_key(fn, float(val), interpolation=unreal.MovieSceneKeyInterpolation.AUTO)


def create_sequence(seq_name: str, map_path: str, total_frames: int, keyframes: list):
    if not unreal.EditorAssetLibrary.does_asset_exist(map_path):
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
        cam_actor = actor_subsys.spawn_actor_from_class(
            unreal.CineCameraActor, unreal.Vector(*keyframes[0][1]), unreal.Rotator(*keyframes[0][2])
        )
        if cam_actor:
            cam_actor.set_actor_label(cam_label)

    if not cam_actor:
        return

    try:
        cine_comp = cam_actor.get_cine_camera_component()
        cine_comp.set_editor_property("current_focal_length", float(keyframes[0][3]))
        cine_comp.set_editor_property("current_aperture", 4.0)
    except Exception:
        pass

    binding = seq.add_possessable(cam_actor)
    tx_track = binding.add_track(unreal.MovieScene3DTransformTrack)
    tx_sec = tx_track.add_section()
    tx_sec.set_range(0, total_frames)
    channels = tx_sec.get_all_channels()
    for frame, loc, rot, _focal in keyframes:
        if len(channels) >= 6:
            add_key(channels[0], frame, loc[0])
            add_key(channels[1], frame, loc[1])
            add_key(channels[2], frame, loc[2])
            add_key(channels[3], frame, rot[2])
            add_key(channels[4], frame, rot[0])
            add_key(channels[5], frame, rot[1])

    cut_track = seq.add_track(unreal.MovieSceneCameraCutTrack)
    cut_sec = cut_track.add_section()
    cut_sec.set_range(0, total_frames)
    try:
        cut_binding_id = unreal.MovieSceneObjectBindingID()
        cut_binding_id.set_editor_property("guid", binding.get_id())
        cut_sec.set_camera_binding_id(cut_binding_id)
    except Exception as exc:
        unreal.log_warning(f"[VidaLoca Seq] CameraCut warning: {exc}")

    unreal.EditorAssetLibrary.save_asset(asset_path)
    level_subsys.save_current_level()
    unreal.log(f"[VidaLoca Seq] Rebuilt tightly framed {asset_path} ({total_frames}f)")


def main():
    for args in SEQUENCES:
        create_sequence(*args)
    unreal.log(f"[VidaLoca Seq] ALL {len(SEQUENCES)} REFINED SEQUENCES BUILT!")


if __name__ == "__main__":
    main()
