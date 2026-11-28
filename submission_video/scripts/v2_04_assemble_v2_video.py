"""
Assemble RouteRight_AI_Final_Demo_V2.mp4 (Full HD 1920x1080, 30 FPS, H.264 + AAC stereo)
with:
- Real privacy-safe Bengaluru road photographs in Scene 1 & Scene 3
- Indian English narration (en-IN-PrabhatNeural)
- Crystal-clear, non-overlapping real application voices (EN & KN navigation in Scene 4;
  EN advance warning, KN proximity alert, EN passed, EN cleared in Scene 5;
  EN, KN, HI emergency audio in Scene 6)
- Background music cleanly ducked during every spoken announcement
- Consistent loudness normalization with zero clipping
- Accurate burned-in subtitles matching RouteRight_AI_Subtitles_V2.srt
- Preserves original RouteRight_AI_Final_Demo.mp4 untouched!
"""
import json
import subprocess
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
import imageio_ffmpeg

ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = ROOT / "submission_video"
WORK_V2 = OUT_DIR / "work_v2"
CLIPS_V2 = WORK_V2 / "clips"
GFX_V2 = WORK_V2 / "gfx"
AUDIO_V2 = WORK_V2 / "audio"
REC_DIR = OUT_DIR / "recordings"
OLD_GFX = OUT_DIR / "work" / "gfx"
OLD_MUSIC = OUT_DIR / "work" / "audio" / "bg_music.wav"
CLIPS_V2.mkdir(parents=True, exist_ok=True)

FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
W, H, FPS = 1920, 1080, 30


def run_ff(args: list[str], label: str) -> None:
    print(f"[ffmpeg] {label} ...")
    res = subprocess.run([FFMPEG, "-y", "-hide_banner", "-loglevel", "error", *args], capture_output=True, text=True)
    if res.returncode != 0:
        print(f"FFMPEG ERROR ({label}):\n{res.stderr}")
        raise RuntimeError(f"FFmpeg failed on {label}")


def probe_duration(path: Path) -> float:
    res = subprocess.run([FFMPEG, "-i", str(path)], capture_output=True, text=True, check=False)
    for line in res.stderr.splitlines():
        if "Duration:" in line:
            part = line.split("Duration:")[1].split(",")[0].strip()
            h, m, s = part.split(":")
            return int(h) * 3600 + int(m) * 60 + float(s)
    return 0.0


def load_font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont:
    cands = ["C:/Windows/Fonts/segoeuib.ttf", "C:/Windows/Fonts/arialbd.ttf"] if bold else ["C:/Windows/Fonts/segoeui.ttf", "C:/Windows/Fonts/arial.ttf"]
    for p in cands:
        if Path(p).exists():
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()


def make_badge_overlay(filename: str, chapter: str, right_badge: str | None = None, right_color=(185, 28, 28, 230)) -> Path:
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    f_ch = load_font(22, bold=True)
    tb = d.textbbox((0, 0), chapter, font=f_ch)
    pw = (tb[2] - tb[0]) + 44
    px = (W - pw) // 2
    py = 14
    d.rounded_rectangle([px, py, px + pw, py + 44], radius=22, fill=(15, 23, 42, 220), outline=(96, 165, 250, 210), width=2)
    d.text((px + 22, py + 8), chapter, font=f_ch, fill=(241, 245, 249, 255))

    if right_badge:
        f_sim = load_font(20, bold=True)
        sb = d.textbbox((0, 0), right_badge, font=f_sim)
        sw = (sb[2] - sb[0]) + 38
        sx = W - sw - 28
        sy = 78
        d.rounded_rectangle([sx, sy, sx + sw, sy + 40], radius=20, fill=right_color, outline=(255, 255, 255, 210), width=2)
        d.text((sx + 19, sy + 7), right_badge, font=f_sim, fill=(255, 255, 255, 255))

    out = GFX_V2 / filename
    img.save(out)
    return out


def build_v2_scene1(target_dur: float) -> Path:
    """Scene 1 using REAL privacy-safe Bengaluru road photos + RouteRight AI branded reveal."""
    d1, d2 = 6.5, 6.5
    d3 = round(target_dur - (d1 + d2 - 1.0), 2)
    parts = [
        (GFX_V2 / "v2_s1_real1.png", d1, CLIPS_V2 / "s1_p1.mp4"),
        (GFX_V2 / "v2_s1_real2.png", d2, CLIPS_V2 / "s1_p2.mp4"),
        (OLD_GFX / "scene1_brand.png", d3, CLIPS_V2 / "s1_p3.mp4"),
    ]
    for img_p, dur, out_p in parts:
        frames = int(round(dur * FPS))
        vf = (
            f"scale=2048:1152,"
            f"zoompan=z='min(zoom+0.0005,1.07)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d={frames}:s={W}x{H}:fps={FPS},"
            f"format=yuv420p"
        )
        run_ff(["-loop", "1", "-i", str(img_p), "-t", f"{dur:.2f}", "-vf", vf, "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", str(out_p)], f"V2 Scene1 {out_p.name}")

    out = CLIPS_V2 / "scene1.mp4"
    off1 = d1 - 0.5
    off2 = off1 + d2 - 0.5
    fc = (
        f"[0:v][1:v]xfade=transition=fade:duration=0.5:offset={off1:.2f}[v01];"
        f"[v01][2:v]xfade=transition=fade:duration=0.5:offset={off2:.2f},format=yuv420p[vout]"
    )
    run_ff(
        ["-i", str(parts[0][2]), "-i", str(parts[1][2]), "-i", str(parts[2][2]), "-filter_complex", fc, "-map", "[vout]", "-r", str(FPS), "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", str(out)],
        "V2 Scene1 concat",
    )
    return out


def build_recorded_scene(rec_name: str, out_name: str, target_dur: float, overlay_png: Path | None = None, extra_overlay_png: Path | None = None) -> Path:
    src = REC_DIR / f"{rec_name}.webm"
    if not src.exists():
        raise FileNotFoundError(f"Missing screen recording: {src}")
    raw_dur = probe_duration(src)
    trim_start = 1.2 if raw_dur > 8.0 else 0.0
    usable = max(1.0, raw_dur - trim_start)
    pts_factor = max(0.65, min(1.45, target_dur / usable))

    out = CLIPS_V2 / out_name
    inputs = ["-ss", f"{trim_start:.2f}", "-i", str(src)]
    vf_chain = f"[0:v]setpts={pts_factor:.4f}*PTS,scale={W}:{H}:force_original_aspect_ratio=decrease,pad={W}:{H}:(ow-iw)/2:(oh-ih)/2:color=0x0f172a,fps={FPS}"

    if overlay_png and extra_overlay_png:
        inputs += ["-i", str(overlay_png), "-i", str(extra_overlay_png)]
        fc = f"{vf_chain}[base];[base][1:v]overlay=0:0[o1];[o1][2:v]overlay=0:0,tpad=stop_mode=clone:stop_duration=15,trim=duration={target_dur:.2f},setpts=PTS-STARTPTS,format=yuv420p[vout]"
    elif overlay_png:
        inputs += ["-i", str(overlay_png)]
        fc = f"{vf_chain}[base];[base][1:v]overlay=0:0,tpad=stop_mode=clone:stop_duration=15,trim=duration={target_dur:.2f},setpts=PTS-STARTPTS,format=yuv420p[vout]"
    else:
        fc = f"{vf_chain},tpad=stop_mode=clone:stop_duration=15,trim=duration={target_dur:.2f},setpts=PTS-STARTPTS,format=yuv420p[vout]"

    run_ff(
        [*inputs, "-filter_complex", fc, "-map", "[vout]", "-t", f"{target_dur:.2f}", "-r", str(FPS), "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", str(out)],
        f"V2 {out_name} (raw={raw_dur:.1f}s -> {target_dur:.2f}s)",
    )
    return out


def build_v2_scene7(target_dur: float) -> Path:
    out = CLIPS_V2 / "scene7.mp4"
    frames = int(round(target_dur * FPS))
    fade_st = max(1.0, target_dur - 1.2)
    vf = (
        f"scale=2048:1152,"
        f"zoompan=z='min(zoom+0.00035,1.05)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d={frames}:s={W}x{H}:fps={FPS},"
        f"fade=t=out:st={fade_st:.2f}:d=1.2,format=yuv420p"
    )
    run_ff(
        ["-loop", "1", "-i", str(GFX_V2 / "v2_scene7_closing.png"), "-t", f"{target_dur:.2f}", "-vf", vf, "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", str(out)],
        "V2 Scene7 closing",
    )
    return out


def build_v2_master_audio(audio_meta: dict, total_dur: float) -> Path:
    """
    Build crystal-clear, strictly non-overlapping audio mix:
    - Combine all narrator VOs + all real app voice clips into a single clean speech bus
      (guaranteed zero overlap by construction in v2_02_generate_v2_audio_and_graphics.py!)
    - Sidechain-duck background music under speech so music gently drops whenever ANY
      narrator OR application voice is speaking, and rises softly in pauses.
    - Apply gentle limiter so zero clipping occurs.
    """
    scene_order = ["scene1", "scene2", "scene3", "scene4", "scene5", "scene6", "scene7"]
    inputs = ["-i", str(OLD_MUSIC)]  # 0 = music
    filter_parts = []
    speech_labels = []
    idx = 1

    for sid in scene_order:
        sc = audio_meta["scenes"][sid]
        s_start = sc["scene_start"]
        # Narrator VO
        vo_ms = int(round((s_start + sc["narration_delay"]) * 1000))
        inputs += ["-i", sc["wav"]]
        filter_parts.append(f"[{idx}:a]adelay={vo_ms}|{vo_ms},volume=1.0[vo_{sid}]")
        speech_labels.append(f"[vo_{sid}]")
        idx += 1

        # Real application audio clips (non-overlapping, clearly audible at 1.12x gain!)
        for ci, ac in enumerate(sc.get("app_clips", [])):
            ac_ms = int(round((s_start + ac["rel_start"]) * 1000))
            inputs += ["-i", ac["wav"]]
            filter_parts.append(f"[{idx}:a]adelay={ac_ms}|{ac_ms},volume=1.12[app_{sid}_{ci}]")
            speech_labels.append(f"[app_{sid}_{ci}]")
            idx += 1

    # Mix all speech onto a single bus and split for sidechain ducking
    sp_in = "".join(speech_labels)
    filter_parts.append(
        f"{sp_in}amix=inputs={len(speech_labels)}:duration=longest:dropout_transition=0:normalize=0,apad=whole_dur={total_dur:.2f}[speech_raw]"
    )
    filter_parts.append("[speech_raw]asplit=2[speech_main][speech_sc]")
    filter_parts.append(
        f"[0:a]atrim=duration={total_dur:.2f},volume=0.14[music_base]"
    )
    # Duck background music down cleanly whenever narrator OR app voice speaks
    filter_parts.append(
        "[music_base][speech_sc]sidechaincompress=threshold=0.02:ratio=6:attack=40:release=350:makeup=1[music_ducked]"
    )
    filter_parts.append(
        "[music_ducked][speech_main]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.94[aout]"
    )

    out_audio = AUDIO_V2 / "master_mix_v2.wav"
    run_ff(
        [*inputs, "-filter_complex", ";".join(filter_parts), "-map", "[aout]", "-ar", "48000", "-ac", "2", "-t", f"{total_dur:.2f}", str(out_audio)],
        "V2 Master Audio Mix (Indian EN VO + Audible App Voices + Sidechain-Ducked Music)",
    )
    return out_audio


def main() -> None:
    audio_meta = json.loads((AUDIO_V2 / "audio_meta_v2.json").read_text(encoding="utf-8"))
    xfade = audio_meta["xfade"]
    scenes_m = audio_meta["scenes"]

    ov_s2 = make_badge_overlay("ov_s2.png", "02 · VEHICLE AWARENESS")
    ov_s3 = make_badge_overlay("ov_s3.png", "03 · GEMINI ROAD INTELLIGENCE", "REAL BENGALURU ROAD PHOTOS", (37, 99, 235, 230))
    ov_s4 = make_badge_overlay("ov_s4.png", "04 · INTELLIGENT NAVIGATION", "LIVE APP VOICE GUIDANCE", (5, 150, 105, 230))
    ov_s5 = make_badge_overlay("ov_s5.png", "05 · SMART EMERGENCY CORRIDOR", "SIMULATION · TARGETED ALERTS", (185, 28, 28, 235))
    ov_s6 = make_badge_overlay("ov_s6.png", "06 · MULTILINGUAL ACCESSIBILITY")

    s1 = build_v2_scene1(scenes_m["scene1"]["target_duration"])
    s2 = build_recorded_scene("scene2_vehicle_aware", "scene2.mp4", scenes_m["scene2"]["target_duration"], ov_s2)
    s3 = build_recorded_scene("v2_scene3_real_road_scan", "scene3.mp4", scenes_m["scene3"]["target_duration"], ov_s3)
    s4 = build_recorded_scene("scene3_navigation", "scene4.mp4", scenes_m["scene4"]["target_duration"], ov_s4)
    s5 = build_recorded_scene("v2_scene5_targeted_corridor", "scene5.mp4", scenes_m["scene5"]["target_duration"], ov_s5)
    s6 = build_recorded_scene("scene6_multilingual", "scene6.mp4", scenes_m["scene6"]["target_duration"], ov_s6, GFX_V2 / "v2_scene6_lang_overlay.png")
    s7 = build_v2_scene7(scenes_m["scene7"]["target_duration"])

    clips = [s1, s2, s3, s4, s5, s6, s7]
    durs = [scenes_m[f"scene{i}"]["target_duration"] for i in range(1, 8)]

    inputs = []
    for c in clips:
        inputs += ["-i", str(c)]

    fc_lines = []
    offset = durs[0] - xfade
    prev = "[0:v]"
    for i in range(1, len(clips)):
        nxt = f"[{i}:v]"
        out_lbl = "[v_concat]" if i == len(clips) - 1 else f"[vx{i}]"
        fc_lines.append(f"{prev}{nxt}xfade=transition=fade:duration={xfade}:offset={offset:.2f}{out_lbl}")
        prev = out_lbl
        if i < len(clips) - 1:
            offset += durs[i] - xfade

    total_dur = round(sum(durs) - xfade * (len(clips) - 1), 2)
    master_video = WORK_V2 / "master_video_v2_nosub.mp4"
    run_ff(
        [*inputs, "-filter_complex", ";".join(fc_lines), "-map", "[v_concat]", "-r", str(FPS), "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p", str(master_video)],
        f"V2 Concat 7 scenes ({total_dur:.2f}s)",
    )

    master_audio = build_v2_master_audio(audio_meta, total_dur)

    srt_path = OUT_DIR / "RouteRight_AI_Subtitles_V2.srt"
    srt_esc = str(srt_path).replace("\\", "/").replace(":", "\\:")
    style = "FontName=Segoe UI,FontSize=18,PrimaryColour=&H00FFFFFF,OutlineColour=&H00000000,BackColour=&H96000000,BorderStyle=4,Outline=1,Shadow=0,MarginV=26,Alignment=2"

    final_mp4 = OUT_DIR / "RouteRight_AI_Final_Demo_V2.mp4"
    run_ff(
        [
            "-i", str(master_video),
            "-i", str(master_audio),
            "-vf", f"subtitles='{srt_esc}':force_style='{style}'",
            "-map", "0:v:0", "-map", "1:a:0",
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p",
            "-r", str(FPS),
            "-c:a", "aac", "-b:a", "192k", "-ar", "48000",
            "-movflags", "+faststart",
            str(final_mp4),
        ],
        "V2 Final mux + burned-in subtitles -> RouteRight_AI_Final_Demo_V2.mp4",
    )
    final_dur = probe_duration(final_mp4)
    print(f"\nSUCCESS! V2 Final Video created: {final_mp4}")
    print(f"Duration: {final_dur:.2f}s ({int(final_dur//60)}:{int(final_dur%60):02d}) | Size: {final_mp4.stat().st_size / (1024*1024):.2f} MB")


if __name__ == "__main__":
    main()
