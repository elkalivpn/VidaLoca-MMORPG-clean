"""UE 5.8 Offline Audio DSP Generator & Importer:
Synthesizes 15 crisp 48 kHz 16-bit mono WAV SFX & ambience assets using pure Python stdlib
and imports them cleanly into /Game/VidaLoca/Audio/.
"""

import math
import os
import random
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


def main():
    tmp_dir = tempfile.mkdtemp(prefix="vidaloca_audio_")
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


if __name__ == "__main__":
    main()
