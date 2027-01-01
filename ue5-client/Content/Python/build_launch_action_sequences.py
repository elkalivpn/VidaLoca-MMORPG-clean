"""UE 5.8 Offline Sequencer Builder: Authors 5 tightly framed, camera-animated action LevelSequences
under /Game/VidaLoca/Sequences/ directly centered on the hero Matrix Awakens cars, MetaHumans,
wet Spanish streets, and the balanced luxury 3D Casino interior.

In the 4 city sequences, animates Fab_HeroVehicle_1 smoothly driving down the boulevard (grounded on
the road deck Z=4.0) with a low dynamic chase CineCameraActor tracking behind and beside the car.
Fully -nullrhi-safe and tolerant of missing Fab_HeroVehicle_1 actors.
"""

from __future__ import annotations

import math
from typing import Any

import unreal

SEQ_DIR = "/Game/VidaLoca/Sequences"
HERO_VEHICLE_LABEL = "Fab_HeroVehicle_1"

# Fallback static choreography keyframe tuple: (frame, cam_loc, target_loc, focal_mm)
# Used for Casino interior and whenever Fab_HeroVehicle_1 is not present in a city map.
SEQUENCES = [
    (
        "LS_Action_Madrid_GranVia",
        "/Game/Maps/L_MadridCentro_GranVia",
        180,
        [
            (0,   (-1050.0, -480.0, 125.0), (-380.0, -110.0, 110.0), 26.0),
            (60,  ( -540.0, -520.0, 165.0), ( 120.0,  110.0, 160.0), 28.0),
            (120, (  220.0, -580.0, 320.0), (-350.0,   40.0, 220.0), 24.0),
            (180, (  960.0, -720.0, 680.0), (-420.0,  120.0, 180.0), 22.0),
        ],
    ),
    (
        "LS_Action_Casino_Luxury",
        "/Game/Maps/L_Casino_Madrid_Luxury",
        180,
        [
            (0,   (-1380.0, -140.0, 195.0), (   0.0,    0.0, 145.0), 24.0),
            (60,  ( -520.0, -440.0, 175.0), (  80.0,  220.0, 125.0), 26.0),
            (120, (  240.0,  460.0, 185.0), ( 980.0, -160.0, 155.0), 26.0),
            (180, ( 1040.0, -280.0, 235.0), (-160.0,   40.0, 120.0), 24.0),
        ],
    ),
    (
        "LS_Action_Marbella_Banus",
        "/Game/Maps/L_Marbella_PuertoBanus",
        150,
        [
            (0,   (-1180.0, -640.0, 140.0), (-180.0, -140.0, 130.0), 26.0),
            (75,  (  -60.0, -740.0, 210.0), ( 280.0,  -40.0, 175.0), 24.0),
            (150, ( 1260.0, -680.0, 560.0), (-120.0,   80.0, 160.0), 22.0),
        ],
    ),
    (
        "LS_Action_Barcelona_Gotico",
        "/Game/Maps/L_Barcelona_GoticoRamblas",
        150,
        [
            (0,   (-1320.0, -260.0, 120.0), (-360.0,   10.0, 135.0), 28.0),
            (75,  ( -420.0, -560.0, 185.0), ( 260.0,  -40.0, 175.0), 26.0),
            (150, (  860.0,  640.0, 620.0), (-320.0,  -40.0, 170.0), 22.0),
        ],
    ),
    (
        "LS_Action_Ibiza_Marina",
        "/Game/Maps/L_Ibiza_MarinaBotafoch",
        150,
        [
            (0,   ( 1180.0, -820.0, 740.0), (-180.0,   20.0, 160.0), 22.0),
            (75,  (  420.0, -580.0, 240.0), (-120.0,   40.0, 130.0), 26.0),
            (150, ( -980.0, -520.0, 145.0), ( 240.0,  -60.0, 165.0), 26.0),
        ],
    ),
]

# Smooth boulevard driving paths + low chase camera offsets (all Z grounded on road deck top 0.0 -> 4.0).
# Offset tuple: (frame, behind_cm, side_cm, height_cm, ahead_cm, target_z_cm, focal_mm)
VEHICLE_DRIVES: dict[str, dict[str, Any]] = {
    "LS_Action_Madrid_GranVia": {
        "start_loc": (-2600.0, -60.0, 4.0),
        "end_loc": (4600.0, 40.0, 4.0),
        "chase_offsets": [
            (0,   640.0, -240.0, 118.0, 220.0,  95.0, 24.0),
            (60,  540.0, -310.0, 108.0, 180.0,  90.0, 26.0),
            (120, 620.0,  250.0, 148.0, 240.0, 115.0, 24.0),
            (180, 780.0,  180.0, 235.0, 320.0, 145.0, 22.0),
        ],
    },
    "LS_Action_Marbella_Banus": {
        "start_loc": (-2400.0, -80.0, 4.0),
        "end_loc": (3600.0, -20.0, 4.0),
        "chase_offsets": [
            (0,   620.0, -250.0, 122.0, 200.0,  95.0, 24.0),
            (75,  540.0,  260.0, 142.0, 240.0, 108.0, 26.0),
            (150, 740.0,  190.0, 230.0, 320.0, 140.0, 22.0),
        ],
    },
    "LS_Action_Barcelona_Gotico": {
        "start_loc": (-2200.0, -40.0, 4.0),
        "end_loc": (3200.0, 20.0, 4.0),
        "chase_offsets": [
            (0,   600.0, -195.0, 115.0, 210.0,  98.0, 26.0),
            (75,  510.0,  210.0, 138.0, 250.0, 115.0, 26.0),
            (150, 720.0, -160.0, 220.0, 300.0, 145.0, 22.0),
        ],
    },
    "LS_Action_Ibiza_Marina": {
        "start_loc": (2400.0, -60.0, 4.0),
        "end_loc": (-3200.0, 40.0, 4.0),
        "chase_offsets": [
            (0,   650.0,  230.0, 128.0, 220.0, 100.0, 24.0),
            (75,  540.0, -260.0, 132.0, 220.0, 102.0, 26.0),
            (150, 760.0, -185.0, 245.0, 310.0, 142.0, 22.0),
        ],
    },
}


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


def build_vehicle_and_chase_keyframes(drive_cfg: dict[str, Any], total_frames: int) -> tuple[list, list]:
    """Compute grounded vehicle keyframes and matching low chase-camera keyframes."""
    x0, y0, z0 = drive_cfg["start_loc"]
    x1, y1, z1 = drive_cfg["end_loc"]
    dx = x1 - x0
    dy = y1 - y0
    yaw_deg = math.degrees(math.atan2(dy, dx))
    yaw_rad = math.radians(yaw_deg)
    fx, fy = math.cos(yaw_rad), math.sin(yaw_rad)
    rx, ry = -fy, fx

    car_kfs = []
    cam_kfs = []
    span = float(max(total_frames, 1))
    for frame, behind, side, height, ahead, target_z, focal_mm in drive_cfg["chase_offsets"]:
        t = max(0.0, min(1.0, float(frame) / span))
        cx = x0 + dx * t
        cy = y0 + dy * t
        cz = z0 + (z1 - z0) * t
        car_kfs.append((frame, (cx, cy, cz), (0.0, 0.0, yaw_deg)))

        cam_loc = (
            cx - fx * behind + rx * side,
            cy - fy * behind + ry * side,
            cz + height,
        )
        target_loc = (
            cx + fx * ahead,
            cy + fy * ahead,
            cz + target_z,
        )
        cam_kfs.append((frame, cam_loc, target_loc, focal_mm))
    return car_kfs, cam_kfs


def add_key(channel: Any, frame_num: int, val: float, interp: Any = None) -> None:
    fn = unreal.FrameNumber(int(frame_num))
    mode = interp if interp is not None else unreal.MovieSceneKeyInterpolation.AUTO
    channel.add_key(fn, float(val), interpolation=mode)


def safe_set_transform(actor: Any, loc: Any, rot: Any) -> None:
    if not actor:
        return
    try:
        actor.set_actor_location_and_rotation(loc, rot, False, True)
        return
    except Exception:
        pass
    try:
        actor.set_actor_location(loc, False, True)
    except Exception:
        pass
    try:
        actor.set_actor_rotation(rot, False)
    except Exception:
        pass


def animate_hero_vehicle(seq: Any, car_actor: Any, car_kfs: list, total_frames: int) -> bool:
    """Bind Fab_HeroVehicle_1 to Sequencer and keyframe a smooth linear boulevard drive."""
    if not car_actor or not car_kfs:
        return False

    try:
        root_comp = car_actor.get_editor_property("root_component")
        if root_comp:
            root_comp.set_mobility(unreal.ComponentMobility.MOVABLE)
    except Exception:
        pass

    _, loc0, rot0 = car_kfs[0]
    safe_set_transform(
        car_actor,
        unreal.Vector(*loc0),
        unreal.Rotator(roll=rot0[0], pitch=rot0[1], yaw=rot0[2]),
    )

    try:
        binding = seq.add_possessable(car_actor)
        tx_track = binding.add_track(unreal.MovieScene3DTransformTrack)
        tx_sec = tx_track.add_section()
        tx_sec.set_range(0, total_frames)
        channels = tx_sec.get_all_channels()
        if len(channels) < 6:
            unreal.log_warning(f"[VidaLoca Seq] Unexpected transform channel count ({len(channels)}) for {HERO_VEHICLE_LABEL}")
            return False

        lin = unreal.MovieSceneKeyInterpolation.LINEAR
        for frame, loc, (roll, pitch, yaw) in car_kfs:
            add_key(channels[0], frame, loc[0], lin)
            add_key(channels[1], frame, loc[1], lin)
            add_key(channels[2], frame, loc[2], lin)
            add_key(channels[3], frame, roll, lin)
            add_key(channels[4], frame, pitch, lin)
            add_key(channels[5], frame, yaw, lin)
        return True
    except Exception as exc:
        unreal.log_warning(f"[VidaLoca Seq] Failed animating {HERO_VEHICLE_LABEL}: {exc}")
        return False


def create_sequence(seq_name: str, map_path: str, total_frames: int, keyframes: list) -> None:
    if not unreal.EditorAssetLibrary.does_asset_exist(map_path):
        unreal.log_warning(f"[VidaLoca Seq] Map missing, skipping {seq_name}: {map_path}")
        return

    level_subsys = unreal.get_editor_subsystem(unreal.LevelEditorSubsystem)
    actor_subsys = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
    if not level_subsys or not actor_subsys:
        unreal.log_warning(f"[VidaLoca Seq] Editor subsystems unavailable for {seq_name}")
        return

    try:
        if not level_subsys.load_level(map_path):
            unreal.log_warning(f"[VidaLoca Seq] Failed to load level {map_path}")
            return
    except Exception as exc:
        unreal.log_warning(f"[VidaLoca Seq] load_level error on {map_path}: {exc}")
        return

    asset_path = f"{SEQ_DIR}/{seq_name}"
    try:
        if unreal.EditorAssetLibrary.does_asset_exist(asset_path):
            unreal.EditorAssetLibrary.delete_asset(asset_path)
    except Exception as exc:
        unreal.log_warning(f"[VidaLoca Seq] Could not delete existing {asset_path}: {exc}")

    asset_tools = unreal.AssetToolsHelpers.get_asset_tools()
    factory = unreal.LevelSequenceFactoryNew()
    seq = asset_tools.create_asset(seq_name, SEQ_DIR, unreal.LevelSequence, factory)
    if not seq:
        unreal.log_warning(f"[VidaLoca Seq] Failed to create sequence {asset_path}")
        return

    seq.set_display_rate(unreal.FrameRate(30, 1))
    seq.set_playback_start(0)
    seq.set_playback_end(total_frames)

    all_actors = []
    try:
        all_actors = list(actor_subsys.get_all_level_actors() or [])
    except Exception as exc:
        unreal.log_warning(f"[VidaLoca Seq] get_all_level_actors error: {exc}")

    hero_car = None
    for a in all_actors:
        try:
            if a.get_actor_label() == HERO_VEHICLE_LABEL:
                hero_car = a
                break
        except Exception:
            continue

    vehicle_animated = False
    active_raw_keyframes = keyframes
    drive_cfg = VEHICLE_DRIVES.get(seq_name)
    if drive_cfg:
        if hero_car:
            car_kfs, chase_cam_kfs = build_vehicle_and_chase_keyframes(drive_cfg, total_frames)
            vehicle_animated = animate_hero_vehicle(seq, hero_car, car_kfs, total_frames)
            if vehicle_animated:
                active_raw_keyframes = chase_cam_kfs
        else:
            unreal.log_warning(
                f"[VidaLoca Seq] {HERO_VEHICLE_LABEL} not found in {map_path}; "
                f"animating camera only for {seq_name}."
            )

    resolved = resolve_keyframes(active_raw_keyframes)
    r0, p0, y0 = resolved[0][2]
    init_loc = unreal.Vector(*resolved[0][1])
    init_rot = unreal.Rotator(roll=r0, pitch=p0, yaw=y0)

    cam_label = f"CineCam_{seq_name}"
    cam_actor = None
    for a in all_actors:
        try:
            if a.get_actor_label() == cam_label:
                cam_actor = a
                break
        except Exception:
            continue

    if cam_actor:
        safe_set_transform(cam_actor, init_loc, init_rot)
    else:
        try:
            cam_actor = actor_subsys.spawn_actor_from_class(
                unreal.CineCameraActor, init_loc, init_rot
            )
            if cam_actor:
                cam_actor.set_actor_label(cam_label)
        except Exception as exc:
            unreal.log_warning(f"[VidaLoca Seq] Failed spawning CineCameraActor {cam_label}: {exc}")
            return

    if not cam_actor:
        return

    try:
        cine_comp = cam_actor.get_cine_camera_component()
        if cine_comp:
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

    try:
        cut_track = seq.add_track(unreal.MovieSceneCameraCutTrack)
        cut_sec = cut_track.add_section()
        cut_sec.set_range(0, total_frames)
        cut_binding_id = unreal.MovieSceneObjectBindingID()
        cut_binding_id.set_editor_property("guid", binding.get_id())
        cut_sec.set_camera_binding_id(cut_binding_id)
    except Exception as exc:
        unreal.log_warning(f"[VidaLoca Seq] CameraCut warning: {exc}")

    try:
        unreal.EditorAssetLibrary.save_asset(asset_path)
    except Exception as exc:
        unreal.log_warning(f"[VidaLoca Seq] save_asset warning for {asset_path}: {exc}")
    try:
        level_subsys.save_current_level()
    except Exception as exc:
        unreal.log_warning(f"[VidaLoca Seq] save_current_level warning for {map_path}: {exc}")

    first_rot = resolved[0][2]
    last_rot = resolved[-1][2]
    unreal.log(
        f"[VidaLoca Seq] Rebuilt {asset_path} ({total_frames}f, vehicle_animated={vehicle_animated}) "
        f"rot0=({first_rot[0]:.1f},{first_rot[1]:.1f},{first_rot[2]:.1f}) "
        f"rotN=({last_rot[0]:.1f},{last_rot[1]:.1f},{last_rot[2]:.1f})"
    )


def main() -> None:
    for args in SEQUENCES:
        create_sequence(*args)
    unreal.log(f"[VidaLoca Seq] ALL {len(SEQUENCES)} REFINED SEQUENCES BUILT!")


if __name__ == "__main__":
    main()
