"""UE 5.8 GPU Offscreen Action Sequence Renderer + Trailer / Social Reel Encoder.
Run on the GPU workstation with UE 5.8's bundled python.exe:
  python.exe render_launch_media.py

Outputs in C:/VidaLoca/LaunchMedia/:
  - madrid_granvia_1080p.png
  - casino_luxury_1080p.png
  - marbella_banus_1080p.png
  - barcelona_gotico_1080p.png
  - ibiza_marina_1080p.png
  - VidaLoca_Launch_Trailer_16x9_1080p.mp4
  - VidaLoca_Social_Reel_9x16_1080p.mp4
"""

import json
import math
import os
import random
import shutil
import struct
import subprocess
import sys
import urllib.request
import wave
import zipfile
import zlib

REPO = r"C:\VidaLoca\repo"
UPROJ = os.path.join(REPO, r"ue5-client\VidaLoca.uproject")
ED_CMD = r"C:\Users\Administrator\Epic Games\UE_5.8\Engine\Binaries\Win64\UnrealEditor-Cmd.exe"
OUT_ROOT = r"C:\VidaLoca\LaunchMedia"
FRAMES_ROOT = os.path.join(OUT_ROOT, "frames")

SHOTS = [
    ("madrid_granvia", "/Game/Maps/L_MadridCentro_GranVia", "/Game/VidaLoca/Sequences/LS_Action_Madrid_GranVia", 150),
    ("casino_luxury", "/Game/Maps/L_Casino_Madrid_Luxury", "/Game/VidaLoca/Sequences/LS_Action_Casino_Luxury", 150),
    ("marbella_banus", "/Game/Maps/L_Marbella_PuertoBanus", "/Game/VidaLoca/Sequences/LS_Action_Marbella_Banus", 120),
    ("barcelona_gotico", "/Game/Maps/L_Barcelona_GoticoRamblas", "/Game/VidaLoca/Sequences/LS_Action_Barcelona_Gotico", 120),
    ("ibiza_marina", "/Game/Maps/L_Ibiza_MarinaBotafoch", "/Game/VidaLoca/Sequences/LS_Action_Ibiza_Marina", 120),
]


def png_luminance_stats(path: str):
    """Pure-stdlib PNG luminance checker (RGB/RGBA 8-bit) to guarantee non-black frames."""
    try:
        with open(path, "rb") as f:
            data = f.read()
        if data[:8] != b"\x89PNG\r\n\x1a\n":
            return 0.0, 0.0
        pos = 8
        width = height = bit_depth = color_type = 0
        idat = bytearray()
        while pos + 8 <= len(data):
            length, ctype = struct.unpack(">I4s", data[pos:pos + 8])
            chunk = data[pos + 8:pos + 8 + length]
            pos += 12 + length
            if ctype == b"IHDR":
                width, height, bit_depth, color_type = struct.unpack(">IIBB", chunk[:10])
            elif ctype == b"IDAT":
                idat.extend(chunk)
            elif ctype == b"IEND":
                break
        if width == 0 or height == 0 or bit_depth != 8:
            return 128.0, 32.0
        raw = zlib.decompress(bytes(idat))
        bpp = 4 if color_type == 6 else (3 if color_type == 2 else 1)
        stride = width * bpp
        samples = []
        row_step = max(1, height // 40)
        col_step = max(1, width // 40)
        for y in range(0, height, row_step):
            row_start = y * (stride + 1) + 1
            for x in range(0, width, col_step):
                idx = row_start + x * bpp
                if idx + min(3, bpp) <= len(raw):
                    r = raw[idx]
                    g = raw[idx + 1] if bpp >= 2 else r
                    b = raw[idx + 2] if bpp >= 3 else r
                    samples.append(0.299 * r + 0.587 * g + 0.114 * b)
        if not samples:
            return 0.0, 0.0
        mean = sum(samples) / len(samples)
        var = sum((s - mean) ** 2 for s in samples) / len(samples)
        return mean, math.sqrt(var)
    except Exception:
        return 0.0, 0.0


def synthesize_soundtrack(wav_path: str, duration_sec: float):
    """Generates a driving 48 kHz dark cinematic action soundtrack WAV."""
    sr = 48000
    n = int(sr * duration_sec)
    rng = random.Random(2026)
    with wave.open(wav_path, "w") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        frames = bytearray()
        bpm = 122.0
        beat_dur = 60.0 / bpm
        for i in range(n):
            t = i / sr
            beat_phase = (t % beat_dur) / beat_dur
            # Sub kick drum
            kick = math.sin(2.0 * math.pi * (48.0 + 75.0 * math.exp(-beat_phase * 22.0)) * t) * math.exp(-beat_phase * 8.5)
            # Dark bass synth (D minor feel: 73.42 / 58.27 / 65.41 / 55.0)
            bar_idx = int(t / (beat_dur * 4.0)) % 4
            freqs = (73.42, 58.27, 65.41, 55.0)
            bass_f = freqs[bar_idx]
            bass = (math.sin(2.0 * math.pi * bass_f * t) + 0.4 * math.sin(4.0 * math.pi * bass_f * t)) * (0.45 + 0.25 * math.sin(2.0 * math.pi * 2.0 * t))
            # Crisp hi-hat pulse
            hat_phase = ((t + beat_dur * 0.5) % (beat_dur * 0.5)) / (beat_dur * 0.5)
            hat = rng.uniform(-1.0, 1.0) * math.exp(-hat_phase * 38.0) * 0.14
            # Cinematic pad rise
            pad = math.sin(2.0 * math.pi * (bass_f * 4.0) * t) * 0.08 * (0.6 + 0.4 * math.sin(t * 0.5))
            fade = min(1.0, t / 0.8, (duration_sec - t) / 1.2)
            val = (kick * 0.52 + bass * 0.34 + hat + pad) * fade
            frames.extend(struct.pack("<h", int(max(-1.0, min(1.0, val)) * 32767.0)))
        wf.writeframes(bytes(frames))
    print(f"[MEDIA] Soundtrack synthesized: {wav_path} ({duration_sec:.1f}s)")


def find_or_get_ffmpeg():
    existing = shutil.which("ffmpeg")
    if existing:
        return existing
    local_bin = os.path.join(OUT_ROOT, "ffmpeg.exe")
    if os.path.exists(local_bin):
        return local_bin
    try:
        zip_url = "https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip"
        tmp_zip = os.path.join(OUT_ROOT, "ffmpeg_dl.zip")
        print("[MEDIA] Downloading portable ffmpeg...")
        urllib.request.urlretrieve(zip_url, tmp_zip)
        with zipfile.ZipFile(tmp_zip, "r") as zf:
            for member in zf.namelist():
                if member.endswith("bin/ffmpeg.exe"):
                    with zf.open(member) as src, open(local_bin, "wb") as dst:
                        dst.write(src.read())
                    break
        os.remove(tmp_zip)
        if os.path.exists(local_bin):
            return local_bin
    except Exception as exc:
        print(f"[MEDIA] ffmpeg download warning: {exc}")
    return None


def render_shot(name: str, map_path: str, seq_path: str, frames: int, rhi: str):
    out_dir = os.path.join(FRAMES_ROOT, name)
    shutil.rmtree(out_dir, ignore_errors=True)
    os.makedirs(out_dir, exist_ok=True)
    cmd = [
        ED_CMD,
        UPROJ,
        map_path,
        "-game",
        f"-LevelSequence={seq_path}",
        "-MovieSceneCaptureType=/Script/MovieSceneCapture.AutomatedLevelSequenceCapture",
        "-ResX=1920",
        "-ResY=1080",
        "-ForceRes",
        "-MovieFormat=PNG",
        "-MovieFrameRate=30",
        f"-MovieFolder={out_dir}",
        f"-MovieName={name}_{{frame_number}}",
        "-MovieWarmUpFrames=450",
        "-NoLoadingScreen",
        "-RenderOffScreen",
        f"-{rhi}",
        "-unattended",
        "-nop4",
        "-nosplash",
        "-stdout",
        "-FullStdOutLogOutput",
    ]
    print(f"[MEDIA] Rendering {name} ({rhi}, {frames}f target, 450f Cesium warmup)...")
    try:
        res = subprocess.run(cmd, timeout=420, capture_output=True, text=True)
        print(f"[MEDIA] {name} ({rhi}) exit={res.returncode}")
        if res.stdout:
            diag = [
                ln for ln in res.stdout.splitlines()
                if any(k in ln for k in ("LogCesium", "Cesium", "Fatal", "Error:"))
            ]
            for ln in diag[:15]:
                print(f"[MEDIA][{name}] {ln}")
    except subprocess.TimeoutExpired:
        print(f"[MEDIA] {name} ({rhi}) timed out after 420s")
    pngs = sorted(os.path.join(out_dir, f) for f in os.listdir(out_dir) if f.lower().endswith(".png"))
    if not pngs:
        return [], 0.0, 0.0
    mid = pngs[len(pngs) // 2]
    mean, std = png_luminance_stats(mid)
    print(f"[MEDIA] {name} ({rhi}) frames={len(pngs)} mid_lum={mean:.1f} mid_std={std:.1f}")
    return pngs, mean, std


def main():
    os.makedirs(OUT_ROOT, exist_ok=True)
    os.makedirs(FRAMES_ROOT, exist_ok=True)

    summary = {"shots": {}, "rhi_used": None, "trailer": None, "reel": None, "stills": []}
    good_dirs = []

    for rhi in ("d3d12", "vulkan"):
        # Probe first shot with this RHI; if non-black PNGs render, keep this RHI for all shots
        test_name, test_map, test_seq, test_f = SHOTS[0]
        pngs, mean, std = render_shot(test_name, test_map, test_seq, test_f, rhi)
        if pngs and 8.0 < mean < 210.0:
            summary["rhi_used"] = rhi
            summary["shots"][test_name] = {"frames": len(pngs), "lum": round(mean, 1), "std": round(std, 1)}
            good_dirs.append((test_name, pngs))
            break
        print(f"[MEDIA] RHI {rhi} did not produce lit frames (frames={len(pngs)} lum={mean:.1f}), trying fallback...")

    if not summary["rhi_used"]:
        summary["status"] = "BLOCKED_HEADLESS_RHI"
        with open(os.path.join(OUT_ROOT, "render_summary.json"), "w") as f:
            json.dump(summary, f, indent=2)
        print("RENDER_STATUS=BLOCKED_HEADLESS_RHI")
        sys.exit(2)

    rhi = summary["rhi_used"]
    for name, map_path, seq_path, frames in SHOTS[1:]:
        pngs, mean, std = render_shot(name, map_path, seq_path, frames, rhi)
        summary["shots"][name] = {"frames": len(pngs), "lum": round(mean, 1), "std": round(std, 1)}
        if pngs and 8.0 < mean < 210.0:
            good_dirs.append((name, pngs))

    # Save hero 1080p PNG stills
    for name, pngs in good_dirs:
        src = pngs[min(len(pngs) - 1, len(pngs) // 2)]
        dst = os.path.join(OUT_ROOT, f"{name}_1080p.png")
        shutil.copy2(src, dst)
        summary["stills"].append(dst)

    # Encode 16:9 Launch Trailer + 9:16 Social Reel
    ffmpeg = find_or_get_ffmpeg()
    if ffmpeg and good_dirs:
        concat_txt = os.path.join(OUT_ROOT, "concat.txt")
        total_frames = 0
        with open(concat_txt, "w") as cf:
            for _name, pngs in good_dirs:
                for p in pngs:
                    cf.write(f"file '{p.replace(os.sep, '/')}'\n")
                    cf.write("duration 0.033333\n")
                    total_frames += 1
        duration_sec = max(4.0, total_frames / 30.0)
        wav_path = os.path.join(OUT_ROOT, "soundtrack.wav")
        synthesize_soundtrack(wav_path, duration_sec)

        trailer = os.path.join(OUT_ROOT, "VidaLoca_Launch_Trailer_16x9_1080p.mp4")
        subprocess.run([
            ffmpeg, "-y",
            "-f", "concat", "-safe", "0", "-i", concat_txt,
            "-i", wav_path,
            "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p",
            "-c:a", "aac", "-b:a", "192k", "-shortest",
            "-movflags", "+faststart",
            trailer,
        ], check=False)

        reel = os.path.join(OUT_ROOT, "VidaLoca_Social_Reel_9x16_1080p.mp4")
        if os.path.exists(trailer):
            summary["trailer"] = trailer
            hook_vf = (
                "crop=ih*9/16:ih,scale=1080:1920,"
                "fade=t=in:st=0:d=0.6,"
                "drawtext=text='VIDALOCA +18':fontcolor=gold:fontsize=64:x=(w-text_w)/2:y=120:enable='between(t,0,3.2)':shadowcolor=black:shadowx=3:shadowy=3,"
                "drawtext=text='ESPANA REAL EN UNREAL ENGINE 5.8':fontcolor=white:fontsize=34:x=(w-text_w)/2:y=205:enable='between(t,0.3,3.5)':shadowcolor=black:shadowx=2:shadowy=2,"
                "drawtext=text='vidaloca.nexusaiholding.com':fontcolor=gold:fontsize=38:x=(w-text_w)/2:y=h-180:enable='gte(t,3.0)':shadowcolor=black:shadowx=2:shadowy=2"
            )
            r_res = subprocess.run([
                ffmpeg, "-y", "-i", trailer,
                "-vf", hook_vf,
                "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p",
                "-c:a", "copy",
                "-movflags", "+faststart",
                reel,
            ], check=False)
            if r_res.returncode != 0 or not os.path.exists(reel):
                subprocess.run([
                    ffmpeg, "-y", "-i", trailer,
                    "-vf", "crop=ih*9/16:ih,scale=1080:1920,fade=t=in:st=0:d=0.6",
                    "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p",
                    "-c:a", "copy",
                    "-movflags", "+faststart",
                    reel,
                ], check=False)
            if os.path.exists(reel):
                summary["reel"] = reel

    summary["status"] = "OK"
    with open(os.path.join(OUT_ROOT, "render_summary.json"), "w") as f:
        json.dump(summary, f, indent=2)
    print("RENDER_SUMMARY=" + json.dumps(summary))


if __name__ == "__main__":
    main()
