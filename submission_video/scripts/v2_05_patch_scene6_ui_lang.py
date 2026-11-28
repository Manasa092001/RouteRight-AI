"""
Minor surgical patch for RouteRight_AI_Final_Demo_V2.mp4:
1. Records a short ~8s 1920x1080 Playwright clip showing the main header language
   dropdown switching the ENTIRE application interface: English -> Kannada -> Hindi.
2. Replaces the first 8.0s of work_v2/clips/scene6.mp4 with this new UI-switch clip
   (keeping Scene 6's exact 33.14s duration so all other scenes, narration,
   application audio, and subtitles stay 100% synchronized and untouched!).
3. Re-assembles RouteRight_AI_Final_Demo_V2.mp4 from the existing cached clips +
   existing master_mix_v2.wav + existing RouteRight_AI_Subtitles_V2.srt.
"""
import json
import shutil
import subprocess
import time
from pathlib import Path
import imageio_ffmpeg
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = ROOT / "submission_video"
WORK_V2 = OUT_DIR / "work_v2"
CLIPS_V2 = WORK_V2 / "clips"
GFX_V2 = WORK_V2 / "gfx"
AUDIO_V2 = WORK_V2 / "audio"
REC_DIR = OUT_DIR / "recordings"
BASE_URL = "http://127.0.0.1:3001"

FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
W, H, FPS = 1920, 1080, 30

CURSOR_JS = """
() => {
  if (document.getElementById('demo-cursor')) return;
  const c = document.createElement('div');
  c.id = 'demo-cursor';
  c.style.cssText = `
    position: fixed; top: 0; left: 0; width: 26px; height: 26px;
    border-radius: 50%; background: rgba(37, 99, 235, 0.28);
    border: 3px solid #2563eb; box-shadow: 0 0 0 2px rgba(255,255,255,0.9), 0 4px 12px rgba(0,0,0,0.25);
    pointer-events: none; z-index: 999999;
    transform: translate(-50%, -50%) translate(960px, 540px);
    transition: transform 0.35s cubic-bezier(0.22, 1, 0.36, 1), background 0.15s ease;
  `;
  document.body.appendChild(c);
  window.__moveDemoCursor = (x, y, click = false) => {
    c.style.transform = `translate(-50%, -50%) translate(${x}px, ${y}px) scale(${click ? 0.78 : 1})`;
    if (click) {
      c.style.background = 'rgba(37, 99, 235, 0.65)';
      setTimeout(() => {
        c.style.transform = `translate(-50%, -50%) translate(${x}px, ${y}px) scale(1)`;
        c.style.background = 'rgba(37, 99, 235, 0.28)';
      }, 180);
    }
  };
}
"""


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


def record_ui_lang_switch() -> Path:
    tmp_dir = REC_DIR / "_tmp_v2_scene6_ui_lang"
    final_path = REC_DIR / "v2_scene6_ui_lang_switch.webm"
    existing = list(tmp_dir.glob("*.webm")) if tmp_dir.exists() else []
    if existing and existing[0].stat().st_size > 100_000:
        if final_path.exists():
            final_path.unlink()
        shutil.move(str(existing[0]), str(final_path))
        shutil.rmtree(tmp_dir, ignore_errors=True)
        print(f"[playwright] Reused completed recording {final_path} ({final_path.stat().st_size // 1024} KB)")
        return final_path

    if tmp_dir.exists():
        shutil.rmtree(tmp_dir)
    tmp_dir.mkdir(parents=True, exist_ok=True)

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, channel="chrome")
        context = browser.new_context(
            viewport={"width": 1920, "height": 1080},
            record_video_dir=str(tmp_dir),
            record_video_size={"width": 1920, "height": 1080},
        )
        page = context.new_page()
        page.set_default_timeout(15000)
        print("[playwright] Loading RouteRight AI for 8s UI language switch clip...")
        page.goto(BASE_URL, wait_until="networkidle")
        time.sleep(0.8)
        page.evaluate(CURSOR_JS)

        demo_btn = page.locator("button:has-text('Try Google Campus Demo')").first
        if demo_btn.count() > 0:
            demo_btn.click()
            t0 = time.time()
            while time.time() - t0 < 10.0:
                if page.locator("button:has-text('Start Navigation')").count() > 0:
                    break
                time.sleep(0.25)
        time.sleep(1.5)

        header_select = page.locator("header select").first
        header_select.wait_for(state="visible", timeout=6000)
        box = header_select.bounding_box()

        if box:
            cx, cy = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
            page.evaluate(f"window.__moveDemoCursor({cx:.1f}, {cy:.1f}, false)")
        time.sleep(1.8)

        if box:
            page.evaluate(f"window.__moveDemoCursor({cx:.1f}, {cy:.1f}, true)")
            time.sleep(0.15)
        header_select.select_option("kn")
        header_select.evaluate("el => { el.style.outline = '3px solid #2563eb'; el.style.outlineOffset = '2px'; }")
        time.sleep(3.0)

        if box:
            page.evaluate(f"window.__moveDemoCursor({cx:.1f}, {cy:.1f}, true)")
            time.sleep(0.15)
        header_select.select_option("hi")
        time.sleep(3.0)

        video = page.video
        context.close()
        raw_path = Path(video.path())
        browser.close()

    if final_path.exists():
        final_path.unlink()
    shutil.move(str(raw_path), str(final_path))
    shutil.rmtree(tmp_dir, ignore_errors=True)
    print(f"[playwright] Saved {final_path} ({final_path.stat().st_size // 1024} KB)")
    return final_path


def patch_scene6_and_remux(ui_webm: Path) -> None:
    audio_meta = json.loads((AUDIO_V2 / "audio_meta_v2.json").read_text(encoding="utf-8"))
    xfade = audio_meta["xfade"]
    scenes_m = audio_meta["scenes"]
    s6_dur = scenes_m["scene6"]["target_duration"]  # 33.14s exact!

    # Extract the last ~8.0s of the newly recorded UI language-switch clip (after demo routes loaded)
    raw_ui_dur = probe_duration(ui_webm)
    ui_part_dur = 8.0
    ui_trim_start = max(0.0, raw_ui_dur - ui_part_dur - 0.2)

    ui_part_mp4 = CLIPS_V2 / "scene6_partA_ui_switch.mp4"
    ov_s6 = GFX_V2 / "ov_s6.png"
    run_ff(
        [
            "-ss", f"{ui_trim_start:.2f}", "-i", str(ui_webm),
            "-i", str(ov_s6),
            "-filter_complex",
            f"[0:v]scale={W}:{H}:force_original_aspect_ratio=decrease,pad={W}:{H}:(ow-iw)/2:(oh-ih)/2:color=0x0f172a,fps={FPS}[b];"
            f"[b][1:v]overlay=0:0,tpad=stop_mode=clone:stop_duration=4,trim=duration={ui_part_dur:.2f},setpts=PTS-STARTPTS,format=yuv420p[vout]",
            "-map", "[vout]", "-t", f"{ui_part_dur:.2f}",
            "-r", str(FPS), "-c:v", "libx264", "-preset", "veryfast", "-crf", "18",
            str(ui_part_mp4),
        ],
        f"Build Scene 6 Part A (8.0s full UI EN->KN->HI switch)",
    )

    # Trim existing scene6.mp4 cleanly so Part A (8.0s) + Part B (25.54s) with 0.4s xfade = exact 33.14s!
    orig_s6 = CLIPS_V2 / "scene6.mp4"
    orig_s6_backup = CLIPS_V2 / "scene6_prev.mp4"
    if not orig_s6_backup.exists():
        shutil.copy2(orig_s6, orig_s6_backup)

    s6_fade = 0.4
    part_b_dur = round(s6_dur - ui_part_dur + s6_fade, 2)
    part_b_start = round(max(0.0, s6_dur - part_b_dur), 2)
    part_b_mp4 = CLIPS_V2 / "scene6_partB_emergency_langs.mp4"
    run_ff(
        [
            "-ss", f"{part_b_start:.2f}", "-i", str(orig_s6_backup),
            "-t", f"{part_b_dur:.2f}",
            "-vf", f"fps={FPS},format=yuv420p",
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "18",
            str(part_b_mp4),
        ],
        f"Trim Scene 6 Part B ({part_b_dur:.2f}s existing multilingual audio panel)",
    )

    # Crossfade Part A -> Part B into updated scene6.mp4 (exact same 33.14s duration!)
    run_ff(
        [
            "-i", str(ui_part_mp4), "-i", str(part_b_mp4),
            "-filter_complex",
            f"[0:v][1:v]xfade=transition=fade:duration={s6_fade}:offset={ui_part_dur - s6_fade:.2f},format=yuv420p[vout]",
            "-map", "[vout]", "-t", f"{s6_dur:.2f}",
            "-r", str(FPS), "-c:v", "libx264", "-preset", "veryfast", "-crf", "18",
            str(orig_s6),
        ],
        f"Splice updated Scene 6 ({s6_dur:.2f}s exact)",
    )

    # Re-concat EXISTING clips scene1..scene7 (only scene6 changed!)
    clips = [CLIPS_V2 / f"scene{i}.mp4" for i in range(1, 8)]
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

    master_video = WORK_V2 / "master_video_v2_nosub.mp4"
    run_ff(
        [*inputs, "-filter_complex", ";".join(fc_lines), "-map", "[v_concat]", "-r", str(FPS), "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p", str(master_video)],
        "Re-concat preserved scenes 1-5 & 7 with updated Scene 6",
    )

    # Re-mux with EXISTING master_mix_v2.wav + EXISTING RouteRight_AI_Subtitles_V2.srt!
    master_audio = AUDIO_V2 / "master_mix_v2.wav"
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
        "Final mux with existing master audio & subtitles -> RouteRight_AI_Final_Demo_V2.mp4",
    )
    final_dur = probe_duration(final_mp4)
    print(f"\nPATCH COMPLETE! {final_mp4}")
    print(f"Duration: {final_dur:.2f}s ({int(final_dur//60)}:{int(final_dur%60):02d}) | Size: {final_mp4.stat().st_size / (1024*1024):.2f} MB")


if __name__ == "__main__":
    ui_clip = record_ui_lang_switch()
    patch_scene6_and_remux(ui_clip)
