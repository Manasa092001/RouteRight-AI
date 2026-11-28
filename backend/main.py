"""FastAPI entrypoint for RouteRight AI.

Endpoints:
- GET  /api/health
- GET  /api/profiles           (Starting vehicle profiles, not guarantees)
- GET  /api/segments           (Pilot Bengaluru road segments)
- GET  /api/places/suggest     (India-wide biased autocomplete + offline fallback)
- POST /api/routes             (OSRM / Google Routes + profiles/scoring + coverage + plausibility)
- POST /api/analyze            (Cache-first Gemini road image analyzer for pilot images)
- POST /api/analyze/upload     (Live road photo upload -> gemini-decision-1 + gemini-4-neon)
- GET  /api/emergency/status   (Current Smart Emergency Corridor snapshot)
- POST /api/emergency/start    (Opt-in demo corridor start; real mode blocked 403)
- POST /api/emergency/progress (Update simulated moving ambulance progress)
- POST /api/emergency/end      (End/clear active corridor)
- GET  /api/emergency/stream   (SSE live multilingual emergency alerts)
"""

from __future__ import annotations

import os
import time
from collections import defaultdict, deque
from pathlib import Path
from typing import Any, Deque, Dict, List, Literal, Optional

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from backend.analyzer import (
    DECISION_MODEL,
    DEFAULT_GEMINI_MODEL,
    analyze_road_image,
    analyze_uploaded_road_image,
)
from backend.emergency import DriverPlacement, emergency_manager
from backend.osm_enrichment import enrich_routes_parallel
from backend.places import import_google_maps_link, reverse_geocode_india, suggest_places
from backend.profiles import VehicleId, get_profile
from backend.routing import fetch_alternative_routes
from backend.scoring import (
    get_profiles_metadata,
    load_segments,
    rank_routes,
    score_route,
)

# Load .env if present (never required — Demo Mode works with zero keys)
load_dotenv()

LONG_TRIP_WARNING_VEHICLES = {"auto", "bike", "ambulance"}
LONG_TRIP_THRESHOLD_KM = 500.0

NO_COVERAGE_BANNER_TEXT = (
    "Distance and time are live. Vehicle suitability data is not yet available "
    "for this area. Pilot coverage: Indiranagar–Ulsoor, Bengaluru."
)

app = FastAPI(
    title="RouteRight AI API",
    description="Vehicle-aware route advisor backend (hackathon prototype)",
    version="2.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Lightweight per-IP sliding-window rate limiter to protect Gemini & routing endpoints
_RATE_BUCKETS: Dict[str, Deque[float]] = defaultdict(deque)


@app.middleware("http")
async def rate_limit_middleware(request: Request, call_next: Any) -> Any:
    path = request.url.path
    if path.startswith("/api/") and path not in ("/api/health", "/api/emergency/stream"):
        client_ip = request.client.host if request.client else "unknown"
        limit = 18 if path == "/api/analyze/upload" else 120
        bucket_key = f"{client_ip}:{path if path == '/api/analyze/upload' else 'api'}"
        now = time.time()
        q = _RATE_BUCKETS[bucket_key]
        while q and now - q[0] > 60.0:
            q.popleft()
        if len(q) >= limit:
            return JSONResponse(
                status_code=429,
                content={"detail": "Rate limit exceeded. Please wait a moment and try again."},
            )
        q.append(now)
    return await call_next(request)

# Serve local road images from /data/images (never Google Street View)
DATA_IMAGES_DIR = Path(__file__).resolve().parent.parent / "data" / "images"
DATA_IMAGES_DIR.mkdir(parents=True, exist_ok=True)
app.mount("/data/images", StaticFiles(directory=str(DATA_IMAGES_DIR)), name="road-images")


class RouteRequest(BaseModel):
    vehicle: VehicleId = Field(..., description="Selected vehicle type")
    start: str = Field(default="", description="Start location text")
    destination: str = Field(default="", description="Destination location text")
    start_lat: Optional[float] = Field(default=None, description="Confirmed start latitude")
    start_lng: Optional[float] = Field(default=None, description="Confirmed start longitude")
    dest_lat: Optional[float] = Field(default=None, description="Confirmed destination latitude")
    dest_lng: Optional[float] = Field(default=None, description="Confirmed destination longitude")
    bias_lat: Optional[float] = Field(default=None, description="Optional user geolocation latitude")
    bias_lng: Optional[float] = Field(default=None, description="Optional user geolocation longitude")
    use_demo_trip: bool = Field(default=False, description="Use bundled Bengaluru demo trip")


class AnalyzeRequest(BaseModel):
    image_filename: str = Field(..., description="Filename inside /data/images")
    force_refresh: bool = Field(default=False, description="Bypass /data/cache and call Gemini live")


class UploadAnalyzeRequest(BaseModel):
    image_base64: str = Field(..., min_length=16, description="Base64 or data-URL encoded road image")
    mime_type: str = Field(default="image/jpeg", description="MIME type (image/jpeg, image/png, image/webp)")
    filename: str = Field(default="uploaded_road.jpg", description="Original filename for display only")


class EmergencyStartRequest(BaseModel):
    mode: Literal["demo", "real"] = Field(default="demo", description="Only demo mode is allowed")
    route_name: str = Field(default="Google Ananta → Google Bagmane Tech Park", description="Active ambulance route name")
    coordinates: List[List[float]] = Field(default_factory=list, description="Route polyline coordinates")
    session_id: str = Field(default="default", description="Isolated demo session identifier")


class EmergencyProgressRequest(BaseModel):
    progress: float = Field(..., ge=0.0, le=1.0, description="Ambulance progress along route (0.0 - 1.0)")
    session_id: str = Field(default="default", description="Isolated demo session identifier")


class EmergencyEndRequest(BaseModel):
    session_id: str = Field(default="default", description="Isolated demo session identifier")


@app.get("/api/health")
async def health_check() -> Dict[str, Any]:
    return {
        "status": "ok",
        "gemini_configured": bool(os.getenv("GEMINI_API_KEY", "").strip()),
        "gemini_model": os.getenv("GEMINI_MODEL", DEFAULT_GEMINI_MODEL).strip() or DEFAULT_GEMINI_MODEL,
        "decision_model": DECISION_MODEL,
        "google_maps_configured": bool(os.getenv("GOOGLE_MAPS_API_KEY", "").strip()),
    }


@app.get("/api/profiles")
async def api_profiles() -> Dict[str, Any]:
    return get_profiles_metadata()


@app.get("/api/segments")
async def api_segments() -> Dict[str, Any]:
    return {"segments": load_segments()}


class MapsLinkRequest(BaseModel):
    url: str = Field(..., min_length=8, description="Shared Google Maps link")


@app.get("/api/places/suggest")
async def api_suggest_places(
    q: str = Query(..., min_length=1, description="Search query"),
    lat: Optional[float] = Query(default=None, description="Optional bias latitude"),
    lng: Optional[float] = Query(default=None, description="Optional bias longitude"),
) -> Dict[str, Any]:
    """Return up to 5 India-only place suggestions."""
    return await suggest_places(query=q, bias_lat=lat, bias_lng=lng, limit=5)


@app.get("/api/places/reverse")
async def api_reverse_geocode(
    lat: float = Query(..., description="Actual GPS latitude"),
    lng: float = Query(..., description="Actual GPS longitude"),
) -> Dict[str, Any]:
    """Reverse-geocode live GPS coordinates inside India without altering exact lat/lng."""
    try:
        return await reverse_geocode_india(lat=lat, lng=lng)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/places/import-maps-link")
async def api_import_maps_link(req: MapsLinkRequest) -> Dict[str, Any]:
    """SSRF-safe Google Maps link import restricted to India."""
    try:
        place = await import_google_maps_link(req.url)
        return {"place": place}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/analyze")
async def api_analyze_image(req: AnalyzeRequest) -> Dict[str, Any]:
    """Analyze a local image in /data/images via cache-first Gemini."""
    safe_name = Path(req.image_filename).name
    result = analyze_road_image(safe_name, force_refresh=req.force_refresh)
    if result is None:
        raise HTTPException(
            status_code=404,
            detail="No cached or live Gemini analysis available for this image.",
        )
    return {
        "image_filename": safe_name,
        "image_url": f"/data/images/{safe_name}",
        "analysis": result.model_dump(),
    }


@app.post("/api/analyze/upload")
async def api_analyze_uploaded_image(req: UploadAnalyzeRequest) -> Dict[str, Any]:
    """Analyze a live uploaded road photograph using gemini-decision-1 + gemini-4-neon."""
    try:
        result = analyze_uploaded_road_image(
            image_base64=req.image_base64,
            mime_type=req.mime_type,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    return {
        "filename": Path(req.filename).name,
        "analysis": result.model_dump(),
        "disclaimer": (
            "Photo analysis is an AI estimate (Likely / Uncertain), never a verified measurement "
            "or safety guarantee. Always verify road clearance in person."
        ),
    }


@app.get("/api/emergency/status")
async def api_emergency_status(
    lang: str = Query(default="en", description="Preferred language code"),
    placement: DriverPlacement = Query(default="ahead", description="Participating driver placement"),
    lat: Optional[float] = Query(default=None, description="Optional live driver latitude"),
    lng: Optional[float] = Query(default=None, description="Optional live driver longitude"),
    session_id: str = Query(default="default", description="Isolated demo session identifier"),
) -> Dict[str, Any]:
    return emergency_manager.build_snapshot(
        lang=lang,
        placement=placement,
        driver_lat=lat,
        driver_lng=lng,
        session_id=session_id,
    )


@app.post("/api/emergency/start")
async def api_emergency_start(req: EmergencyStartRequest) -> Dict[str, Any]:
    if req.mode != "demo":
        raise HTTPException(
            status_code=403,
            detail={
                "error_code": "REAL_EMERGENCY_DISABLED",
                "message": (
                    "Real-world emergency activation is disabled until official dispatch authority "
                    "verification is integrated. Use Demonstration Mode only."
                ),
            },
        )
    return emergency_manager.start_corridor(
        route_name=req.route_name,
        coordinates=req.coordinates,
        mode="demo",
        session_id=req.session_id,
    )


@app.post("/api/emergency/progress")
async def api_emergency_progress(req: EmergencyProgressRequest) -> Dict[str, Any]:
    return emergency_manager.update_progress(req.progress, session_id=req.session_id)


@app.post("/api/emergency/end")
async def api_emergency_end(
    req: Optional[EmergencyEndRequest] = None,
    session_id: str = Query(default="default", description="Isolated demo session identifier"),
) -> Dict[str, Any]:
    sid = req.session_id if req and req.session_id else session_id
    return emergency_manager.end_corridor(session_id=sid)


@app.get("/api/emergency/stream")
async def api_emergency_stream(
    placement: DriverPlacement = Query(default="ahead", description="Driver placement for selective targeting"),
    lat: Optional[float] = Query(default=None, description="Optional live driver latitude"),
    lng: Optional[float] = Query(default=None, description="Optional live driver longitude"),
    session_id: str = Query(default="default", description="Isolated demo session identifier"),
) -> StreamingResponse:
    return StreamingResponse(
        emergency_manager.subscribe(
            placement=placement,
            driver_lat=lat,
            driver_lng=lng,
            session_id=session_id,
        ),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@app.post("/api/routes")
async def get_routes(req: RouteRequest) -> Dict[str, Any]:
    """Fetch up to 3 alternative routes inside India and score them deterministically."""
    profile = get_profile(req.vehicle)
    start_coords = (
        (req.start_lat, req.start_lng)
        if req.start_lat is not None and req.start_lng is not None
        else None
    )
    dest_coords = (
        (req.dest_lat, req.dest_lng)
        if req.dest_lat is not None and req.dest_lng is not None
        else None
    )

    try:
        fetched = await fetch_alternative_routes(
            start_query=req.start,
            dest_query=req.destination,
            vehicle=req.vehicle,
            use_demo_trip=req.use_demo_trip,
            start_coords=start_coords,
            dest_coords=dest_coords,
            bias_lat=req.bias_lat,
            bias_lng=req.bias_lng,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    raw_routes = fetched["routes"]
    # Enrich non-pilot routes with real-world Valhalla /trace_attributes + Overpass OSM edge evidence
    if fetched.get("data_source") != "pilot_bundle":
        osm_results = await enrich_routes_parallel(raw_routes)
    else:
        osm_results = [None for _ in raw_routes]

    scored: List[Dict[str, Any]] = [
        score_route(r, req.vehicle, osm_evidence=osm_ev)
        for r, osm_ev in zip(raw_routes, osm_results)
    ]
    ranked = rank_routes(scored, req.vehicle)

    has_unsuitable = any(r["rating"] == "Unsuitable" for r in ranked)
    warning_message = ""
    if has_unsuitable:
        article = "an" if profile.label[0].lower() in "aeiou" else "a"
        warning_message = (
            f"Warning: One or more routes contain an Unsuitable stretch for {article} {profile.label}. "
            "Check the ratings below before starting your trip."
        )

    has_uncovered_routes = any(r["coverage_pct"] == 0 for r in ranked)
    coverage_notice = NO_COVERAGE_BANNER_TEXT if has_uncovered_routes else ""

    max_distance_km = max((r["distance_km"] for r in ranked), default=0.0)
    plausibility_warning = ""
    if req.vehicle in LONG_TRIP_WARNING_VEHICLES and max_distance_km > LONG_TRIP_THRESHOLD_KM:
        plausibility_warning = (
            "This looks like a long trip. Check your start and destination."
        )

    return {
        "vehicle": req.vehicle,
        "vehicle_label": profile.label,
        "vehicle_profile_note": profile.notes,
        "start_label": fetched["start_label"],
        "destination_label": fetched["destination_label"],
        "origin_coords": fetched.get("origin_coords"),
        "destination_coords": fetched.get("destination_coords"),
        "demo_mode": fetched["demo_mode"],
        "data_source": fetched["data_source"],
        "costing_profile": fetched.get("costing_profile", ""),
        "routing_disclosure": fetched.get("routing_disclosure", ""),
        "has_unsuitable": has_unsuitable,
        "warning_message": warning_message,
        "coverage_notice": coverage_notice,
        "plausibility_warning": plausibility_warning,
        "routes": ranked,
        "disclaimer": "Ratings are AI estimates, not guarantees. Always use your judgement.",
    }


# Serve built React frontend & bundled multilingual audio from /dist (and /public fallback)
DIST_DIR = Path(__file__).resolve().parent.parent / "dist"
DIST_ASSETS_DIR = DIST_DIR / "assets"
DIST_AUDIO_DIR = DIST_DIR / "audio"
PUBLIC_AUDIO_DIR = Path(__file__).resolve().parent.parent / "public" / "audio"
if DIST_ASSETS_DIR.exists():
    app.mount("/assets", StaticFiles(directory=str(DIST_ASSETS_DIR)), name="frontend-assets")
if DIST_AUDIO_DIR.exists():
    app.mount("/audio", StaticFiles(directory=str(DIST_AUDIO_DIR)), name="bundled-audio")
elif PUBLIC_AUDIO_DIR.exists():
    app.mount("/audio", StaticFiles(directory=str(PUBLIC_AUDIO_DIR)), name="bundled-audio")


@app.get("/{full_path:path}")
async def serve_spa(full_path: str) -> Any:
    if full_path.startswith("api/") or full_path.startswith("data/"):
        raise HTTPException(status_code=404, detail="Not found")
    index_file = DIST_DIR / "index.html"
    if not index_file.exists():
        raise HTTPException(status_code=404, detail="Frontend build not found. Run npm run build.")
    candidate = (DIST_DIR / full_path).resolve()
    if full_path and candidate.is_file() and str(candidate).startswith(str(DIST_DIR.resolve())):
        return FileResponse(str(candidate))
    return FileResponse(str(index_file))
