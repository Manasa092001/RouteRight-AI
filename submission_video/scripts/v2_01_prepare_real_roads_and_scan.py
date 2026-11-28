"""
Import all 7 real user-provided Bengaluru road photographs into data/real_roads/:
- data/real_roads/originals/ : untouched originals preserved
- data/real_roads/public/    : EXIF/GPS-stripped, privacy-masked copies (license plates,
                               house identifiers, and distant pedestrians blurred)
Then analyze all 7 privacy-safe copies via the LIVE local RouteRight AI backend
(POST http://127.0.0.1:3001/api/analyze/upload -> Gemini Decision 1 + Gemini 4 Neon)
and save full real responses to submission_video/Road_Scan_Results.json.
"""
import base64
import json
import os
import shutil
import time
import urllib.request
from pathlib import Path
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
UPLOAD_DIR = Path(
    os.getenv("ROUTERIGHT_RAW_ROADS_DIR", str(ROOT / "data" / "real_roads" / "originals"))
)
ORIG_DIR = ROOT / "data" / "real_roads" / "originals"
PUB_DIR = ROOT / "data" / "real_roads" / "public"
ORIG_DIR.mkdir(parents=True, exist_ok=True)
PUB_DIR.mkdir(parents=True, exist_ok=True)

API_URL = "http://127.0.0.1:3001/api/analyze/upload"

# (source_filename, clean_name, human_label, privacy_blur_boxes_normalized)
# Each box is (x1, y1, x2, y2) in [0..1] coordinates.
PHOTOS = [
    (
        "media_1795872485253_bc7100ae.jpg",
        "01_narrow_debris_lane.jpg",
        "Narrow Unpaved Residential Lane with Debris",
        [],
    ),
    (
        "media_1795872485307_743fbefe.jpg",
        "02_wider_residential_parked_cars.jpg",
        "Wider Residential Road with Parked Vehicles (Primary Example 1)",
        [
            (0.465, 0.365, 0.538, 0.400),  # White sedan front plate
            (0.395, 0.348, 0.445, 0.375),  # White SUV front plate
            (0.688, 0.402, 0.742, 0.435),  # Parked dark scooter rear plate
        ],
    ),
    (
        "media_1795872485322_2ce02e47.jpg",
        "03_narrow_passage_ramp_view1.jpg",
        "Narrow Damaged Passage with Entrance Ramp",
        [
            (0.410, 0.425, 0.460, 0.452),  # Distant parked car plate
        ],
    ),
    (
        "media_1795872485335_078c4a16.jpg",
        "04_tight_corner_scooters_cart.jpg",
        "Tight Residential Corner with Parked Scooters & Ramps",
        [
            (0.412, 0.322, 0.452, 0.358),  # House number plaque above gate
            (0.278, 0.492, 0.324, 0.528),  # Left parked scooter rear plate
            (0.748, 0.435, 0.788, 0.470),  # Right parked scooter front plate
        ],
    ),
    (
        "media_1795872485340_688f846b.jpg",
        "05_extremely_narrow_passage.jpg",
        "Extremely Narrow Residential Passage with Steps (Primary Example 2)",
        [],
    ),
    (
        "media_1795872485347_f2d47737.jpg",
        "06_residential_pothole_scooters.jpg",
        "Residential Street with Surface Damage & Parked Scooters",
        [
            (0.015, 0.215, 0.080, 0.250),  # Left scooter plate
            (0.680, 0.212, 0.725, 0.248),  # Right black scooter plate
            (0.395, 0.155, 0.505, 0.225),  # Distant pedestrians in background
        ],
    ),
    (
        "media_1795872485351_6d64591a.jpg",
        "07_tight_corner_debris_view2.jpg",
        "Tight Residential Corner with Stone Block & Debris",
        [
            (0.535, 0.285, 0.580, 0.325),  # House number plaque
            (0.375, 0.445, 0.425, 0.480),  # Left parked scooter rear plate
        ],
    ),
]


def prepare_privacy_safe_copies() -> list[dict]:
    prepared = []
    for src_name, clean_name, label, boxes in PHOTOS:
        src = UPLOAD_DIR / src_name
        if not src.exists():
            raise FileNotFoundError(f"Missing uploaded photo: {src}")

        orig_dst = ORIG_DIR / clean_name
        shutil.copy2(src, orig_dst)

        # Open and create a fresh RGB image (strips ALL EXIF & GPS metadata!)
        with Image.open(src) as im:
            rgb = im.convert("RGB")
            w, h = rgb.size
            for x1, y1, x2, y2 in boxes:
                box = (int(x1 * w), int(y1 * h), int(x2 * w), int(y2 * h))
                region = rgb.crop(box).filter(ImageFilter.GaussianBlur(radius=18))
                rgb.paste(region, box)

            pub_dst = PUB_DIR / clean_name
            # Save with no exif parameter -> zero GPS/EXIF metadata retained
            rgb.save(pub_dst, format="JPEG", quality=92, optimize=True)

        # Verify zero EXIF in public copy
        with Image.open(pub_dst) as check_im:
            exif_len = len(check_im.getexif())
        print(
            f"[privacy] {clean_name}: {w}x{h}, masked_regions={len(boxes)}, public_exif_tags={exif_len}"
        )
        prepared.append(
            {
                "filename": clean_name,
                "label": label,
                "original_path": str(orig_dst),
                "public_path": str(pub_dst),
                "masked_regions_count": len(boxes),
                "exif_stripped": exif_len == 0,
            }
        )
    return prepared


def run_live_gemini_scans(prepared: list[dict]) -> list[dict]:
    results = []
    for idx, item in enumerate(prepared):
        pub_path = Path(item["public_path"])
        raw = pub_path.read_bytes()
        data_url = "data:image/jpeg;base64," + base64.b64encode(raw).decode("ascii")
        payload = json.dumps(
            {
                "image_base64": data_url,
                "mime_type": "image/jpeg",
                "filename": item["filename"],
            }
        ).encode("utf-8")

        req = urllib.request.Request(
            API_URL,
            data=payload,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        print(f"[gemini] Analyzing ({idx + 1}/7) {item['filename']} via {API_URL} ...")
        try:
            with urllib.request.urlopen(req, timeout=45) as resp:
                body = json.loads(resp.read().decode("utf-8"))
                analysis = body.get("analysis", body)
                print(
                    f"  -> status={resp.status}, model={analysis.get('model_used')}, "
                    f"confidence={analysis.get('evidence_confidence') or analysis.get('confidence')}, "
                    f"width_est={analysis.get('estimated_width_m')}"
                )
                results.append(
                    {
                        **item,
                        "scan_status": "ok",
                        "analysis": analysis,
                    }
                )
        except Exception as exc:
            print(f"  -> ERROR: {exc}")
            results.append(
                {
                    **item,
                    "scan_status": "error",
                    "error": str(exc),
                }
            )
        # Respect backend rate limit (18 req / 60s) cleanly
        if idx < len(prepared) - 1:
            time.sleep(3.8)
    return results


def main() -> None:
    prepared = prepare_privacy_safe_copies()
    scanned = run_live_gemini_scans(prepared)
    out_json = ROOT / "submission_video" / "Road_Scan_Results.json"
    out_json.write_text(
        json.dumps(
            {
                "dataset": "Bengaluru Real Residential Road Photographs (7 Privacy-Safe Images)",
                "privacy_protection": "Originals preserved locally; public copies have license plates, house numbers, and pedestrians blurred and all EXIF/GPS metadata stripped.",
                "primary_examples": [
                    "02_wider_residential_parked_cars.jpg",
                    "05_extremely_narrow_passage.jpg",
                ],
                "total_images": len(scanned),
                "results": scanned,
            },
            indent=2,
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )
    print(f"\nSaved complete real Gemini scan results to {out_json}")


if __name__ == "__main__":
    main()
