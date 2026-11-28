"""
Generate V2 narration (natural Indian English via edge-tts en-IN-PrabhatNeural),
frame-accurate V2 subtitles (including captions for every real app voice prompt),
V2 graphics using the REAL privacy-safe Bengaluru road photographs,
and RouteRight_AI_Thumbnail_V2.png.
"""
import asyncio
import json
import subprocess
from pathlib import Path
import edge_tts
import imageio_ffmpeg
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = ROOT / "submission_video"
WORK_V2 = OUT_DIR / "work_v2"
AUDIO_V2 = WORK_V2 / "audio"
GFX_V2 = WORK_V2 / "gfx"
AUDIO_V2.mkdir(parents=True, exist_ok=True)
GFX_V2.mkdir(parents=True, exist_ok=True)

FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
VOICE = "en-IN-PrabhatNeural"  # Natural Indian English narration
W, H = 1920, 1080
XFADE = 0.5

# Verified count from public/audio/emergency (28) + public/audio/nav (63) = 91
EMERG_COUNT = len(list((ROOT / "public" / "audio" / "emergency").glob("*.mp3")))
NAV_COUNT = len(list((ROOT / "public" / "audio" / "nav").glob("*.mp3")))
TOTAL_AUDIO_ASSETS = EMERG_COUNT + NAV_COUNT

SCENES_V2 = [
    {
        "id": "scene1",
        "title": "Scene 1 — Real-World Problem",
        "target_duration": 16.5,
        "narration_delay": 0.5,
        "text": (
            "Not every road is suitable for every vehicle. "
            "Narrow streets, parked vehicles and damaged roads can create unnecessary traffic bottlenecks. "
            "In cities like Bengaluru, these challenges also affect emergency vehicle movement."
        ),
        "app_clips": [],
        "subtitles": [
            (0.5, 3.8, "Not every road is suitable for every vehicle."),
            (3.8, 8.8, "Narrow streets, parked vehicles and damaged roads can create unnecessary traffic bottlenecks."),
            (8.8, 13.5, "In cities like Bengaluru, these challenges also affect emergency vehicle movement."),
            (13.5, 16.3, "RouteRight AI — Every vehicle. Every language. Every life matters."),
        ],
    },
    {
        "id": "scene2",
        "title": "Scene 2 — Vehicle Awareness",
        "target_duration": 22.0,
        "narration_delay": 0.8,
        "text": (
            "RouteRight AI evaluates routes according to vehicle characteristics and available road evidence. "
            "By guiding vehicles towards suitable roads, it aims to reduce avoidable bottlenecks and improve traffic distribution."
        ),
        "app_clips": [],
        "subtitles": [
            (0.8, 6.2, "RouteRight AI evaluates routes according to vehicle characteristics and available road evidence."),
            (6.2, 13.0, "By guiding vehicles towards suitable roads, it aims to reduce avoidable bottlenecks and improve traffic distribution."),
        ],
    },
    {
        "id": "scene3",
        "title": "Scene 3 — Gemini Road Intelligence",
        "target_duration": 25.0,
        "narration_delay": 0.7,
        "text": (
            "Using Gemini 4 Neon and Gemini Decision 1, RouteRight AI interprets real road photographs "
            "to identify visible obstacles, accessibility concerns and road conditions. "
            "AI observations complement geographic evidence, helping drivers make more informed decisions."
        ),
        "app_clips": [],
        "subtitles": [
            (0.7, 6.5, "Using Gemini 4 Neon and Gemini Decision 1, RouteRight AI interprets real road photographs"),
            (6.5, 11.5, "to identify visible obstacles, accessibility concerns and road conditions."),
            (11.5, 17.5, "AI observations complement geographic evidence, helping drivers make more informed decisions."),
        ],
    },
    {
        "id": "scene4",
        "title": "Scene 4 — Intelligent Navigation",
        "target_duration": 21.5,
        "narration_delay": 0.6,
        "text": (
            "RouteRight AI provides vehicle-specific navigation with a moving vehicle marker, "
            "street-level tracking and multilingual voice guidance."
        ),
        # App audio plays strictly AFTER narrator finishes (zero overlap!)
        "app_clips": [
            ("public/audio/nav/en_left.mp3", "[App Voice · English Nav] In 200 metres, turn left."),
            ("public/audio/nav/kn_right.mp3", "[App Voice · Kannada Nav] ಮುನ್ನೂರು ಮೀಟರ್ ನಂತರ ಬಲಕ್ಕೆ ತಿರುಗಿ."),
            ("public/audio/nav/en_arrive.mp3", "[App Voice · English Nav] You have arrived at your destination."),
        ],
        "subtitles": [
            (0.6, 4.6, "RouteRight AI provides vehicle-specific navigation with a moving vehicle marker,"),
            (4.6, 8.2, "street-level tracking and multilingual voice guidance."),
        ],
    },
    {
        "id": "scene5",
        "title": "Scene 5 — Smart Emergency Corridor",
        "target_duration": 36.0,
        "narration_delay": 0.6,
        "text": (
            "Unlike indiscriminate emergency alerts, RouteRight AI targets only relevant participating drivers "
            "travelling along the ambulance's affected route. "
            "Drivers on unrelated roads are not unnecessarily alerted, allowing unaffected traffic to continue moving normally."
        ),
        "app_clips": [
            ("public/audio/emergency/en_advance_warning.mp3", "[Simulated Alert · Stage 1 Advance Warning] An ambulance is approaching your route. Please prepare to give way safely."),
            ("public/audio/emergency/kn_proximity_alert.mp3", "[Simulated Alert · Stage 2 Kannada Proximity] ಆಂಬ್ಯುಲೆನ್ಸ್ ಬಹಳ ಹತ್ತಿರದಲ್ಲಿದೆ. ದಯವಿಟ್ಟು ಸುರಕ್ಷಿತವಾಗಿ ದಾರಿ ಮಾಡಿಕೊಡಿ."),
            ("public/audio/emergency/en_passed.mp3", "[Simulated Alert · Stage 3 Passed] The ambulance has passed. Continue your journey safely."),
            ("public/audio/emergency/en_cleared.mp3", "[Simulated Alert · Stage 4 Cleared] Emergency corridor cleared."),
        ],
        "subtitles": [
            (0.6, 6.2, "Unlike indiscriminate emergency alerts, RouteRight AI targets only relevant participating drivers"),
            (6.2, 9.8, "travelling along the ambulance's affected route."),
            (9.8, 15.8, "Drivers on unrelated roads are not unnecessarily alerted, allowing unaffected traffic to continue moving normally."),
        ],
    },
    {
        "id": "scene6",
        "title": "Scene 6 — Multilingual Accessibility",
        "target_duration": 26.0,
        "narration_delay": 0.5,
        "text": (
            f"RouteRight AI supports seven languages through a hybrid voice system with {TOTAL_AUDIO_ASSETS} bundled "
            "audio assets, making essential navigation and emergency announcements more accessible."
        ),
        "app_clips": [
            ("public/audio/emergency/en_proximity_alert.mp3", "[English Alert] An ambulance is approaching nearby. Please give way safely."),
            ("public/audio/emergency/kn_advance_warning.mp3", "[Kannada Alert] ಆಂಬ್ಯುಲೆನ್ಸ್ ನಿಮ್ಮ ಮಾರ್ಗದಲ್ಲಿ ಬರುತ್ತಿದೆ. ದಯವಿಟ್ಟು ಸುರಕ್ಷಿತವಾಗಿ ದಾರಿ ಮಾಡಿಕೊಡಲು ಸಿದ್ಧರಾಗಿ."),
            ("public/audio/emergency/hi_proximity_alert.mp3", "[Hindi Alert] एम्बुलेंस बहुत पास आ रही है। कृपया सुरक्षित तरीके से रास्ता दें।"),
        ],
        "subtitles": [
            (0.5, 4.8, f"RouteRight AI supports seven languages through a hybrid voice system with {TOTAL_AUDIO_ASSETS} bundled audio assets,"),
            (4.8, 9.2, "making essential navigation and emergency announcements more accessible."),
        ],
    },
    {
        "id": "scene7",
        "title": "Scene 7 — Closing",
        "target_duration": 15.0,
        "narration_delay": 0.5,
        "text": (
            "Right vehicle. Right road. Right alert. Right time. "
            "Starting with Bengaluru, RouteRight AI explores a smarter, safer and more inclusive future for Indian mobility. "
            "Every vehicle. Every language. Every life matters."
        ),
        "app_clips": [],
        "subtitles": [
            (0.5, 3.6, "Right vehicle. Right road. Right alert. Right time."),
            (3.6, 9.5, "Starting with Bengaluru, RouteRight AI explores a smarter, safer and more inclusive future for Indian mobility."),
            (9.5, 14.5, "Every vehicle. Every language. Every life matters."),
        ],
    },
]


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


async def synthesize_v2_audio() -> dict:
    print(f"[assets] Verified bundled MP3 count: {EMERG_COUNT} emergency + {NAV_COUNT} nav = {TOTAL_AUDIO_ASSETS} total")
    meta = {}
    srt_entries = []
    narration_lines = [
        "ROUTERIGHT AI — FINAL DEMONSTRATION VIDEO V2 NARRATION SCRIPT",
        "Event: Google Gemini 4 Sprints — Bangalore Edition",
        f"Narrator Voice: Indian English ({VOICE}) | Verified Bundled Audio Assets: {TOTAL_AUDIO_ASSETS}",
        "=" * 74,
        "",
    ]

    srt_idx = 1
    cursor = 0.0

    for i, sc in enumerate(SCENES_V2):
        mp3_path = AUDIO_V2 / f"{sc['id']}_vo.mp3"
        wav_path = AUDIO_V2 / f"{sc['id']}_vo.wav"
        comm = edge_tts.Communicate(sc["text"], VOICE, rate="+13%")
        await comm.save(str(mp3_path))
        subprocess.run(
            [
                FFMPEG, "-y", "-i", str(mp3_path),
                "-ar", "48000", "-ac", "2",
                "-af", "loudnorm=I=-16:TP=-1.5:LRA=9",
                str(wav_path),
            ],
            capture_output=True,
            check=True,
        )
        vo_dur = probe_duration(wav_path)

        # Schedule real application audio clips strictly AFTER narrator finishes (zero overlap!)
        app_schedule = []
        app_cursor = sc["narration_delay"] + vo_dur + 0.30
        for rel_mp3, caption in sc["app_clips"]:
            src_mp3 = ROOT / rel_mp3
            norm_wav = AUDIO_V2 / f"{sc['id']}_{src_mp3.stem}.wav"
            subprocess.run(
                [
                    FFMPEG, "-y", "-i", str(src_mp3),
                    "-ar", "48000", "-ac", "2",
                    "-af", "loudnorm=I=-15:TP=-1.5:LRA=8",
                    str(norm_wav),
                ],
                capture_output=True,
                check=True,
            )
            c_dur = probe_duration(norm_wav)
            app_schedule.append(
                {
                    "src": rel_mp3,
                    "wav": str(norm_wav),
                    "rel_start": round(app_cursor, 3),
                    "duration": round(c_dur, 3),
                    "caption": caption,
                }
            )
            app_cursor += c_dur + 0.28

        # Ensure scene target_duration comfortably fits both narrator AND all app clips without clipping!
        needed_dur = max(sc["target_duration"], (app_cursor + 0.35) if app_schedule else (sc["narration_delay"] + vo_dur + 0.6))
        needed_dur = round(needed_dur, 2)

        start_t = cursor
        end_t = start_t + needed_dur

        meta[sc["id"]] = {
            "wav": str(wav_path),
            "vo_duration": round(vo_dur, 3),
            "narration_delay": sc["narration_delay"],
            "target_duration": needed_dur,
            "scene_start": round(start_t, 3),
            "app_clips": app_schedule,
        }
        print(
            f"[{sc['id']}] start={start_t:.1f}s | VO={vo_dur:.2f}s | app_clips={len(app_schedule)} | scene_dur={needed_dur:.2f}s"
        )

        # Write Narration txt
        narration_lines.append(
            f"{sc['title']} ({int(start_t//60)}:{int(start_t%60):02d}–{int(end_t//60)}:{int(end_t%60):02d})"
        )
        narration_lines.append("-" * 64)
        narration_lines.append(f"Narrator: {sc['text']}")
        for ac in app_schedule:
            narration_lines.append(f"  {ac['caption']}  (actual asset: {ac['src']})")
        narration_lines.append("")

        # Add narrator subtitles scaled cleanly to actual VO duration
        vo_sub_count = len(sc["subtitles"])
        if vo_sub_count > 0:
            # Keep Scene 1 final brand tagline if present
            if sc["id"] == "scene1":
                for s_r, e_r, txt in sc["subtitles"]:
                    srt_entries.append(f"{srt_idx}\n{fmt_srt_time(start_t + s_r)} --> {fmt_srt_time(start_t + e_r)}\n{txt}\n")
                    srt_idx += 1
            else:
                slice_d = vo_dur / vo_sub_count
                for k, (_, _, txt) in enumerate(sc["subtitles"]):
                    s_t = start_t + sc["narration_delay"] + k * slice_d
                    e_t = s_t + slice_d
                    srt_entries.append(f"{srt_idx}\n{fmt_srt_time(s_t)} --> {fmt_srt_time(e_t)}\n{txt}\n")
                    srt_idx += 1

        # Add subtitles for every audible real app announcement
        for ac in app_schedule:
            s_t = start_t + ac["rel_start"]
            e_t = s_t + ac["duration"]
            srt_entries.append(f"{srt_idx}\n{fmt_srt_time(s_t)} --> {fmt_srt_time(e_t)}\n{ac['caption']}\n")
            srt_idx += 1

        cursor += needed_dur - (XFADE if i < len(SCENES_V2) - 1 else 0.0)

    total_dur = round(cursor, 2)
    print(f"\n[v2_audio] Total planned V2 duration = {total_dur:.2f}s ({int(total_dur//60)}:{int(total_dur%60):02d})")

    (OUT_DIR / "RouteRight_AI_Narration_V2.txt").write_text("\n".join(narration_lines), encoding="utf-8")
    (OUT_DIR / "RouteRight_AI_Subtitles_V2.srt").write_text("\n".join(srt_entries), encoding="utf-8")
    (AUDIO_V2 / "audio_meta_v2.json").write_text(
        json.dumps(
            {
                "voice": VOICE,
                "verified_audio_assets": TOTAL_AUDIO_ASSETS,
                "emergency_assets": EMERG_COUNT,
                "nav_assets": NAV_COUNT,
                "xfade": XFADE,
                "total_duration": total_dur,
                "scenes": meta,
            },
            indent=2,
        ),
        encoding="utf-8",
    )
    return meta


def load_font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont:
    cands = (
        ["C:/Windows/Fonts/segoeuib.ttf", "C:/Windows/Fonts/arialbd.ttf"]
        if bold
        else ["C:/Windows/Fonts/segoeui.ttf", "C:/Windows/Fonts/arial.ttf"]
    )
    for p in cands:
        if Path(p).exists():
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()


def cover_resize(img: Image.Image, tw: int, th: int) -> Image.Image:
    iw, ih = img.size
    scale = max(tw / iw, th / ih)
    nw, nh = int(iw * scale), int(ih * scale)
    resized = img.resize((nw, nh), Image.Resampling.LANCZOS)
    return resized.crop(((nw - tw) // 2, (nh - th) // 2, (nw + tw) // 2, (nh + th) // 2))


def draw_logo_badge(draw: ImageDraw.ImageDraw, cx: int, cy: int, size: int = 88) -> None:
    r = size // 2
    draw.rounded_rectangle(
        [cx - r, cy - r, cx + r, cy + r],
        radius=int(size * 0.26),
        fill=(37, 99, 235, 255),
        outline=(96, 165, 250, 255),
        width=3,
    )
    cr = int(r * 0.56)
    draw.ellipse([cx - cr, cy - cr, cx + cr, cy + cr], outline=(255, 255, 255, 255), width=4)
    draw.polygon(
        [
            (cx + int(cr * 0.55), cy - int(cr * 0.55)),
            (cx + int(cr * 0.14), cy + int(cr * 0.14)),
            (cx - int(cr * 0.55), cy + int(cr * 0.55)),
            (cx - int(cr * 0.14), cy - int(cr * 0.14)),
        ],
        fill=(255, 255, 255, 255),
    )


def build_v2_graphics() -> None:
    """Create Scene 1 real-photo collage plates, Scene 6 91-asset overlay, Scene 7 V2 closing, and Thumbnail V2."""
    pub = ROOT / "data" / "real_roads" / "public"

    # Scene 1 Plate 1: Real Bengaluru Roads Split (Wider Parked Street vs Narrow Damaged Passage)
    p1 = Image.new("RGBA", (W, H), (9, 16, 36, 255))
    im_left = cover_resize(Image.open(pub / "02_wider_residential_parked_cars.jpg").convert("RGBA"), 940, 1080)
    im_right = cover_resize(Image.open(pub / "05_extremely_narrow_passage.jpg").convert("RGBA"), 940, 1080)
    p1.paste(im_left, (0, 0))
    p1.paste(im_right, (980, 0))
    # Center divider + dark vignette
    ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    od = ImageDraw.Draw(ov)
    for y in range(H):
        a = int(115 + 95 * abs((y - H * 0.45) / (H * 0.55)))
        od.line([(0, y), (W, y)], fill=(8, 15, 32, min(220, max(90, a))))
    p1 = Image.alpha_composite(p1, ov)
    d = ImageDraw.Draw(p1)
    d.rectangle([940, 0, 980, H], fill=(15, 23, 42, 255))
    f_lbl = load_font(30, bold=True)
    d.rounded_rectangle([54, 62, 540, 118], radius=24, fill=(15, 23, 42, 225), outline=(245, 158, 11, 230), width=2)
    d.text((78, 72), "Wider Residential Road · Parked Cars", font=f_lbl, fill=(254, 243, 199, 255))
    d.rounded_rectangle([1030, 62, 1595, 118], radius=24, fill=(15, 23, 42, 225), outline=(239, 68, 68, 230), width=2)
    d.text((1054, 72), "Narrow Passage · Steps & Surface Damage", font=f_lbl, fill=(254, 226, 226, 255))
    d.text((64, 720), "Not every road is suitable for every vehicle.", font=load_font(60, bold=True), fill=(255, 255, 255, 255))
    p1.convert("RGB").save(GFX_V2 / "v2_s1_real1.png", quality=95)

    # Scene 1 Plate 2: 3-panel real Bengaluru road challenges (corner, pothole, debris)
    p2 = Image.new("RGBA", (W, H), (9, 16, 36, 255))
    panels = [
        ("04_tight_corner_scooters_cart.jpg", "Tight Turning Restrictions"),
        ("06_residential_pothole_scooters.jpg", "Surface Damage & Parked Scooters"),
        ("01_narrow_debris_lane.jpg", "Construction Debris & Bottlenecks"),
    ]
    for i, (fn, cap) in enumerate(panels):
        im = cover_resize(Image.open(pub / fn).convert("RGBA"), 616, 1080)
        p2.paste(im, (i * 652, 0))
    p2 = Image.alpha_composite(p2, ov)
    d2 = ImageDraw.Draw(p2)
    for i, (_, cap) in enumerate(panels):
        x0 = i * 652 + 28
        d2.rounded_rectangle([x0, 74, x0 + 560, 126], radius=22, fill=(15, 23, 42, 225), outline=(96, 165, 250, 220), width=2)
        d2.text((x0 + 22, 84), cap, font=load_font(26, bold=True), fill=(241, 245, 249, 255))
    d2.text((64, 710), "Real Bengaluru Street Conditions · Privacy-Safe Dataset", font=load_font(54, bold=True), fill=(255, 255, 255, 255))
    p2.convert("RGB").save(GFX_V2 / "v2_s1_real2.png", quality=95)

    # Scene 6 Multilingual overlay updated to exact 91 assets
    ov6 = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d6 = ImageDraw.Draw(ov6)
    cx, cy, cw, ch = 1230, 88, 634, 248
    d6.rounded_rectangle([cx, cy, cx + cw, cy + ch], radius=24, fill=(15, 23, 42, 235), outline=(59, 130, 246, 230), width=2)
    d6.text((cx + 26, cy + 20), "MULTILINGUAL HYBRID VOICE ENGINE", font=load_font(24, bold=True), fill=(147, 197, 253, 255))
    d6.text((cx + 26, cy + 52), f"7 Languages · {TOTAL_AUDIO_ASSETS} Bundled Native Audio Assets", font=load_font(21, bold=False), fill=(203, 213, 225, 255))
    langs = [("English", True), ("Kannada", True), ("Hindi", True), ("Tamil", False), ("Telugu", False), ("Marathi", False), ("Arabic", False)]
    lx, ly = cx + 26, cy + 98
    f_ch = load_font(20, bold=True)
    for name, feat in langs:
        tb = d6.textbbox((0, 0), name, font=f_ch)
        w_chip = (tb[2] - tb[0]) + 32
        if lx + w_chip > cx + cw - 20:
            lx = cx + 26
            ly += 50
        d6.rounded_rectangle([lx, ly, lx + w_chip, ly + 38], radius=19, fill=(37, 99, 235, 245) if feat else (30, 41, 59, 230), outline=(147, 197, 253, 255) if feat else (71, 85, 105, 220), width=2)
        d6.text((lx + 16, ly + 6), name, font=f_ch, fill=(255, 255, 255, 255))
        lx += w_chip + 12
    d6.text((cx + 26, cy + 208), "Actual app audio playing: English · Kannada · Hindi", font=load_font(20, bold=False), fill=(110, 231, 183, 255))
    ov6.save(GFX_V2 / "v2_scene6_lang_overlay.png")

    # Scene 7 V2 Closing Card
    bg = Image.new("RGBA", (W, H), (9, 16, 36, 255))
    glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse([520, 40, 1400, 680], fill=(37, 99, 235, 76))
    gd.ellipse([120, 480, 820, 1020], fill=(16, 185, 129, 46))
    gd.ellipse([1120, 480, 1820, 1020], fill=(239, 68, 68, 42))
    bg = Image.alpha_composite(bg, glow.filter(ImageFilter.GaussianBlur(radius=95)))
    d7 = ImageDraw.Draw(bg)
    draw_logo_badge(d7, W // 2, 152, size=98)
    brand = "RouteRight AI"
    f_b = load_font(84, bold=True)
    bb = d7.textbbox((0, 0), brand, font=f_b)
    d7.text(((W - (bb[2] - bb[0])) // 2, 224), brand, font=f_b, fill=(255, 255, 255, 255))

    mantra = "Right vehicle. Right road. Right alert. Right time."
    f_m = load_font(36, bold=True)
    mb = d7.textbbox((0, 0), mantra, font=f_m)
    d7.text(((W - (mb[2] - mb[0])) // 2, 330), mantra, font=f_m, fill=(110, 231, 183, 255))

    cards = [
        ("01", "Vehicle Awareness", "6 motorized profiles with deterministic\nGreen / Orange / Red evaluation to\nreduce avoidable bottlenecks.", (16, 185, 129, 255)),
        ("02", "Gemini Road Intelligence", "Gemini 4 Neon & Gemini Decision 1\ninterpret real road photos and surface\nuncertainty honestly.", (59, 130, 246, 255)),
        ("03", "Smart Emergency Corridor", f"Targeted ambulance alerts for relevant\ndrivers only — 7 languages & {TOTAL_AUDIO_ASSETS}\nbundled native audio assets.", (239, 68, 68, 255)),
    ]
    cw7, ch7, gap7 = 520, 265, 44
    sx = (W - (3 * cw7 + 2 * gap7)) // 2
    cy7 = 425
    for i, (num, title, desc, accent) in enumerate(cards):
        x = sx + i * (cw7 + gap7)
        d7.rounded_rectangle([x, cy7, x + cw7, cy7 + ch7], radius=24, fill=(15, 23, 42, 235), outline=accent, width=2)
        d7.rounded_rectangle([x + 28, cy7 + 24, x + 88, cy7 + 60], radius=12, fill=accent)
        d7.text((x + 44, cy7 + 28), num, font=load_font(24, bold=True), fill=(255, 255, 255, 255))
        d7.text((x + 28, cy7 + 80), title, font=load_font(32, bold=True), fill=(255, 255, 255, 255))
        d7.multiline_text((x + 28, cy7 + 132), desc, font=load_font(23, bold=False), fill=(203, 213, 225, 255), spacing=8)

    tag = "RouteRight AI — Happy Journeys. Safer Lives."
    f_t = load_font(38, bold=True)
    tb = d7.textbbox((0, 0), tag, font=f_t)
    tx = (W - (tb[2] - tb[0])) // 2 - 22
    d7.text((tx, 730), tag, font=f_t, fill=(254, 240, 138, 255))
    # Draw crisp smiling icon next to "Safer Lives."
    sx_em = tx + (tb[2] - tb[0]) + 16
    sy_em = 736
    d7.ellipse([sx_em, sy_em, sx_em + 36, sy_em + 36], fill=(250, 204, 21, 255), outline=(234, 179, 8, 255), width=2)
    d7.ellipse([sx_em + 10, sy_em + 11, sx_em + 15, sy_em + 16], fill=(15, 23, 42, 255))
    d7.ellipse([sx_em + 21, sy_em + 11, sx_em + 26, sy_em + 16], fill=(15, 23, 42, 255))
    d7.arc([sx_em + 8, sy_em + 12, sx_em + 28, sy_em + 30], start=15, end=165, fill=(15, 23, 42, 255), width=3)

    foot = "Built for Google Gemini 4 Sprints — Bangalore Edition."
    f_f = load_font(28, bold=True)
    fb = d7.textbbox((0, 0), foot, font=f_f)
    fx = (W - (fb[2] - fb[0])) // 2 - 18
    d7.rounded_rectangle([fx - 40, 804, fx + (fb[2] - fb[0]) + 72, 864], radius=30, fill=(30, 41, 59, 235), outline=(96, 165, 250, 210), width=2)
    d7.text((fx, 816), foot, font=f_f, fill=(241, 245, 249, 255))
    # Draw crisp red heart icon next to footer
    hx = fx + (fb[2] - fb[0]) + 14
    hy = 823
    d7.ellipse([hx, hy, hx + 13, hy + 13], fill=(239, 68, 68, 255))
    d7.ellipse([hx + 11, hy, hx + 24, hy + 13], fill=(239, 68, 68, 255))
    d7.polygon([(hx + 1, hy + 9), (hx + 23, hy + 9), (hx + 12, hy + 23)], fill=(239, 68, 68, 255))
    bg.convert("RGB").save(GFX_V2 / "v2_scene7_closing.png", quality=95)

    # Thumbnail V2: App Hero + Real Road Photo Contrast Inset
    th = Image.new("RGBA", (W, H), (9, 16, 36, 255))
    th = Image.alpha_composite(th, glow.filter(ImageFilter.GaussianBlur(radius=90)))
    dt = ImageDraw.Draw(th)

    hero_src = OUT_DIR / "recordings" / "hero_app_capture.png"
    if hero_src.exists():
        shot = cover_resize(Image.open(hero_src).convert("RGBA"), 920, 560)
        mask = Image.new("L", (920, 560), 0)
        ImageDraw.Draw(mask).rounded_rectangle([0, 0, 920, 560], radius=26, fill=255)
        dt.rounded_rectangle([922, 132, 1858, 708], radius=32, fill=(30, 41, 59, 255), outline=(96, 165, 250, 230), width=4)
        th.paste(shot, (930, 140), mask)

    # Real narrow & wider road thumbnails tucked neatly beneath app shot
    for idx, (fn, tag_t, col) in enumerate([
        ("02_wider_residential_parked_cars.jpg", "Real Road Scan · Wider Street", (245, 158, 11, 255)),
        ("05_extremely_narrow_passage.jpg", "Real Road Scan · Narrow Passage", (239, 68, 68, 255)),
    ]):
        rx = 930 + idx * 470
        ry = 735
        tile = cover_resize(Image.open(pub / fn).convert("RGBA"), 450, 230)
        m2 = Image.new("L", (450, 230), 0)
        ImageDraw.Draw(m2).rounded_rectangle([0, 0, 450, 230], radius=18, fill=255)
        dt.rounded_rectangle([rx - 4, ry - 4, rx + 454, ry + 234], radius=22, fill=(15, 23, 42, 255), outline=col, width=3)
        th.paste(tile, (rx, ry), m2)
        dt.rounded_rectangle([rx + 12, ry + 178, rx + 390, ry + 216], radius=12, fill=(15, 23, 42, 225))
        dt.text((rx + 24, ry + 185), tag_t, font=load_font(20, bold=True), fill=(248, 250, 252, 255))

    draw_logo_badge(dt, 134, 154, size=86)
    dt.text((196, 138), "GOOGLE GEMINI 4 SPRINTS · BENGALURU", font=load_font(24, bold=True), fill=(147, 197, 253, 255))
    dt.text((88, 245), "RouteRight AI", font=load_font(102, bold=True), fill=(255, 255, 255, 255))
    dt.multiline_text((92, 382), "Right Vehicle. Right Road.\nRight Alert. Right Time.", font=load_font(40, bold=False), fill=(226, 232, 240, 255), spacing=12)

    pills = [
        ("Real Road Scan · Gemini 4 Neon", (59, 130, 246, 255)),
        ("Targeted Emergency Corridor Alerts", (239, 68, 68, 255)),
        (f"7 Languages · {TOTAL_AUDIO_ASSETS} Native Audio Assets", (16, 185, 129, 255)),
    ]
    py = 545
    for text, col in pills:
        dt.rounded_rectangle([92, py, 790, py + 64], radius=18, fill=(15, 23, 42, 235), outline=col, width=2)
        dt.ellipse([118, py + 22, 138, py + 42], fill=col)
        dt.text((156, py + 15), text, font=load_font(26, bold=True), fill=(248, 250, 252, 255))
        py += 82

    dt.text((92, 860), "Every vehicle. Every language. Every life matters.", font=load_font(28, bold=True), fill=(110, 231, 183, 255))
    th.convert("RGB").save(OUT_DIR / "RouteRight_AI_Thumbnail_V2.png", quality=95)
    print(f"[gfx_v2] Generated Scene 1 real plates, Scene 6 overlay, Scene 7 closing, and RouteRight_AI_Thumbnail_V2.png")


if __name__ == "__main__":
    asyncio.run(synthesize_v2_audio())
    build_v2_graphics()
