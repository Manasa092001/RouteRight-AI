"""
Generate crisp 1920x1080 Full HD motion-ready graphics:
- Scene 1 intro frames (Bengaluru road photos + RouteRight AI branded reveal)
- Scene 6 multilingual language bar overlay (transparent PNG)
- Scene 7 closing card (logo, 3 core innovations, hackathon badge)
- RouteRight_AI_Thumbnail.png (1920x1080 hackathon submission thumbnail)
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = ROOT / "submission_video"
GFX_DIR = OUT_DIR / "work" / "gfx"
GFX_DIR.mkdir(parents=True, exist_ok=True)

W, H = 1920, 1080


def load_font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont:
    candidates = (
        [
            "C:/Windows/Fonts/segoeuib.ttf",
            "C:/Windows/Fonts/arialbd.ttf",
            "C:/Windows/Fonts/calibrib.ttf",
        ]
        if bold
        else [
            "C:/Windows/Fonts/segoeui.ttf",
            "C:/Windows/Fonts/arial.ttf",
            "C:/Windows/Fonts/calibri.ttf",
        ]
    )
    for path in candidates:
        if Path(path).exists():
            return ImageFont.truetype(path, size)
    return ImageFont.load_default()


def cover_resize(img: Image.Image, tw: int, th: int) -> Image.Image:
    iw, ih = img.size
    scale = max(tw / iw, th / ih)
    nw, nh = int(iw * scale), int(ih * scale)
    resized = img.resize((nw, nh), Image.Resampling.LANCZOS)
    left = (nw - tw) // 2
    top = (nh - th) // 2
    return resized.crop((left, top, left + tw, top + th))


def draw_logo_badge(draw: ImageDraw.ImageDraw, cx: int, cy: int, size: int = 88) -> None:
    r = size // 2
    draw.rounded_rectangle(
        [cx - r, cy - r, cx + r, cy + r],
        radius=int(size * 0.26),
        fill=(37, 99, 235, 255),
        outline=(96, 165, 250, 255),
        width=3,
    )
    # Compass ring + needle
    cr = int(r * 0.56)
    draw.ellipse(
        [cx - cr, cy - cr, cx + cr, cy + cr],
        outline=(255, 255, 255, 255),
        width=4,
    )
    # North-east needle
    draw.polygon(
        [
            (cx + int(cr * 0.55), cy - int(cr * 0.55)),
            (cx + int(cr * 0.14), cy + int(cr * 0.14)),
            (cx - int(cr * 0.55), cy + int(cr * 0.55)),
            (cx - int(cr * 0.14), cy - int(cr * 0.14)),
        ],
        fill=(255, 255, 255, 255),
    )


def make_scene1_cards() -> None:
    """
    Create 3 clean Bengaluru road backdrop plates (2200x1238 for smooth Ken Burns pan/zoom)
    plus a high-craft RouteRight AI branded reveal plate.
    """
    road_specs = [
        ("old_madras_wide.jpg", "scene1_road1.png", "Bengaluru Arterial Roads", "Shared by motorcycles, cars, buses, trucks & ambulances"),
        ("12th_main_parked.jpg", "scene1_road2.png", "Dynamic Urban Constraints", "Parked vehicles & narrow lanes change passability per vehicle"),
        ("5th_cross_narrow.jpg", "scene1_road3.png", "Vehicle-Specific Reality", "A motorcycle route may completely block a truck or ambulance"),
    ]
    for src_name, out_name, badge_title, badge_sub in road_specs:
        src = ROOT / "data" / "images" / src_name
        base = Image.open(src).convert("RGBA")
        canvas = cover_resize(base, W, H)

        # Dark cinematic vignette/gradient overlay
        overlay = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        od = ImageDraw.Draw(overlay)
        for y in range(H):
            # Stronger dark tint at top & bottom for crisp legibility
            alpha = int(110 + 95 * abs((y - H * 0.45) / (H * 0.55)))
            alpha = min(215, max(95, alpha))
            od.line([(0, y), (W, y)], fill=(8, 15, 32, alpha))
        canvas = Image.alpha_composite(canvas, overlay)

        d = ImageDraw.Draw(canvas)
        # Top-left pill
        f_pill = load_font(26, bold=True)
        d.rounded_rectangle([72, 64, 495, 118], radius=27, fill=(15, 23, 42, 210), outline=(59, 130, 246, 200), width=2)
        d.ellipse([96, 82, 114, 100], fill=(59, 130, 246, 255))
        d.text((128, 74), "BENGALURU · URBAN MOBILITY", font=f_pill, fill=(226, 232, 240, 255))

        # Left lower-middle editorial callout
        f_title = load_font(62, bold=True)
        f_sub = load_font(34, bold=False)
        d.text((76, 680), badge_title, font=f_title, fill=(255, 255, 255, 255))
        d.text((78, 760), badge_sub, font=f_sub, fill=(203, 213, 225, 255))

        canvas.convert("RGB").save(GFX_DIR / out_name, quality=95)

    # Branded Reveal Plate (RouteRight AI — Every vehicle. Every language. Every life matters.)
    bg = Image.new("RGBA", (W, H), (9, 16, 36, 255))
    d = ImageDraw.Draw(bg)
    # Subtle radial-like glow ellipses
    glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse([480, 120, 1440, 960], fill=(37, 99, 235, 70))
    gd.ellipse([260, 420, 980, 1020], fill=(16, 185, 129, 38))
    gd.ellipse([1050, 80, 1750, 720], fill=(99, 102, 241, 45))
    glow = glow.filter(ImageFilter.GaussianBlur(radius=95))
    bg = Image.alpha_composite(bg, glow)
    d = ImageDraw.Draw(bg)

    # Subtle grid lines
    for x in range(0, W, 96):
        d.line([(x, 0), (x, H)], fill=(148, 163, 184, 14), width=1)
    for y in range(0, H, 96):
        d.line([(0, y), (W, y)], fill=(148, 163, 184, 14), width=1)

    draw_logo_badge(d, W // 2, 310, size=116)

    f_brand = load_font(104, bold=True)
    f_tag = load_font(44, bold=False)
    f_event = load_font(28, bold=True)

    brand_text = "RouteRight AI"
    bb = d.textbbox((0, 0), brand_text, font=f_brand)
    d.text(((W - (bb[2] - bb[0])) // 2, 410), brand_text, font=f_brand, fill=(255, 255, 255, 255))

    tag_text = "Every vehicle. Every language. Every life matters."
    tb = d.textbbox((0, 0), tag_text, font=f_tag)
    d.text(((W - (tb[2] - tb[0])) // 2, 550), tag_text, font=f_tag, fill=(147, 197, 253, 255))

    # 3 color indicator pills
    pills = [
        ("● Green · Suitable", (16, 185, 129, 255)),
        ("● Orange · Caution / Uncertain", (245, 158, 11, 255)),
        ("● Red · Incompatible", (239, 68, 68, 255)),
    ]
    px = 450
    for label, col in pills:
        f_p = load_font(24, bold=True)
        pb = d.textbbox((0, 0), label, font=f_p)
        pw = (pb[2] - pb[0]) + 46
        d.rounded_rectangle([px, 650, px + pw, 700], radius=25, fill=(15, 23, 42, 220), outline=col, width=2)
        d.text((px + 23, 660), label, font=f_p, fill=(241, 245, 249, 255))
        px += pw + 24

    ev_text = "GOOGLE GEMINI 4 SPRINTS — BANGALORE EDITION"
    eb = d.textbbox((0, 0), ev_text, font=f_event)
    d.text(((W - (eb[2] - eb[0])) // 2, 770), ev_text, font=f_event, fill=(148, 163, 184, 255))

    bg.convert("RGB").save(GFX_DIR / "scene1_brand.png", quality=95)
    print("[gfx] Created Scene 1 plates")


def make_scene6_multilingual_overlay() -> None:
    """Create sleek top/right overlay badge listing all 7 supported languages + 84 audio assets."""
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    # Top-right floating showcase card
    card_x, card_y, card_w, card_h = 1230, 88, 634, 246
    d.rounded_rectangle(
        [card_x, card_y, card_x + card_w, card_y + card_h],
        radius=24,
        fill=(15, 23, 42, 232),
        outline=(59, 130, 246, 220),
        width=2,
    )
    f_hdr = load_font(24, bold=True)
    f_sub = load_font(20, bold=False)
    f_chip = load_font(20, bold=True)

    d.text((card_x + 26, card_y + 20), "MULTILINGUAL HYBRID VOICE ENGINE", font=f_hdr, fill=(147, 197, 253, 255))
    d.text((card_x + 26, card_y + 52), "7 Languages · 84 Bundled Native Audio Assets", font=f_sub, fill=(203, 213, 225, 255))

    langs = [
        ("English", True),
        ("Kannada", True),
        ("Hindi", True),
        ("Tamil", False),
        ("Telugu", False),
        ("Marathi", False),
        ("Arabic", False),
    ]
    cx, cy = card_x + 26, card_y + 98
    for name, featured in langs:
        tb = d.textbbox((0, 0), name, font=f_chip)
        cw = (tb[2] - tb[0]) + 32
        if cx + cw > card_x + card_w - 20:
            cx = card_x + 26
            cy += 50
        fill = (37, 99, 235, 240) if featured else (30, 41, 59, 230)
        outline = (147, 197, 253, 255) if featured else (71, 85, 105, 220)
        d.rounded_rectangle([cx, cy, cx + cw, cy + 38], radius=19, fill=fill, outline=outline, width=2)
        d.text((cx + 16, cy + 6), name, font=f_chip, fill=(255, 255, 255, 255))
        cx += cw + 12

    d.text((card_x + 26, card_y + 206), "Live samples playing: English · Kannada · Hindi", font=f_sub, fill=(110, 231, 183, 255))
    img.save(GFX_DIR / "scene6_lang_overlay.png")
    print("[gfx] Created Scene 6 language overlay")


def make_scene7_closing() -> None:
    """Create Scene 7 Full HD closing card with logo, 3 innovations, and hackathon attribution."""
    bg = Image.new("RGBA", (W, H), (9, 16, 36, 255))
    glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse([540, 40, 1380, 680], fill=(37, 99, 235, 72))
    gd.ellipse([140, 480, 820, 1020], fill=(16, 185, 129, 44))
    gd.ellipse([1120, 480, 1820, 1020], fill=(239, 68, 68, 38))
    glow = glow.filter(ImageFilter.GaussianBlur(radius=95))
    bg = Image.alpha_composite(bg, glow)
    d = ImageDraw.Draw(bg)

    draw_logo_badge(d, W // 2, 168, size=102)

    f_brand = load_font(86, bold=True)
    f_sub = load_font(34, bold=False)
    brand = "RouteRight AI"
    bb = d.textbbox((0, 0), brand, font=f_brand)
    d.text(((W - (bb[2] - bb[0])) // 2, 245), brand, font=f_brand, fill=(255, 255, 255, 255))

    tagline = "Every vehicle. Every language. Every life matters."
    tb = d.textbbox((0, 0), tagline, font=f_sub)
    d.text(((W - (tb[2] - tb[0])) // 2, 355), tagline, font=f_sub, fill=(147, 197, 253, 255))

    # 3 Core Innovations Cards
    cards = [
        (
            "01",
            "Vehicle Awareness",
            "6 motorized profiles with deterministic\nGreen / Orange / Red route evaluation\nand honest evidence provenance.",
            (16, 185, 129, 255),
        ),
        (
            "02",
            "Gemini Road Intelligence",
            "Gemini 4 Neon & Gemini Decision 1\nanalyze road imagery and communicate\nuncertainty without inventing facts.",
            (59, 130, 246, 255),
        ),
        (
            "03",
            "Smart Emergency Corridor",
            "Route-aware ambulance simulation with\ntargeted multilingual voice alerts\nacross 7 languages & 84 audio assets.",
            (239, 68, 68, 255),
        ),
    ]
    cw, ch, gap = 520, 270, 44
    start_x = (W - (3 * cw + 2 * gap)) // 2
    cy = 460
    f_num = load_font(24, bold=True)
    f_ctitle = load_font(32, bold=True)
    f_cdesc = load_font(23, bold=False)

    for i, (num, title, desc, accent) in enumerate(cards):
        x = start_x + i * (cw + gap)
        d.rounded_rectangle(
            [x, cy, x + cw, cy + ch],
            radius=24,
            fill=(15, 23, 42, 232),
            outline=accent,
            width=2,
        )
        # Top accent bar
        d.rounded_rectangle([x + 28, cy + 26, x + 88, cy + 62], radius=12, fill=accent)
        d.text((x + 44, cy + 30), num, font=f_num, fill=(255, 255, 255, 255))
        d.text((x + 28, cy + 84), title, font=f_ctitle, fill=(255, 255, 255, 255))
        d.multiline_text((x + 28, cy + 138), desc, font=f_cdesc, fill=(203, 213, 225, 255), spacing=8)

    # Bottom Hackathon Footer
    f_foot = load_font(30, bold=True)
    foot = "Built for Google Gemini 4 Sprints — Bangalore Edition"
    fb = d.textbbox((0, 0), foot, font=f_foot)
    d.rounded_rectangle(
        [(W - (fb[2] - fb[0])) // 2 - 42, 795, (W + (fb[2] - fb[0])) // 2 + 42, 858],
        radius=31,
        fill=(30, 41, 59, 235),
        outline=(96, 165, 250, 200),
        width=2,
    )
    d.text(((W - (fb[2] - fb[0])) // 2, 808), foot, font=f_foot, fill=(241, 245, 249, 255))

    bg.convert("RGB").save(GFX_DIR / "scene7_closing.png", quality=95)
    print("[gfx] Created Scene 7 closing card")


def make_thumbnail(hero_app_path: Path | None = None) -> None:
    """Create a 1920x1080 high-contrast hackathon thumbnail."""
    bg = Image.new("RGBA", (W, H), (9, 16, 36, 255))
    glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse([-120, -80, 960, 920], fill=(37, 99, 235, 85))
    gd.ellipse([900, 180, 1980, 1140], fill=(16, 185, 129, 55))
    glow = glow.filter(ImageFilter.GaussianBlur(radius=90))
    bg = Image.alpha_composite(bg, glow)
    d = ImageDraw.Draw(bg)

    # Right side: angled / framed real app screenshot
    app_src = hero_app_path if (hero_app_path and hero_app_path.exists()) else (ROOT / "docs" / "screenshots" / "car.png")
    if app_src.exists():
        shot = Image.open(app_src).convert("RGBA")
        shot = cover_resize(shot, 960, 620)
        # Round corners
        mask = Image.new("L", (960, 620), 0)
        ImageDraw.Draw(mask).rounded_rectangle([0, 0, 960, 620], radius=28, fill=255)
        frame_x, frame_y = 890, 210
        d.rounded_rectangle(
            [frame_x - 8, frame_y - 8, frame_x + 968, frame_y + 628],
            radius=34,
            fill=(30, 41, 59, 255),
            outline=(96, 165, 250, 230),
            width=4,
        )
        bg.paste(shot, (frame_x, frame_y), mask)

    # Left side typography
    draw_logo_badge(d, 134, 154, size=86)
    f_badge = load_font(24, bold=True)
    d.text((196, 138), "GOOGLE GEMINI 4 SPRINTS · BENGALURU", font=f_badge, fill=(147, 197, 253, 255))

    f_h1 = load_font(102, bold=True)
    f_h2 = load_font(40, bold=False)
    d.text((88, 255), "RouteRight AI", font=f_h1, fill=(255, 255, 255, 255))
    d.multiline_text(
        (92, 392),
        "Vehicle-Aware Navigation &\nSmart Emergency Corridor",
        font=f_h2,
        fill=(226, 232, 240, 255),
        spacing=12,
    )

    # 3 crisp feature pills
    pills = [
        ("6 Motorized Vehicle Profiles", (16, 185, 129, 255)),
        ("Gemini 4 Neon Road Intelligence", (59, 130, 246, 255)),
        ("7-Language Voice Alerts (84 Assets)", (239, 68, 68, 255)),
    ]
    py = 545
    f_p = load_font(26, bold=True)
    for text, col in pills:
        d.rounded_rectangle([92, py, 740, py + 62], radius=18, fill=(15, 23, 42, 235), outline=col, width=2)
        d.ellipse([118, py + 21, 138, py + 41], fill=col)
        d.text((156, py + 14), text, font=f_p, fill=(248, 250, 252, 255))
        py += 80

    f_tag = load_font(28, bold=True)
    d.text((92, 855), "Every vehicle. Every language. Every life matters.", font=f_tag, fill=(110, 231, 183, 255))

    bg.convert("RGB").save(OUT_DIR / "RouteRight_AI_Thumbnail.png", quality=95)
    print(f"[gfx] Created {OUT_DIR / 'RouteRight_AI_Thumbnail.png'}")


if __name__ == "__main__":
    make_scene1_cards()
    make_scene6_multilingual_overlay()
    make_scene7_closing()
    hero = OUT_DIR / "recordings" / "hero_app_capture.png"
    make_thumbnail(hero if hero.exists() else None)
