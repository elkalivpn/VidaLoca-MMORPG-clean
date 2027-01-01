"""UE 5.8 Offline Audio DSP Generator & Importer:
Synthesizes 20 crisp 48 kHz 16-bit mono WAV SFX & ambience assets using pure Python stdlib
and imports them cleanly into /Game/VidaLoca/Audio/.
Safe under -nullrhi headless commandlet runs.
"""

import math
import os
import random
import shutil
import struct
import tempfile
import wave
import unreal

SAMPLE_RATE = 48000
DEST_PATH = "/Game/VidaLoca/Audio"


def write_wav(path: str, samples):
    with wave.open(path, "w") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SAMPLE_RATE)
        frames = bytearray()
        for s in samples:
            clamped = max(-1.0, min(1.0, s))
            frames.extend(struct.pack("<h", int(clamped * 32767.0)))
        wf.writeframes(bytes(frames))


def gen_gunshot(duration: float, pitch_hz: float, decay: float, bass_weight: float):
    n = int(SAMPLE_RATE * duration)
    rng = random.Random(42)
    out = []
    for i in range(n):
        t = i / SAMPLE_RATE
        env = math.exp(-t * decay)
        crack = (rng.uniform(-1.0, 1.0)) * math.exp(-t * decay * 1.9)
        thump = math.sin(2.0 * math.pi * (pitch_hz * math.exp(-t * 8.0)) * t) * bass_weight
        tail = rng.uniform(-0.35, 0.35) * math.exp(-t * (decay * 0.45))
        out.append((crack * 0.72 + thump * 0.65 + tail * 0.35) * env * 0.95)
    return out


def gen_reload():
    n = int(SAMPLE_RATE * 0.42)
    rng = random.Random(9)
    out = []
    for i in range(n):
        t = i / SAMPLE_RATE
        c1 = math.exp(-((t - 0.06) ** 2) / 0.00018) * (rng.uniform(-1, 1) * 0.7 + math.sin(2 * math.pi * 1650 * t) * 0.4)
        c2 = math.exp(-((t - 0.24) ** 2) / 0.00024) * (rng.uniform(-1, 1) * 0.8 + math.sin(2 * math.pi * 2200 * t) * 0.45)
        out.append((c1 + c2) * 0.85)
    return out


def gen_melee_whoosh():
    n = int(SAMPLE_RATE * 0.24)
    rng = random.Random(17)
    out = []
    lp = 0.0
    for i in range(n):
        t = i / SAMPLE_RATE
        env = math.sin(math.pi * (t / 0.24)) ** 1.4
        noise = rng.uniform(-1.0, 1.0)
        lp = lp * 0.82 + noise * 0.18
        out.append(lp * env * 1.1)
    return out


def gen_melee_impact(heavy: bool):
    dur = 0.32 if heavy else 0.20
    n = int(SAMPLE_RATE * dur)
    rng = random.Random(7 if heavy else 3)
    f0 = 115.0 if heavy else 155.0
    out = []
    for i in range(n):
        t = i / SAMPLE_RATE
        env = math.exp(-t * (10.5 if heavy else 16.0))
        body = math.sin(2.0 * math.pi * (f0 * math.exp(-t * 9.0)) * t)
        slap = rng.uniform(-1.0, 1.0) * math.exp(-t * 36.0)
        out.append((body * 0.88 + slap * 0.55) * env * 0.95)
    return out


def gen_blood_impact():
    n = int(SAMPLE_RATE * 0.18)
    rng = random.Random(21)
    out = []
    lp = 0.0
    for i in range(n):
        t = i / SAMPLE_RATE
        env = math.exp(-t * 18.0)
        lp = lp * 0.68 + rng.uniform(-1.0, 1.0) * 0.32
        squelch = math.sin(2.0 * math.pi * (380.0 - 260.0 * t / 0.18) * t) * 0.3
        out.append((lp * 0.8 + squelch) * env * 0.9)
    return out


def gen_car_crash():
    n = int(SAMPLE_RATE * 0.85)
    rng = random.Random(88)
    out = []
    for i in range(n):
        t = i / SAMPLE_RATE
        env = math.exp(-t * 4.2)
        boom = math.sin(2.0 * math.pi * (75.0 * math.exp(-t * 3.0)) * t) * 0.85
        metal = rng.uniform(-1.0, 1.0) * (0.65 + 0.35 * math.sin(2.0 * math.pi * 620.0 * t)) * math.exp(-t * 6.5)
        glass = rng.uniform(-0.5, 0.5) * math.exp(-t * 14.0) * math.sin(2.0 * math.pi * 4100.0 * t)
        out.append((boom + metal * 0.7 + glass * 0.45) * env * 0.75)
    return out


def gen_car_drift():
    n = int(SAMPLE_RATE * 1.1)
    rng = random.Random(101)
    out = []
    for i in range(n):
        t = i / SAMPLE_RATE
        env = math.sin(math.pi * min(1.0, t / 1.1)) ** 0.8
        screech = math.sin(2.0 * math.pi * (1450.0 + 180.0 * math.sin(2.0 * math.pi * 5.0 * t)) * t) * 0.35
        hiss = rng.uniform(-0.45, 0.45)
        out.append((screech + hiss * 0.65) * env * 0.62)
    return out


def gen_slot_spin():
    n = int(SAMPLE_RATE * 0.45)
    out = []
    for i in range(n):
        t = i / SAMPLE_RATE
        tick = math.exp(-((t * 14.0) % 1.0) * 18.0)
        tone = math.sin(2.0 * math.pi * (520.0 + 240.0 * (t / 0.45)) * t)
        out.append(tick * tone * 0.62)
    return out


def gen_chime(notes, note_dur: float, vol: float = 0.65):
    total_dur = note_dur * len(notes) + 0.4
    n = int(SAMPLE_RATE * total_dur)
    out = [0.0] * n
    for idx, freq in enumerate(notes):
        start = int(idx * note_dur * SAMPLE_RATE)
        for i in range(start, n):
            lt = (i - start) / SAMPLE_RATE
            env = math.exp(-lt * 3.8)
            val = math.sin(2.0 * math.pi * freq * lt) + 0.35 * math.sin(4.0 * math.pi * freq * lt)
            out[i] += val * env * vol * 0.5
    return out


def gen_city_ambience():
    dur = 3.0
    n = int(SAMPLE_RATE * dur)
    rng = random.Random(55)
    out = []
    lp = 0.0
    for i in range(n):
        t = i / SAMPLE_RATE
        lp = lp * 0.96 + rng.uniform(-1.0, 1.0) * 0.04
        hum = math.sin(2.0 * math.pi * 62.0 * t) * 0.08 + math.sin(2.0 * math.pi * 124.0 * t) * 0.04
        fade = min(1.0, t / 0.25, (dur - t) / 0.25)
        out.append((lp * 0.55 + hum) * fade * 0.7)
    return out


def gen_police_siren():
    """Spanish two-tone hi-lo police siren pulse (1.4 s)."""
    dur = 1.4
    n = int(SAMPLE_RATE * dur)
    out = []
    phase = 0.0
    for i in range(n):
        t = i / SAMPLE_RATE
        # Alternate hi-lo tones every 0.35s with a subtle crisp transition slew.
        cycle = (t / 0.35) % 2.0
        if cycle < 1.0:
            edge = min(1.0, cycle / 0.06)
            freq = 620.0 + (840.0 - 620.0) * edge
        else:
            edge = min(1.0, (cycle - 1.0) / 0.06)
            freq = 840.0 + (620.0 - 840.0) * edge
        # Slight wail vibrato for realistic urban street presence.
        freq += 12.0 * math.sin(2.0 * math.pi * 5.2 * t)
        phase += 2.0 * math.pi * freq / SAMPLE_RATE
        raw = math.sin(phase) + 0.36 * math.sin(2.0 * phase) + 0.22 * math.sin(3.0 * phase)
        saturated = math.tanh(raw * 1.15)
        fade = min(1.0, t / 0.04, (dur - t) / 0.08)
        out.append(saturated * fade * 0.76)
    return out


def gen_engine_rev():
    """Low-end turbo supercar rev sweep (1.1 s)."""
    dur = 1.1
    n = int(SAMPLE_RATE * dur)
    rng = random.Random(303)
    out = []
    phase = 0.0
    turbo_phase = 0.0
    lp = 0.0
    for i in range(n):
        t = i / SAMPLE_RATE
        u = t / dur
        if u < 0.72:
            k = u / 0.72
            rpm_hz = 74.0 + (285.0 - 74.0) * (k ** 1.25)
        else:
            k = (u - 0.72) / 0.28
            rpm_hz = 285.0 - 85.0 * (k ** 0.85)
        phase += 2.0 * math.pi * rpm_hz / SAMPLE_RATE
        turbo_hz = 1650.0 + 2550.0 * math.sin(math.pi * min(1.0, u * 1.08))
        turbo_phase += 2.0 * math.pi * turbo_hz / SAMPLE_RATE
        body = (
            math.sin(phase) * 0.62
            + math.sin(2.0 * phase) * 0.45
            + math.sin(3.0 * phase) * 0.26
            + math.sin(4.0 * phase) * 0.16
        )
        lp = lp * 0.78 + rng.uniform(-1.0, 1.0) * 0.22
        exhaust_rasp = lp * (0.35 + 0.35 * (u ** 0.8))
        turbo_whine = math.sin(turbo_phase) * (0.14 * min(1.0, u / 0.5))
        if u > 0.75:
            burble = 0.3 + 0.7 * max(0.0, math.sin(2.0 * math.pi * 24.0 * t))
            body *= burble * 0.85 + 0.2
        env = min(1.0, t / 0.04, (dur - t) / 0.12)
        out.append(math.tanh((body + exhaust_rasp + turbo_whine) * 1.2) * env * 0.84)
    return out


def gen_nightclub_bass():
    """Deep 128 BPM Ibiza club sub loop (2.0 s)."""
    dur = 2.0
    beat_dur = 60.0 / 128.0  # 0.46875 s per beat
    n = int(SAMPLE_RATE * dur)
    rng = random.Random(128)
    out = []
    kick_phase = 0.0
    sub_phase = 0.0
    last_beat = -1
    lp_hat = 0.0
    for i in range(n):
        t = i / SAMPLE_RATE
        beat_idx = int(t / beat_dur)
        beat_t = t - beat_idx * beat_dur
        if beat_idx != last_beat:
            kick_phase = 0.0
            last_beat = beat_idx
        kick_freq = 44.0 + 118.0 * math.exp(-beat_t * 28.0)
        kick_phase += 2.0 * math.pi * kick_freq / SAMPLE_RATE
        kick_env = math.exp(-beat_t * 9.5)
        kick = math.sin(kick_phase) * kick_env * 0.92
        click = math.exp(-beat_t * 120.0) * math.sin(2.0 * math.pi * 1900.0 * beat_t) * 0.22

        # Sidechained warm club sub-bass sitting between kicks.
        sidechain = min(1.0, beat_t / 0.11) ** 1.6
        sub_note = 55.0 if beat_idx < 2 else (49.0 if beat_idx == 2 else 65.41)
        sub_phase += 2.0 * math.pi * sub_note / SAMPLE_RATE
        sub = (math.sin(sub_phase) + 0.28 * math.sin(2.0 * sub_phase)) * sidechain * 0.42

        # Subtle muffled off-beat hat pulse for club groove.
        off_t = abs(beat_t - beat_dur * 0.5)
        hat_env = math.exp(-off_t * 48.0)
        lp_hat = lp_hat * 0.55 + rng.uniform(-1.0, 1.0) * 0.45
        hat = lp_hat * hat_env * 0.16

        fade = min(1.0, t / 0.015, (dur - t) / 0.05)
        out.append(math.tanh((kick + click + sub + hat) * 1.15) * fade * 0.88)
    return out


def gen_shell_casing():
    """Crisp metallic brass shell casing bounce (0.25 s)."""
    dur = 0.25
    n = int(SAMPLE_RATE * dur)
    rng = random.Random(409)
    bounces = [(0.008, 1.0, 52.0), (0.088, 0.56, 60.0), (0.155, 0.34, 68.0), (0.206, 0.18, 76.0)]
    out = []
    for i in range(n):
        t = i / SAMPLE_RATE
        sample = 0.0
        for start, amp, decay in bounces:
            dt = t - start
            if dt >= 0.0:
                env = math.exp(-dt * decay)
                ring = (
                    math.sin(2.0 * math.pi * 5420.0 * dt) * 0.52
                    + math.sin(2.0 * math.pi * 7190.0 * dt) * 0.34
                    + math.sin(2.0 * math.pi * 9460.0 * dt) * 0.22
                )
                tick = rng.uniform(-1.0, 1.0) * math.exp(-dt * 220.0) * 0.45
                sample += (ring + tick) * env * amp
        out.append(sample * 0.78)
    return out


def gen_explosion_heavy():
    """Cinematic deep sub boom + shockwave + debris crackle (1.3 s)."""
    dur = 1.3
    n = int(SAMPLE_RATE * dur)
    rng = random.Random(911)
    out = []
    sub_phase = 0.0
    lp_roar = 0.0
    lp_rumble = 0.0
    for i in range(n):
        t = i / SAMPLE_RATE
        sub_freq = 28.0 + 92.0 * math.exp(-t * 8.5)
        sub_phase += 2.0 * math.pi * sub_freq / SAMPLE_RATE
        sub = math.sin(sub_phase) * math.exp(-t * 2.4) * 0.95

        noise = rng.uniform(-1.0, 1.0)
        lp_roar = lp_roar * 0.80 + noise * 0.20
        lp_rumble = lp_rumble * 0.94 + noise * 0.06
        blast = noise * math.exp(-t * 16.0) * 0.72
        roar = lp_roar * math.exp(-t * 3.1) * 0.9
        rumble = lp_rumble * math.exp(-t * 1.9) * 1.15

        debris = 0.0
        if 0.10 < t < 1.18 and rng.random() < 0.012 * math.exp(-(t - 0.10) * 1.6):
            debris = rng.uniform(-0.9, 0.9) * math.exp(-(t - 0.10) * 1.4)

        fade = min(1.0, t / 0.004, (dur - t) / 0.14)
        out.append(math.tanh((sub + blast + roar + rumble + debris) * 1.25) * fade * 0.92)
    return out


def main():
    tmp_dir = tempfile.mkdtemp(prefix="vidaloca_audio_")
    try:
        try:
            if hasattr(unreal, "EditorAssetLibrary") and not unreal.EditorAssetLibrary.does_directory_exist(DEST_PATH):
                unreal.EditorAssetLibrary.make_directory(DEST_PATH)
        except Exception:
            pass

        assets = {
            "SFX_Gun_Pistol": gen_gunshot(0.28, 190.0, 13.0, 0.55),
            "SFX_Gun_Magnum": gen_gunshot(0.42, 125.0, 8.5, 0.95),
            "SFX_Gun_Rifle": gen_gunshot(0.22, 230.0, 16.0, 0.48),
            "SFX_Gun_Shotgun": gen_gunshot(0.48, 95.0, 6.8, 1.05),
            "SFX_Reload_Click": gen_reload(),
            "SFX_Melee_Whoosh": gen_melee_whoosh(),
            "SFX_Melee_Punch": gen_melee_impact(False),
            "SFX_Melee_Kick": gen_melee_impact(True),
            "SFX_Blood_Impact": gen_blood_impact(),
            "SFX_Car_Crash": gen_car_crash(),
            "SFX_Car_Drift": gen_car_drift(),
            "SFX_Slot_Spin": gen_slot_spin(),
            "SFX_Casino_Win": gen_chime([523.25, 659.25, 783.99, 1046.5], 0.10, 0.65),
            "SFX_Secret_Discover": gen_chime([392.0, 493.88, 587.33, 783.99, 987.77], 0.12, 0.72),
            "AMB_Spain_City_Night": gen_city_ambience(),
            "SFX_Police_Siren": gen_police_siren(),
            "SFX_Engine_Rev": gen_engine_rev(),
            "SFX_Nightclub_Bass": gen_nightclub_bass(),
            "SFX_Shell_Casing": gen_shell_casing(),
            "SFX_Explosion_Heavy": gen_explosion_heavy(),
        }

        tasks = []
        for name, samples in assets.items():
            wav_path = os.path.join(tmp_dir, f"{name}.wav")
            write_wav(wav_path, samples)
            task = unreal.AssetImportTask()
            task.filename = wav_path
            task.destination_path = DEST_PATH
            task.destination_name = name
            task.automated = True
            task.save = True
            task.replace_existing = True
            tasks.append(task)

        unreal.AssetToolsHelpers.get_asset_tools().import_asset_tasks(tasks)
        unreal.log(f"[VidaLoca Audio] Imported {len(tasks)} HD 48kHz WAV assets into {DEST_PATH}")
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)


if __name__ == "__main__":
    main()
