"""
Final surgical edit to produce C:\\Users\\manas\\Desktop\\RouteRight_AI_Final_Submission.mp4:
- Preserves existing completed clips scene1..scene5 and scene7 untouched!
- Preserves existing narration & app audio for scenes 1..5 and scene7 untouched!
- Replaces ONLY Scene 6:
  * Removes the repeated emergency audio announcements
  * Uses the recorded full-UI language switch clip (v2_scene6_ui_lang_switch.webm: English -> Kannada -> Hindi)
  * Synthesizes ONLY the new Scene 6 Indian English narration (en-IN-PrabhatNeural)
  * Updates subtitles cleanly for Scene 6 & Scene 7
- Exports directly to C:\\Users\\manas\\Desktop\\RouteRight_AI_Final_Submission.mp4
  (and updates submission_video\\RouteRight_AI_Final_Demo_V2.mp4).
"""
import asyncio
import json
import shutil
import subprocess
from pathlib import Path
import edge_tts
import imageio_ffmpeg

ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = ROOT / "submission_video"
WORK_V2 = OUT_DIR / "work_v2"
CLIPS_V2 = WORK_V2 / "clips"
GFX_V2 = WORK_V2 / "gfx"
AUDIO_V2 = WORK_V2 / "audio"
REC_DIR = OUT_DIR / "recordings"
OLD_MUSIC = OUT_DIR / "work" / "audio" / "bg_music.wav"
DESKTOP_OUT = Path(r"C:\Users\manas\Desktop\RouteRight_AI_Final_Submission.mp4")

FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
VOICE = "en-IN-PrabhatNeural"
W, H, FPS = 1920, 1080, 30

NEW_S6_TEXT = (
    "RouteRight AI goes beyond multilingual voice alerts. "
    "Users can switch the entire application interface to their preferred language, "
    "making navigation more accessible and inclusive."
)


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


def fmt_srt_time(sec: float) -> str:
    ms = int(round(max(0.0, sec) * 1000))
    h = ms // 3_600_000
    ms %= 3_600_000
    m = ms // 60_000
    ms %= 60_000
    s = ms // 1000
    ms %= 1000
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


async def synth_new_scene6_vo() -> tuple[Path, float]:
    mp3_p = AUDIO_V2 / "scene6_final_vo.mp3"
    wav_p = AUDIO_V2 / "scene6_final_vo.wav"
    comm = edge_tts.Communicate(NEW_S6_TEXT, VOICE, rate="+10%")
    await comm.save(str(mp3_p))
    subprocess.run(
        [
            FFMPEG, "-y", "-i", str(mp3_p),
            "-ar", "48000", "-ac", "2",
            "-af", "loudnorm=I=-16:TP=-1.5:LRA=9",
            str(wav_p),
        ],
        capture_output=True,
        check=True,
    )
    dur = probe_duration(wav_p)
    print(f"[tts] New Scene 6 VO duration = {dur:.2f}s")
    return wav_p, dur


def main() -> None:
    audio_meta = json.loads((AUDIO_V2 / "audio_meta_v2.json").read_text(encoding="utf-8"))
    xfade = audio_meta["xfade"]
    scenes_m = audio_meta["scenes"]

    # 1. Generate ONLY the new Scene 6 VO
    s6_wav, s6_vo_dur = asyncio.run(synth_new_scene6_vo())
    s6_delay = 0.6
    new_s6_dur = round(max(11.5, s6_delay + s6_vo_dur + 1.0), 2)

    # 2. Build ONLY the new Scene 6 video from v2_scene6_ui_lang_switch.webm (English -> Kannada -> Hindi full UI!)
    ui_webm = REC_DIR / "v2_scene6_ui_lang_switch.webm"
    if not ui_webm.exists():
        raise FileNotFoundError(f"Missing UI language switch clip: {ui_webm}")
    raw_dur = probe_duration(ui_webm)
    # Trim first ~2.2s of initial page load so full app + English -> Kannada -> Hindi fills new_s6_dur cleanly
    trim_start = max(0.0, min(2.2, raw_dur - 8.5))
    usable = max(1.0, raw_dur - trim_start)
    pts_factor = max(0.75, min(1.35, new_s6_dur / usable))

    new_s6_mp4 = CLIPS_V2 / "scene6_final.mp4"
    ov_s6 = GFX_V2 / "ov_s6.png"
    run_ff(
        [
            "-ss", f"{trim_start:.2f}", "-i", str(ui_webm),
            "-i", str(ov_s6),
            "-filter_complex",
            f"[0:v]setpts={pts_factor:.4f}*PTS,scale={W}:{H}:force_original_aspect_ratio=decrease,"
            f"pad={W}:{H}:(ow-iw)/2:(oh-ih)/2:color=0x0f172a,fps={FPS}[b];"
            f"[b][1:v]overlay=0:0,tpad=stop_mode=clone:stop_duration=8,trim=duration={new_s6_dur:.2f},setpts=PTS-STARTPTS,format=yuv420p[vout]",
            "-map", "[vout]", "-t", f"{new_s6_dur:.2f}",
            "-r", str(FPS), "-c:v", "libx264", "-preset", "veryfast", "-crf", "18",
            str(new_s6_mp4),
        ],
        f"Build new Scene 6 ({new_s6_dur:.2f}s full-UI EN->KN->HI switch)",
    )

    # 3. Update scene6 & scene7 start times (scenes 1..5 unchanged!)
    old_s6_start = scenes_m["scene6"]["scene_start"]
    old_s7_start = scenes_m["scene7"]["scene_start"]
    scenes_m["scene6"] = {
        "wav": str(s6_wav),
        "vo_duration": round(s6_vo_dur, 3),
        "narration_delay": s6_delay,
        "target_duration": new_s6_dur,
        "scene_start": old_s6_start,
        "app_clips": [],  # No repeated emergency announcements!
    }
    new_s7_start = round(old_s6_start + new_s6_dur - xfade, 3)
    scenes_m["scene7"]["scene_start"] = new_s7_start
    total_dur = round(new_s7_start + scenes_m["scene7"]["target_duration"], 2)
    print(f"[timeline] New total duration = {total_dur:.2f}s ({int(total_dur//60)}:{int(total_dur%60):02d})")

    # 4. Update SRT subtitles cleanly (preserve all entries before Scene 6, replace Scene 6 & Scene 7!)
    srt_path = OUT_DIR / "RouteRight_AI_Subtitles_V2.srt"
    orig_srt = srt_path.read_text(encoding="utf-8").strip().split("\n\n")
    kept_blocks = []
    for blk in orig_srt:
        lines = blk.strip().splitlines()
        if len(lines) < 3:
            continue
        ts_start = lines[1].split("-->")[0].strip()
        h, m, rest = ts_start.split(":")
        s, ms = rest.split(",")
        sec_val = int(h) * 3600 + int(m) * 60 + int(s) + int(ms) / 1000.0
        if sec_val < old_s6_start - 0.1:
            kept_blocks.append((lines[1], "\n".join(lines[2:])))

    # Add new Scene 6 captions
    s6_c1_s = old_s6_start + s6_delay
    s6_c1_e = s6_c1_s + s6_vo_dur * 0.42
    s6_c2_e = s6_c1_s + s6_vo_dur
    kept_blocks.append((
        f"{fmt_srt_time(s6_c1_s)} --> {fmt_srt_time(s6_c1_e)}",
        "RouteRight AI goes beyond multilingual voice alerts.",
    ))
    kept_blocks.append((
        f"{fmt_srt_time(s6_c1_e)} --> {fmt_srt_time(s6_c2_e)}",
        "Users can switch the entire application interface to their preferred language, making navigation more accessible and inclusive.",
    ))

    # Add Scene 7 captions at shifted start time
    s7_vo = scenes_m["scene7"]["vo_duration"]
    s7_d = scenes_m["scene7"]["narration_delay"]
    s7_lines = [
        "Right vehicle. Right road. Right alert. Right time.",
        "Starting with Bengaluru, RouteRight AI explores a smarter, safer and more inclusive future for Indian mobility.",
        "Every vehicle. Every language. Every life matters.",
    ]
    slice_7 = s7_vo / len(s7_lines)
    for k, txt in enumerate(s7_lines):
        st = new_s7_start + s7_d + k * slice_7
        et = st + slice_7
        kept_blocks.append((f"{fmt_srt_time(st)} --> {fmt_srt_time(et)}", txt))

    new_srt_text = "\n".join(f"{i}\n{ts}\n{txt}\n" for i, (ts, txt) in enumerate(kept_blocks, 1))
    srt_path.write_text(new_srt_text, encoding="utf-8")

    # 5. Re-mix master audio (preserving all existing scene 1..5 & 7 WAVs + app clips, replacing only scene 6!)
    scene_order = ["scene1", "scene2", "scene3", "scene4", "scene5", "scene6", "scene7"]
    inputs = ["-i", str(OLD_MUSIC)]
    filter_parts = []
    speech_labels = []
    idx = 1

    for sid in scene_order:
        sc = scenes_m[sid]
        s_start = sc["scene_start"]
        vo_ms = int(round((s_start + sc["narration_delay"]) * 1000))
        inputs += ["-i", sc["wav"]]
        filter_parts.append(f"[{idx}:a]adelay={vo_ms}|{vo_ms},volume=1.0[vo_{sid}]")
        speech_labels.append(f"[vo_{sid}]")
        idx += 1

        for ci, ac in enumerate(sc.get("app_clips", [])):
            ac_ms = int(round((s_start + ac["rel_start"]) * 1000))
            inputs += ["-i", ac["wav"]]
            filter_parts.append(f"[{idx}:a]adelay={ac_ms}|{ac_ms},volume=1.12[app_{sid}_{ci}]")
            speech_labels.append(f"[app_{sid}_{ci}]")
            idx += 1

    sp_in = "".join(speech_labels)
    filter_parts.append(
        f"{sp_in}amix=inputs={len(speech_labels)}:duration=longest:dropout_transition=0:normalize=0,apad=whole_dur={total_dur:.2f}[speech_raw]"
    )
    filter_parts.append("[speech_raw]asplit=2[speech_main][speech_sc]")
    filter_parts.append(f"[0:a]atrim=duration={total_dur:.2f},volume=0.14[music_base]")
    filter_parts.append("[music_base][speech_sc]sidechaincompress=threshold=0.02:ratio=6:attack=40:release=350:makeup=1[music_ducked]")
    filter_parts.append("[music_ducked][speech_main]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.94[aout]")

    master_audio = AUDIO_V2 / "master_mix_final.wav"
    run_ff(
        [*inputs, "-filter_complex", ";".join(filter_parts), "-map", "[aout]", "-ar", "48000", "-ac", "2", "-t", f"{total_dur:.2f}", str(master_audio)],
        "Assemble final master audio (zero repetition in Scene 6)",
    )

    # 6. Re-concat EXISTING clips scene1..scene5 + NEW scene6_final + EXISTING scene7
    clips = [
        CLIPS_V2 / "scene1.mp4",
        CLIPS_V2 / "scene2.mp4",
        CLIPS_V2 / "scene3.mp4",
        CLIPS_V2 / "scene4.mp4",
        CLIPS_V2 / "scene5.mp4",
        new_s6_mp4,
        CLIPS_V2 / "scene7.mp4",
    ]
    durs = [scenes_m[f"scene{i}"]["target_duration"] for i in range(1, 8)]

    v_inputs = []
    for c in clips:
        v_inputs += ["-i", str(c)]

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

    master_video = WORK_V2 / "master_video_final_nosub.mp4"
    run_ff(
        [*v_inputs, "-filter_complex", ";".join(fc_lines), "-map", "[v_concat]", "-r", str(FPS), "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p", str(master_video)],
        f"Concat preserved scenes 1-5 & 7 + new Scene 6 ({total_dur:.2f}s)",
    )

    srt_esc = str(srt_path).replace("\\", "/").replace(":", "\\:")
    style = "FontName=Segoe UI,FontSize=18,PrimaryColour=&H00FFFFFF,OutlineColour=&H00000000,BackColour=&H96000000,BorderStyle=4,Outline=1,Shadow=0,MarginV=26,Alignment=2"

    final_v2 = OUT_DIR / "RouteRight_AI_Final_Demo_V2.mp4"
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
            str(final_v2),
        ],
        "Final mux + burned-in subtitles",
    )

    shutil.copy2(final_v2, DESKTOP_OUT)
    final_dur = probe_duration(DESKTOP_OUT)
    print(f"\nSUCCESS! Exported directly to Desktop: {DESKTOP_OUT}")
    print(f"Duration: {final_dur:.2f}s ({int(final_dur//60)}:{int(final_dur%60):02d}) | Size: {DESKTOP_OUT.stat().st_size / (1024*1024):.2f} MB")


if __name__ == "__main__":
    main()
