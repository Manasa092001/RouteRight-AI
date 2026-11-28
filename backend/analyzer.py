"""Gemini road-image analyzer for RouteRight AI (Priorities 3 & 4).

Features:
- Cache-first analysis for local pilot road images in /data/images/ + /data/cache/.
- Live uploaded road photo analysis using:
  1. Gemini Decision 1 (`gemini-decision-1`) zero-output-token pre-screening
     for calibrated road vs. non-road, obstacle, narrow-passage, and uncertainty signals.
  2. Gemini 4 Neon (`gemini-4-neon`, fallback `gemini-2.5-flash`) multimodal analysis
     returning strict Pydantic-validated JSON.
- Anti-hallucination guardrails: estimate only what is visible, never invent exact
  measurements, never return "Verified" from a photo alone (only "Likely" or "Uncertain").
"""

from __future__ import annotations

import base64
import io
import json
import os
from pathlib import Path
from typing import Any, Dict, List, Literal, Optional, Tuple

import httpx
from pydantic import BaseModel, Field

BASE_DIR = Path(__file__).resolve().parent.parent
IMAGES_DIR = BASE_DIR / "data" / "images"
CACHE_DIR = BASE_DIR / "data" / "cache"
CACHE_DIR.mkdir(parents=True, exist_ok=True)

ALLOWED_MIME_TYPES = {"image/jpeg", "image/jpg", "image/png", "image/webp"}
MAX_UPLOAD_BYTES = 8 * 1024 * 1024  # 8 MB

DEFAULT_GEMINI_MODEL = "gemini-4-neon"
FALLBACK_GEMINI_MODEL = "gemini-2.5-flash"
DECISION_MODEL = "gemini-decision-1"
DECISIONS_API_URL = "https://generativelanguage.googleapis.com/v1alpha/decisions"

RatingStr = Literal["Suitable", "Risky", "Unsuitable", "Uncertain"]


class SuitabilityByVehicle(BaseModel):
    bike: RatingStr = "Uncertain"
    auto: RatingStr = "Uncertain"
    car: RatingStr = "Uncertain"
    bus: RatingStr = "Uncertain"
    truck: RatingStr = "Uncertain"
    ambulance: RatingStr = "Uncertain"


class DecisionSignalSummary(BaseModel):
    question: str
    value: str
    confidence: float


class RoadImageAnalysis(BaseModel):
    is_road_image: bool = True
    road_width_estimate: Literal["narrow", "medium", "wide"] = "medium"
    obstacles: List[str] = Field(default_factory=list)
    parking_on_road: bool = False
    suitability_by_vehicle: SuitabilityByVehicle = Field(default_factory=SuitabilityByVehicle)
    confidence: Literal["Likely", "Uncertain"] = "Uncertain"
    reasoning: str
    model_used: Optional[str] = None
    decision_model_used: Optional[str] = None
    decision_signals: List[DecisionSignalSummary] = Field(default_factory=list)
    cached: bool = False


GEMINI_ROAD_PROMPT = """You are assisting a vehicle-aware route advisor prototype.
Analyze ONLY what is clearly visible in this photograph and return STRICT JSON matching this schema:
{
  "is_road_image": true or false,
  "road_width_estimate": "narrow|medium|wide",
  "obstacles": ["list of visible obstacles, e.g. parked cars, narrow walls, potholes"],
  "parking_on_road": true or false,
  "suitability_by_vehicle": {
    "bike": "Suitable|Risky|Unsuitable|Uncertain",
    "auto": "Suitable|Risky|Unsuitable|Uncertain",
    "car": "Suitable|Risky|Unsuitable|Uncertain",
    "bus": "Suitable|Risky|Unsuitable|Uncertain",
    "truck": "Suitable|Risky|Unsuitable|Uncertain",
    "ambulance": "Suitable|Risky|Unsuitable|Uncertain"
  },
  "confidence": "Likely|Uncertain",
  "reasoning": "One or two cautious, plain-language sentences explaining what is visible."
}

CRITICAL RULES:
1. If the image is NOT an outdoor road, street, lane, alley, bridge, or drivable path, set "is_road_image" to false, set "confidence" to "Uncertain", and set EVERY vehicle suitability to "Uncertain".
2. Estimate ONLY what is visible in the image. NEVER invent exact meter measurements.
3. If there is no clear scale reference (such as a vehicle, person, or lane markings), set "confidence" to "Uncertain".
4. Never claim a road is guaranteed safe. Use cautious wording (e.g. "appears passable", "may be tight").
5. For "ambulance", apply the strictest standard: mark as "Risky" or "Unsuitable" if parked vehicles or narrow lanes could block emergency passage.
6. Return ONLY valid JSON with no markdown fences or extra text.
"""


def _cache_path_for(image_filename: str) -> Path:
    stem = Path(image_filename).stem
    return CACHE_DIR / f"{stem}.json"


def load_cached_analysis(image_filename: Optional[str]) -> Optional[RoadImageAnalysis]:
    """Load and validate a cached Gemini result from /data/cache/*.json if available."""
    if not image_filename:
        return None
    cache_file = _cache_path_for(image_filename)
    if not cache_file.exists():
        return None
    try:
        raw = json.loads(cache_file.read_text(encoding="utf-8"))
        parsed = RoadImageAnalysis.model_validate(raw)
        parsed.cached = True
        return parsed
    except Exception:
        return None


def save_cached_analysis(image_filename: str, analysis: RoadImageAnalysis) -> None:
    """Persist a validated Gemini result to /data/cache/<stem>.json."""
    cache_file = _cache_path_for(image_filename)
    cache_file.parent.mkdir(parents=True, exist_ok=True)
    cache_file.write_text(
        json.dumps(analysis.model_dump(), indent=2),
        encoding="utf-8",
    )


def run_decisions_prescreen(
    image_bytes: bytes,
    mime_type: str,
    api_key: str,
) -> Tuple[Optional[str], List[DecisionSignalSummary], Optional[bool]]:
    """Run Gemini Decision 1 zero-output-token pre-screening on an uploaded road photo.

    Returns (decision_model_used, signals, is_road_override).
    Gracefully returns (None, [], None) if unavailable so analysis never blocks.
    """
    b64_data = base64.b64encode(image_bytes).decode("ascii")
    payload = {
        "model": DECISION_MODEL,
        "input": [
            {
                "type": "image",
                "data": b64_data,
                "mime_type": mime_type,
            }
        ],
        "questions": {
            "is_road_image": {
                "type": "noul",
                "instructions": (
                    "Does this photograph show an outdoor drivable road, street, lane, "
                    "alley, bridge, or path (and NOT an indoor room, document, or screenshot)?"
                ),
            },
            "has_visible_obstacles": {
                "type": "noul",
                "instructions": (
                    "Are there visible obstacles on or along the road such as parked vehicles, "
                    "barriers, debris, or encroachments?"
                ),
            },
            "is_narrow_passage": {
                "type": "noul",
                "instructions": (
                    "Does the road look like a tight or narrow passage that may restrict "
                    "larger four-wheeled vehicles?"
                ),
            },
        },
    }
    try:
        resp = httpx.post(
            DECISIONS_API_URL,
            headers={
                "x-goog-api-key": api_key,
                "User-Agent": "aistudio-build",
                "Content-Type": "application/json",
            },
            json=payload,
            timeout=10.0,
        )
        if resp.status_code != 200:
            return None, [], None
        body = resp.json()
        answers = body.get("answers", {})
        signals: List[DecisionSignalSummary] = []
        is_road_override: Optional[bool] = None

        for q_name, ans in answers.items():
            if not isinstance(ans, dict):
                continue
            conf = float(ans.get("confidence", ans.get("noul", 0.0)))
            noul_val = ans.get("noul")
            if isinstance(noul_val, (int, float)):
                label = "Yes" if noul_val >= 0.5 else "No"
                if q_name == "is_road_image" and noul_val < 0.25:
                    is_road_override = False
            else:
                label = str(ans.get("choice", "unknown"))
            signals.append(
                DecisionSignalSummary(
                    question=q_name,
                    value=label,
                    confidence=round(conf, 2),
                )
            )
        return DECISION_MODEL, signals, is_road_override
    except Exception:
        return None, [], None


def _call_gemini_vision(image_bytes: bytes, api_key: str) -> Tuple[RoadImageAnalysis, str]:
    """Call Gemini 4 Neon (or fallback model) with strict JSON schema output."""
    from google import genai
    from google.genai import types
    from PIL import Image

    configured = os.getenv("GEMINI_MODEL", DEFAULT_GEMINI_MODEL).strip() or DEFAULT_GEMINI_MODEL
    candidates = [configured]
    if FALLBACK_GEMINI_MODEL not in candidates:
        candidates.append(FALLBACK_GEMINI_MODEL)

    client = genai.Client(api_key=api_key)
    img = Image.open(io.BytesIO(image_bytes))
    img.load()

    last_err: Optional[Exception] = None
    for model_name in candidates:
        try:
            response = client.models.generate_content(
                model=model_name,
                contents=[GEMINI_ROAD_PROMPT, img],
                config=types.GenerateContentConfig(
                    response_mime_type="application/json",
                    temperature=0.1,
                ),
            )
            raw_text = (response.text or "").strip()
            parsed = json.loads(raw_text)
            validated = RoadImageAnalysis.model_validate(parsed)
            validated.model_used = model_name
            validated.cached = False
            return validated, model_name
        except Exception as exc:
            last_err = exc
            continue

    raise RuntimeError(f"Gemini vision analysis failed: {last_err}")


def analyze_road_image(
    image_filename: Optional[str],
    force_refresh: bool = False,
) -> Optional[RoadImageAnalysis]:
    """Analyze a local road image from /data/images using cache-first Gemini.

    - Always checks /data/cache first unless force_refresh=True.
    - If GEMINI_API_KEY is missing or the live API call fails, silently returns
      the cached result (or None) so the demo never breaks.
    """
    if not image_filename:
        return None

    cached = load_cached_analysis(image_filename)
    if cached and not force_refresh:
        return cached

    image_path = IMAGES_DIR / image_filename
    if not image_path.exists():
        return cached

    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        return cached

    try:
        image_bytes = image_path.read_bytes()
        validated, _ = _call_gemini_vision(image_bytes, api_key)
        save_cached_analysis(image_filename, validated)
        return validated
    except Exception:
        return cached


def analyze_uploaded_road_image(
    image_base64: str,
    mime_type: str,
) -> RoadImageAnalysis:
    """Validate and analyze a user-uploaded road photograph live with Gemini.

    Raises ValueError for invalid MIME type, corrupt base64, or oversized files.
    Raises RuntimeError if GEMINI_API_KEY is missing or live API call fails.
    """
    clean_mime = mime_type.strip().lower()
    if clean_mime == "image/jpg":
        clean_mime = "image/jpeg"
    if clean_mime not in ALLOWED_MIME_TYPES:
        raise ValueError("Unsupported image type. Upload a JPEG, PNG, or WebP photo.")

    raw_b64 = image_base64.strip()
    if "," in raw_b64 and raw_b64.startswith("data:"):
        raw_b64 = raw_b64.split(",", 1)[1]

    try:
        image_bytes = base64.b64decode(raw_b64, validate=True)
    except Exception as exc:
        raise ValueError("Invalid base64 image payload.") from exc

    if not image_bytes:
        raise ValueError("Uploaded image is empty.")
    if len(image_bytes) > MAX_UPLOAD_BYTES:
        raise ValueError("Image exceeds the 8 MB upload limit.")

    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError("GEMINI_API_KEY is not configured on the server.")

    # Step 1: Calibrated zero-output-token pre-screening with gemini-decision-1
    decision_model, signals, is_road_override = run_decisions_prescreen(
        image_bytes, clean_mime, api_key
    )
    if is_road_override is False:
        return RoadImageAnalysis(
            is_road_image=False,
            road_width_estimate="medium",
            obstacles=[],
            parking_on_road=False,
            suitability_by_vehicle=SuitabilityByVehicle(),
            confidence="Uncertain",
            reasoning=(
                "This image does not appear to show an outdoor road or street. "
                "Please upload a clear outdoor road photograph for vehicle suitability analysis."
            ),
            model_used=None,
            decision_model_used=decision_model,
            decision_signals=signals,
            cached=False,
        )

    # Step 2: Multimodal analysis with gemini-4-neon (fallback gemini-2.5-flash)
    analysis, _ = _call_gemini_vision(image_bytes, api_key)
    analysis.decision_model_used = decision_model
    analysis.decision_signals = signals

    # Guardrail: if model says not a road, force all vehicles & confidence to Uncertain
    if not analysis.is_road_image:
        analysis.suitability_by_vehicle = SuitabilityByVehicle()
        analysis.confidence = "Uncertain"

    return analysis
