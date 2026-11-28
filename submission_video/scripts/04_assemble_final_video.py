"""
Assemble the final 1920x1080 @ 30 FPS Full HD hackathon demonstration MP4
from generated graphics, real Playwright app recordings, English voice-over,
real bundled multilingual audio samples (EN/KN/HI), subtle background music,
and frame-accurate subtitles.
"""
import json
import subprocess
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
import imageio_ffmpeg

ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = ROOT / "submission_video"
WORK_DIR = OUT_DIR / "work"
CLIPS_DIR = WORK_DIR / "clips"
GFX_DIR = WORK_DIR / "gfx"
AUDIO_WORK = WORK_DIR / "audio"
REC_DIR = OUT_DIR / "recordings"
CLIPS_DIR.mkdir(parents=True, exist_ok=True)

FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
W, H, FPS = 1920, 1080, 30
XFADE = 0.5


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


def make_badge_overlay(filename: str, chapter: str, sim_badge: str | None = None) -> Path:
    """Create a 1920x1080 transparent PNG with a sleek bottom-left chapter pill and optional top-right SIMULATION badge."""
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    f_ch = load_font(22, bold=True)
    tb = d.textbbox((0, 0), chapter, font=f_ch)
    pw = (tb[2] - tb[0]) + 44
    # Top-left subtle pill (above the fold, clear of app header logo by placing bottom-right or top-center)
    # Place top-center so it never obscures RouteRight AI logo (top-left) or Road Scan/Lang (top-right)
    px = (W - pw) // 2
    py = 14
    d.rounded_rectangle([px, py, px + pw, py + 44], radius=22, fill=(15, 23, 42, 215), outline=(96, 165, 250, 200), width=2)
    d.text((px + 22, py + 8), chapter, font=f_ch, fill=(241, 245, 249, 255))

    if sim_badge:
        f_sim = load_font(21, bold=True)
        sb = d.textbbox((0, 0), sim_badge, font=f_sim)
        sw = (sb[2] - sb[0]) + 40
        sx = W - sw - 28
        sy = 78
        d.rounded_rectangle([sx, sy, sx + sw, sy + 42], radius=21, fill=(185, 28, 28, 230), outline=(252, 165, 165, 240), width=2)
        d.text((sx + 20, sy + 7), sim_badge, font=f_sim, fill=(255, 255, 255, 255))

    out = GFX_DIR / filename
    img.save(out)
    return out


def build_scene1() -> Path:
    """Scene 1 (20.0s): 3 Bengaluru road plates with subtle zoom + RouteRight AI branded reveal."""
    parts = [
        (GFX_DIR / "scene1_road1.png", 5.0, CLIPS_DIR / "s1_p1.mp4"),
        (GFX_DIR / "scene1_road2.png", 4.5, CLIPS_DIR / "s1_p2.mp4"),
        (GFX_DIR / "scene1_road3.png", 4.5, CLIPS_DIR / "s1_p3.mp4"),
        (GFX_DIR / "scene1_brand.png", 7.5, CLIPS_DIR / "s1_p4.mp4"),
    ]
    for img_p, dur, out_p in parts:
        frames = int(dur * FPS)
        vf = (
            f"scale=2048:1152,"
            f"zoompan=z='min(zoom+0.00055,1.08)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d={frames}:s={W}x{H}:fps={FPS},"
            f"format=yuv420p"
        )
        run_ff(["-loop", "1", "-i", str(img_p), "-t", str(dur), "-vf", vf, "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", str(out_p)], f"Scene1 {out_p.name}")

    # Crossfade the 4 parts (0.5s each -> 5+4.5+4.5+7.5 - 1.5 = 20.0s exact!)
    out = CLIPS_DIR / "scene1.mp4"
    fc = (
        "[0:v][1:v]xfade=transition=fade:duration=0.5:offset=4.5[v01];"
        "[v01][2:v]xfade=transition=fade:duration=0.5:offset=8.5[v02];"
        "[v02][3:v]xfade=transition=fade:duration=0.5:offset=12.5,format=yuv420p[vout]"
    )
    run_ff(
        [
            "-i", str(parts[0][2]), "-i", str(parts[1][2]),
            "-i", str(parts[2][2]), "-i", str(parts[3][2]),
            "-filter_complex", fc, "-map", "[vout]",
            "-r", str(FPS), "-c:v", "libx264", "-preset", "veryfast", "-crf", "18",
            str(out),
        ],
        "Scene1 concat",
    )
    return out


def build_recorded_scene(rec_name: str, out_name: str, target_dur: float, overlay_png: Path | None = None, extra_overlay_png: Path | None = None) -> Path:
    """Normalize a Playwright screen recording to exact 1920x1080 30fps target_dur with smooth speed fit + overlay."""
    src = REC_DIR / f"{rec_name}.webm"
    if not src.exists():
        raise FileNotFoundError(f"Missing screen recording: {src}")
    raw_dur = probe_duration(src)
    # Trim first 1.2s of initial page load blankness if clip is long enough
    trim_start = 1.2 if raw_dur > 8.0 else 0.0
    usable = max(1.0, raw_dur - trim_start)
    # Compute gentle speed factor (clamped to [0.65, 1.45] so motion always looks natural)
    pts_factor = target_dur / usable
    pts_factor = max(0.68, min(1.42, pts_factor))

    out = CLIPS_DIR / out_name
    inputs = ["-ss", f"{trim_start:.2f}", "-i", str(src)]
    vf_chain = f"[0:v]setpts={pts_factor:.4f}*PTS,scale={W}:{H}:force_original_aspect_ratio=decrease,pad={W}:{H}:(ow-iw)/2:(oh-ih)/2:color=0x0f172a,fps={FPS}"

    if overlay_png and extra_overlay_png:
        inputs += ["-i", str(overlay_png), "-i", str(extra_overlay_png)]
        fc = f"{vf_chain}[base];[base][1:v]overlay=0:0[o1];[o1][2:v]overlay=0:0,tpad=stop_mode=clone:stop_duration=10,trim=duration={target_dur:.2f},setpts=PTS-STARTPTS,format=yuv420p[vout]"
    elif overlay_png:
        inputs += ["-i", str(overlay_png)]
        fc = f"{vf_chain}[base];[base][1:v]overlay=0:0,tpad=stop_mode=clone:stop_duration=10,trim=duration={target_dur:.2f},setpts=PTS-STARTPTS,format=yuv420p[vout]"
    else:
        fc = f"{vf_chain},tpad=stop_mode=clone:stop_duration=10,trim=duration={target_dur:.2f},setpts=PTS-STARTPTS,format=yuv420p[vout]"

    run_ff(
        [*inputs, "-filter_complex", fc, "-map", "[vout]", "-t", f"{target_dur:.2f}", "-r", str(FPS), "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", str(out)],
        f"Build {out_name} (raw={raw_dur:.1f}s -> {target_dur:.1f}s)",
    )
    return out


def build_scene7() -> Path:
    """Scene 7 (13.0s): High-craft closing card with gentle zoom & fade out."""
    out = CLIPS_DIR / "scene7.mp4"
    dur = 13.0
    frames = int(dur * FPS)
    vf = (
        f"scale=2048:1152,"
        f"zoompan=z='min(zoom+0.00035,1.05)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d={frames}:s={W}x{H}:fps={FPS},"
        f"fade=t=out:st=11.8:d=1.2,format=yuv420p"
    )
    run_ff(
        ["-loop", "1", "-i", str(GFX_DIR / "scene7_closing.png"), "-t", str(dur), "-vf", vf, "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", str(out)],
        "Scene7 closing",
    )
    return out


def build_master_audio(audio_meta: dict, total_dur: float) -> Path:
    """
    Mix:
    - All 7 scene voice-overs at exact scene_start + narration_delay
    - Scene 6 real bundled audio samples (EN, KN, HI) AFTER Scene 6 narrator finishes (no overlap!)
    - Subtle ambient background music ducked cleanly underneath
    """
    scene_order = ["scene1", "scene2", "scene3", "scene4", "scene5", "scene6", "scene7"]
    starts = {}
    cursor = 0.0
    for i, sid in enumerate(scene_order):
        starts[sid] = cursor
        cursor += audio_meta["scenes"][sid]["target_duration"] - (XFADE if i < len(scene_order) - 1 else 0.0)

    inputs = ["-i", str(AUDIO_WORK / "bg_music.wav")]  # input 0 = music
    filter_parts = [f"[0:a]atrim=duration={total_dur:.2f},volume=0.13[music]"]
    mix_labels = ["[music]"]

    idx = 1
    for sid in scene_order:
        sc = audio_meta["scenes"][sid]
        delay_ms = int(round((starts[sid] + sc["narration_delay"]) * 1000))
        inputs += ["-i", sc["wav"]]
        filter_parts.append(f"[{idx}:a]adelay={delay_ms}|{delay_ms},volume=1.0[vo_{sid}]")
        mix_labels.append(f"[vo_{sid}]")
        idx += 1

    # Scene 6 real bundled multilingual audio samples (NO narrator overlap!)
    s6_start = starts["scene6"]
    s6_vo_end = s6_start + audio_meta["scenes"]["scene6"]["narration_delay"] + audio_meta["scenes"]["scene6"]["vo_duration"]
    sample_cursor = max(s6_start + 10.2, s6_vo_end + 0.35)
    samples = [
        ROOT / "public" / "audio" / "emergency" / "en_advance_warning.mp3",
        ROOT / "public" / "audio" / "emergency" / "kn_advance_warning.mp3",
        ROOT / "public" / "audio" / "emergency" / "hi_advance_warning.mp3",
    ]
    for s_i, sp in enumerate(samples):
        if sp.exists():
            d_ms = int(round(sample_cursor * 1000))
            inputs += ["-i", str(sp)]
            # Trim each sample cleanly to max 3.0s so all 3 fit cleanly before Scene 7!
            filter_parts.append(
                f"[{idx}:a]aresample=48000,aformat=channel_layouts=stereo,atrim=duration=2.95,afade=t=out:st=2.70:d=0.25,volume=1.15,adelay={d_ms}|{d_ms}[sample_{s_i}]"
            )
            mix_labels.append(f"[sample_{s_i}]")
            idx += 1
            sample_cursor += 3.15

    mix_in = "".join(mix_labels)
    filter_parts.append(
        f"{mix_in}amix=inputs={len(mix_labels)}:duration=first:dropout_transition=2:normalize=0,alimiter=limit=0.95[aout]"
    )
    out_audio = AUDIO_WORK / "master_mix.wav"
    run_ff(
        [*inputs, "-filter_complex", ";".join(filter_parts), "-map", "[aout]", "-ar", "48000", "-ac", "2", "-t", f"{total_dur:.2f}", str(out_audio)],
        "Master audio mix (VO + EN/KN/HI samples + music)",
    )
    return out_audio


def main() -> None:
    audio_meta = json.loads((AUDIO_WORK / "audio_meta.json").read_text(encoding="utf-8"))

    # Create clean chapter & simulation overlays
    ov_s2 = make_badge_overlay("ov_s2.png", "02 · VEHICLE-AWARE NAVIGATION")
    ov_s3 = make_badge_overlay("ov_s3.png", "03 · INTELLIGENT NAVIGATION")
    ov_s4 = make_badge_overlay("ov_s4.png", "04 · GEMINI ROAD INTELLIGENCE")
    ov_s5 = make_badge_overlay("ov_s5.png", "05 · SMART EMERGENCY CORRIDOR", "SIMULATION · DEMO CORRIDOR")
    ov_s6 = make_badge_overlay("ov_s6.png", "06 · MULTILINGUAL ACCESSIBILITY")

    s1 = build_scene1()
    s2 = build_recorded_scene("scene2_vehicle_aware", "scene2.mp4", 35.0, ov_s2)
    s3 = build_recorded_scene("scene3_navigation", "scene3.mp4", 25.0, ov_s3)
    s4 = build_recorded_scene("scene4_gemini_road_scan", "scene4.mp4", 30.0, ov_s4)
    s5 = build_recorded_scene("scene5_emergency_corridor", "scene5.mp4", 35.0, ov_s5)
    s6 = build_recorded_scene("scene6_multilingual", "scene6.mp4", 20.0, ov_s6, GFX_DIR / "scene6_lang_overlay.png")
    s7 = build_scene7()

    clips = [s1, s2, s3, s4, s5, s6, s7]
    durs = [20.0, 35.0, 25.0, 30.0, 35.0, 20.0, 13.0]

    # Chain xfade transitions across all 7 scenes
    inputs = []
    for c in clips:
        inputs += ["-i", str(c)]

    fc_lines = []
    offset = durs[0] - XFADE
    prev = "[0:v]"
    for i in range(1, len(clips)):
        nxt = f"[{i}:v]"
        out_lbl = "[v_concat]" if i == len(clips) - 1 else f"[vx{i}]"
        fc_lines.append(f"{prev}{nxt}xfade=transition=fade:duration={XFADE}:offset={offset:.2f}{out_lbl}")
        prev = out_lbl
        if i < len(clips) - 1:
            offset += durs[i] - XFADE

    total_dur = sum(durs) - XFADE * (len(clips) - 1)  # 178 - 3 = 175.0s (2:55!)
    master_video = WORK_DIR / "master_video_nosub.mp4"
    run_ff(
        [*inputs, "-filter_complex", ";".join(fc_lines), "-map", "[v_concat]", "-r", str(FPS), "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p", str(master_video)],
        f"Concatenate 7 scenes with smooth crossfades ({total_dur:.1f}s)",
    )

    master_audio = build_master_audio(audio_meta, total_dur)

    # Burn accurate subtitles + mux master audio into final delivery MP4
    srt_path = OUT_DIR / "RouteRight_AI_Subtitles.srt"
    # Escape Windows path for FFmpeg subtitles filter: C\:/path/to/file.srt
    srt_esc = str(srt_path).replace("\\", "/").replace(":", "\\:")
    style = "FontName=Segoe UI,FontSize=18,PrimaryColour=&H00FFFFFF,OutlineColour=&H00000000,BackColour=&H96000000,BorderStyle=4,Outline=1,Shadow=0,MarginV=28,Alignment=2"

    final_mp4 = OUT_DIR / "RouteRight_AI_Final_Demo.mp4"
    run_ff(
        [
            "-i", str(master_video),
            "-i", str(master_audio),
            "-vf", f"subtitles='{srt_esc}':force_style='{style}'",
            "-map", "0:v:0", "-map", "1:a:0",
            "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p",
            "-r", str(FPS),
            "-c:a", "aac", "-b:a", "192k", "-ar", "48000",
            "-movflags", "+faststart",
            str(final_mp4),
        ],
        "Final mux + burned-in subtitles -> RouteRight_AI_Final_Demo.mp4",
    )
    final_dur = probe_duration(final_mp4)
    print(f"\nSUCCESS! Final video created: {final_mp4}")
    print(f"Duration: {final_dur:.2f}s ({int(final_dur//60)}:{int(final_dur%60):02d}) | Size: {final_mp4.stat().st_size / (1024*1024):.2f} MB")


if __name__ == "__main__":
    main()
