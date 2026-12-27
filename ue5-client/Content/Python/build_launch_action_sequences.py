"""UE 5.8 Offline Sequencer Builder: Authors 5 tightly framed, camera-animated action LevelSequences
under /Game/VidaLoca/Sequences/ directly centered on the hero Matrix Awakens cars, MetaHumans,
wet Spanish streets, and the balanced luxury 3D Casino interior.
"""

import math
import unreal

SEQ_DIR = "/Game/VidaLoca/Sequences"

# Car hero spots are at (-450,-180,4), (320,220,4), (-1100,320,4)
# Char hero spots are at (-820,-260,92), (-210,180,92)
# Keyframe tuple: (frame, cam_loc, target_loc, focal_mm)
SEQUENCES = [
    (
        "LS_Action_Madrid_GranVia",
        "/Game/Maps/L_MadridCentro_GranVia",
        180,
        [
            (0,   (-1180.0, -520.0, 155.0), (-380.0, -120.0, 125.0), 28.0),
            (60,  ( -780.0, -490.0, 140.0), (-180.0,   40.0, 130.0), 30.0),
            (120, ( -140.0, -420.0, 160.0), ( 240.0,  180.0, 145.0), 28.0),
            (180, (  760.0, -240.0, 260.0), (-450.0,  -80.0, 110.0), 24.0),
        ],
    ),
    (
        "LS_Action_Casino_Luxury",
        "/Game/Maps/L_Casino_Madrid_Luxury",
        180,
        [
            (0,   (-1420.0, -180.0, 210.0), (   0.0,    0.0, 165.0), 24.0),
            (60,  ( -580.0, -560.0, 185.0), ( 180.0,  260.0, 140.0), 26.0),
            (120, (  260.0,  420.0, 195.0), ( 980.0, -180.0, 155.0), 26.0),
            (180, ( 1050.0, -340.0, 250.0), (-200.0,   60.0, 130.0), 24.0),
        ],
    ),
    (
        "LS_Action_Marbella_Banus",
        "/Game/Maps/L_Marbella_PuertoBanus",
        150,
        [
            (0,   (-1380.0, -480.0, 170.0), (-450.0, -140.0, 145.0), 26.0),
            (75,  ( -520.0, -560.0, 165.0), ( 220.0,  160.0, 145.0), 28.0),
            (150, (  880.0, -380.0, 320.0), (-420.0,   40.0, 130.0), 24.0),
        ],
    ),
    (
        "LS_Action_Barcelona_Gotico",
        "/Game/Maps/L_Barcelona_GoticoRamblas",
        150,
        [
            (0,   (-1280.0, -320.0, 145.0), (-420.0, -120.0, 140.0), 28.0),
            (75,  ( -480.0, -520.0, 150.0), ( 260.0,  180.0, 145.0), 30.0),
            (150, (  640.0,  620.0, 240.0), (-450.0, -140.0, 130.0), 24.0),
        ],
    ),
    (
        "LS_Action_Ibiza_Marina",
        "/Game/Maps/L_Ibiza_MarinaBotafoch",
        150,
        [
            (0,   (  920.0, -480.0, 290.0), (-380.0,  -60.0, 140.0), 24.0),
            (75,  (  180.0, -460.0, 165.0), (-450.0, -120.0, 140.0), 28.0),
            (150, (-1120.0, -420.0, 155.0), ( 180.0,  160.0, 150.0), 26.0),
        ],
    ),
]


def look_at(cam_loc: tuple, target_loc: tuple, roll: float = 0.0) -> tuple:
    dx = target_loc[0] - cam_loc[0]
    dy = target_loc[1] - cam_loc[1]
    dz = target_loc[2] - cam_loc[2]
    yaw = math.degrees(math.atan2(dy, dx))
    pitch = math.degrees(math.atan2(dz, max(math.hypot(dx, dy), 1e-4)))
    return (roll, pitch, yaw)


def resolve_keyframes(raw_keyframes: list) -> list:
    resolved = []
    prev_yaw = None
    for frame, cam_loc, target_loc, focal_mm in raw_keyframes:
        roll, pitch, yaw = look_at(cam_loc, target_loc)
        if prev_yaw is not None:
            while yaw - prev_yaw > 180.0:
                yaw -= 360.0
            while yaw - prev_yaw < -180.0:
                yaw += 360.0
        prev_yaw = yaw
        resolved.append((frame, cam_loc, (roll, pitch, yaw), focal_mm))
    return resolved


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

    resolved = resolve_keyframes(keyframes)
    r0, p0, y0 = resolved[0][2]
    init_loc = unreal.Vector(*resolved[0][1])
    init_rot = unreal.Rotator(roll=r0, pitch=p0, yaw=y0)

    cam_label = f"CineCam_{seq_name}"
    cam_actor = None
    for a in actor_subsys.get_all_level_actors():
        if a.get_actor_label() == cam_label:
            cam_actor = a
            break
    if cam_actor:
        try:
            cam_actor.set_actor_location_and_rotation(init_loc, init_rot, False, True)
        except Exception:
            try:
                cam_actor.set_actor_location(init_loc, False, True)
            except Exception:
                pass
            try:
                cam_actor.set_actor_rotation(init_rot, False)
            except Exception:
                pass
    else:
        cam_actor = actor_subsys.spawn_actor_from_class(
            unreal.CineCameraActor, init_loc, init_rot
        )
        if cam_actor:
            cam_actor.set_actor_label(cam_label)

    if not cam_actor:
        return

    try:
        cine_comp = cam_actor.get_cine_camera_component()
        cine_comp.set_editor_property("current_focal_length", float(resolved[0][3]))
        cine_comp.set_editor_property("current_aperture", 4.0)
    except Exception:
        pass

    binding = seq.add_possessable(cam_actor)
    tx_track = binding.add_track(unreal.MovieScene3DTransformTrack)
    tx_sec = tx_track.add_section()
    tx_sec.set_range(0, total_frames)
    channels = tx_sec.get_all_channels()
    for frame, loc, (roll, pitch, yaw), _focal in resolved:
        if len(channels) >= 6:
            add_key(channels[0], frame, loc[0])
            add_key(channels[1], frame, loc[1])
            add_key(channels[2], frame, loc[2])
            add_key(channels[3], frame, roll)
            add_key(channels[4], frame, pitch)
            add_key(channels[5], frame, yaw)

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
    first_rot = resolved[0][2]
    last_rot = resolved[-1][2]
    unreal.log(
        f"[VidaLoca Seq] Rebuilt tightly framed {asset_path} ({total_frames}f) "
        f"rot0=({first_rot[0]:.1f},{first_rot[1]:.1f},{first_rot[2]:.1f}) "
        f"rotN=({last_rot[0]:.1f},{last_rot[1]:.1f},{last_rot[2]:.1f})"
    )


def main():
    for args in SEQUENCES:
        create_sequence(*args)
    unreal.log(f"[VidaLoca Seq] ALL {len(SEQUENCES)} REFINED SEQUENCES BUILT!")


if __name__ == "__main__":
    main()
