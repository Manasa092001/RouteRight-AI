"""Vehicle-aware segment & route scoring engine for RouteRight AI (Priority 2).

Rules:
1. Segment rating is derived from the vehicle profile (profiles.py) and road width.
2. A measured width (measured_width_m) ALWAYS overrides the AI image estimate
   and sets confidence to "Verified".
3. Without a measurement, cached/live Gemini image analysis (analyzer.py) is used
   with confidence "Likely" or "Uncertain".
4. No measurement AND no image = "Uncertain" (NEVER "Suitable").
5. Route rating = worst segment rating along the route.
6. Routes are ranked by suitability first, then travel time.
7. Ambulance uses the strictest rules: avoids Risky segments whenever a Suitable
   alternative exists, and never gets a "safe" claim — only cautious wording.
"""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from backend.analyzer import RoadImageAnalysis, analyze_road_image
from backend.profiles import PROFILES_DISCLAIMER, VehicleId, get_profile

SEGMENTS_FILE = Path(__file__).resolve().parent.parent / "data" / "segments.json"

# Severity order: higher = worse
SEVERITY: Dict[str, int] = {
    "Suitable": 0,
    "Risky": 1,
    "Uncertain": 2,
    "Unsuitable": 3,
}

CONFIDENCE_SEVERITY: Dict[str, int] = {
    "Verified": 0,
    "Likely": 1,
    "Uncertain": 2,
}

# Effective width deduction (meters) when roadside parking is present
PARKING_PENALTY_M: Dict[str, float] = {
    "low": 0.0,
    "medium": 0.15,
    "high": 0.8,
    "strict": 1.0,
}


def load_segments() -> List[Dict[str, Any]]:
    """Load road segments from /data/segments.json."""
    if not SEGMENTS_FILE.exists():
        return []
    raw = json.loads(SEGMENTS_FILE.read_text(encoding="utf-8"))
    return list(raw.get("segments", []))


def _segments_by_id() -> Dict[str, Dict[str, Any]]:
    return {seg["id"]: seg for seg in load_segments()}


def _haversine_m(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def match_segments_for_route(route: Dict[str, Any]) -> Tuple[List[Dict[str, Any]], int]:
    """Match pilot road segments to a route by explicit IDs or spatial proximity.

    Returns (matched_segments, coverage_pct).
    """
    by_id = _segments_by_id()
    explicit_ids: List[str] = route.get("segment_ids") or []

    if explicit_ids:
        matched = [by_id[sid] for sid in explicit_ids if sid in by_id]
        covered = sum(
            1
            for s in matched
            if s.get("measured_width_m") is not None or bool(s.get("image"))
        )
        pct = round((covered / len(matched)) * 100) if matched else 0
        return matched, pct

    # Spatial proximity match for live OSRM / Google routes passing near pilot segments
    coords: List[List[float]] = route.get("coordinates") or []
    if not coords:
        return [], 0

    all_segments = list(by_id.values())
    # Sample up to 80 points along the polyline for fast matching
    step = max(1, len(coords) // 80)
    sampled = coords[::step]

    matched_ids: set[str] = set()
    matched: List[Dict[str, Any]] = []
    for seg in all_segments:
        slat, slng = seg["lat"], seg["lng"]
        for pt in sampled:
            if _haversine_m(slat, slng, pt[0], pt[1]) <= 150.0:
                if seg["id"] not in matched_ids:
                    matched_ids.add(seg["id"])
                    matched.append(seg)
                break

    if not matched:
        return [], 0

    covered = sum(
        1
        for s in matched
        if s.get("measured_width_m") is not None or bool(s.get("image"))
    )
    # Estimate coverage relative to route length (~1 segment per 0.8 km)
    expected_segs = max(len(matched), round(max(1.0, route.get("distance_km", 1.0)) / 0.8))
    pct = min(100, round((covered / expected_segs) * 100))
    return matched, pct


def score_segment(
    segment: Dict[str, Any],
    vehicle: VehicleId,
    analysis: Optional[RoadImageAnalysis] = None,
) -> Dict[str, Any]:
    """Score a single road segment for a vehicle using profiles.py + width/AI rules."""
    profile = get_profile(vehicle)
    measured_width = segment.get("measured_width_m")
    image_file = segment.get("image")
    parking = bool(segment.get("parking_on_road", False))

    if analysis is None and image_file:
        analysis = analyze_road_image(image_file)

    if analysis and analysis.parking_on_road:
        parking = True

    # Rule 1: Measured width overrides AI estimate and sets confidence to Verified
    if measured_width is not None:
        penalty = PARKING_PENALTY_M[profile.parking_sensitivity] if parking else 0.0
        effective_width = round(float(measured_width) - penalty, 2)

        if effective_width >= profile.suitable_width_m:
            rating = "Suitable"
        elif effective_width >= profile.risky_width_m:
            rating = "Risky"
        else:
            rating = "Unsuitable"

        confidence = "Verified"
        source = "measured_width"
        if rating == "Unsuitable":
            if vehicle == "ambulance":
                reason = (
                    f"Narrow stretch on {segment['name']} (~{measured_width} m); "
                    "an ambulance may get blocked by oncoming traffic."
                )
            else:
                reason = (
                    f"Narrow stretch on {segment['name']} (~{measured_width} m), "
                    f"a {profile.label.lower()} may not pass."
                )
        elif rating == "Risky":
            if parking:
                reason = (
                    f"Roadside parking on {segment['name']} (~{measured_width} m) "
                    f"leaves tight clearance for a {profile.label.lower()}."
                )
            else:
                reason = (
                    f"Tight stretch on {segment['name']} (~{measured_width} m); "
                    f"proceed with caution in a {profile.label.lower()}."
                )
        else:
            if vehicle == "ambulance":
                reason = (
                    f"Wide verified stretch on {segment['name']} (~{measured_width} m); "
                    "clearer corridor — verify before use."
                )
            else:
                reason = (
                    f"Measured stretch on {segment['name']} (~{measured_width} m) "
                    f"appears passable for a {profile.label.lower()}."
                )

    # Rule 2: Unmeasured segment with Gemini image analysis -> Likely or Uncertain
    elif analysis is not None:
        suit_map = analysis.suitability_by_vehicle.model_dump()
        rating = suit_map.get(vehicle, "Uncertain")
        # Ambulance strictness: downgrade Suitable to Risky if parking is visible on non-wide road
        if vehicle == "ambulance" and rating == "Suitable" and (
            analysis.parking_on_road or analysis.road_width_estimate != "wide"
        ):
            rating = "Risky"
        confidence = analysis.confidence
        source = "gemini_image_analysis"
        reason = analysis.reasoning

    # Rule 3: No measurement and no image -> Uncertain, NEVER Suitable
    else:
        rating = "Uncertain"
        confidence = "Uncertain"
        source = "no_data"
        reason = (
            f"No measurements or road imagery for {segment['name']}; "
            "verify road clearance before travelling."
        )

    return {
        "id": segment["id"],
        "name": segment["name"],
        "rating": rating,
        "confidence": confidence,
        "measured_width_m": measured_width,
        "measurement_status": segment.get("measurement_status", ""),
        "parking_on_road": parking,
        "image_url": f"/data/images/{image_file}" if image_file else None,
        "road_width_estimate": analysis.road_width_estimate if analysis else None,
        "obstacles": analysis.obstacles if analysis else [],
        "ai_reasoning": analysis.reasoning if analysis else None,
        "suitability_by_vehicle": analysis.suitability_by_vehicle.model_dump() if analysis else None,
        "analysis_source": source,
        "reason": reason,
    }


def _score_route_from_osm_evidence(
    route: Dict[str, Any],
    vehicle: VehicleId,
    osm: Dict[str, Any],
) -> Dict[str, Any]:
    """Deterministically classify a real-world route from Valhalla + Overpass OSM edge evidence.

    Priority 4 Rules:
    - Hard restrictions override average route scores: a single established incompatible
      segment makes the route RED (Unsuitable, Verified).
    - A Truck/Bus/Ambulance route MUST NOT turn GREEN merely because 75% is arterial;
      any residential/service/single-lane/unpaved bottleneck or unverified bridge/tunnel
      clearance triggers ORANGE (Caution / Uncertain) or RED if restricted.
    - Missing truck-specific attributes (maxheight/maxweight/hgv) NEVER penalize
      Motorcycles, Auto-rickshaws, or Cars.
    """
    profile = get_profile(vehicle)
    dominant = str(osm.get("dominant_road_class") or "unclassified")
    major_pct = int(osm.get("major_share_pct") or 0)
    minor_pct = int(osm.get("minor_share_pct") or 0)
    minor_edges = int(osm.get("minor_edges") or 0)
    service_edges = int(osm.get("service_edges") or 0)
    restricted_edges = int(osm.get("restricted_use_edges") or 0)
    unpaved_edges = int(osm.get("unpaved_edges") or 0)
    bridge_edges = int(osm.get("bridge_edges") or 0)
    tunnel_edges = int(osm.get("tunnel_edges") or 0)
    single_lane_edges = int(osm.get("single_lane_edges") or 0)
    edge_count = int(osm.get("edge_count") or 0)

    min_width = osm.get("min_explicit_width_m")
    min_maxwidth = osm.get("min_maxwidth_m")
    min_maxheight = osm.get("min_maxheight_m")
    min_maxweight = osm.get("min_maxweight_t")
    explicit_width = min(
        [v for v in (min_width, min_maxwidth) if v is not None],
        default=None,
    )

    is_heavy = vehicle in ("bus", "truck")
    is_ambulance = vehicle == "ambulance"
    is_compact = vehicle in ("bike", "auto")

    # Vehicle height/weight thresholds (only applied to vehicles where relevant!)
    # Ambulance is van-sized (~2.1m wide, ~2.6m tall), NOT a 16-ton truck.
    req_height_m = 4.0 if vehicle == "truck" else 3.5 if vehicle == "bus" else 2.8 if is_ambulance else None
    req_weight_t = 16.0 if vehicle == "truck" else 12.0 if vehicle == "bus" else None
    min_passable_width_m = 2.6 if is_ambulance else profile.risky_width_m

    rating = "Suitable"
    confidence = "Likely"
    reasons: List[str] = []

    # 1. Hard verified OSM legal/physical restrictions -> RED (Unsuitable), Verified
    if osm.get("motor_vehicle_banned"):
        rating = "Unsuitable"
        confidence = "Verified"
        reasons.append("Matched OSM way indicates a motor-vehicle restriction along this route.")
    elif vehicle == "truck" and osm.get("hgv_banned"):
        rating = "Unsuitable"
        confidence = "Verified"
        reasons.append("Matched OSM way restricts heavy goods vehicles (hgv=no).")
    elif vehicle == "bus" and osm.get("bus_banned"):
        rating = "Unsuitable"
        confidence = "Verified"
        reasons.append("Matched OSM way restricts bus access (bus=no).")
    elif explicit_width is not None and explicit_width < min_passable_width_m:
        rating = "Unsuitable"
        confidence = "Verified"
        reasons.append(
            f"Matched OSM width ({explicit_width} m) is narrower than {profile.label.lower()} minimum clearance."
        )
    elif req_height_m is not None and min_maxheight is not None and min_maxheight < req_height_m:
        rating = "Unsuitable"
        confidence = "Verified"
        reasons.append(
            f"Matched OSM height limit ({min_maxheight} m) is below {profile.label.lower()} height ({req_height_m} m)."
        )
    elif req_weight_t is not None and min_maxweight is not None and min_maxweight < req_weight_t:
        rating = "Unsuitable"
        confidence = "Verified"
        reasons.append(
            f"Matched OSM weight limit ({min_maxweight} t) is below {profile.label.lower()} weight ({req_weight_t} t)."
        )
    elif (is_heavy or is_ambulance) and restricted_edges >= 1:
        rating = "Unsuitable"
        confidence = "Likely"
        reasons.append(
            f"Route enters {restricted_edges} alley/track/pedestrian OSM segment(s) unsuitable for a {profile.label.lower()}."
        )
    # 2. Caution / Uncertain clearance -> ORANGE
    elif explicit_width is not None and explicit_width < (3.5 if is_ambulance else profile.suitable_width_m):
        rating = "Risky"
        confidence = "Verified"
        reasons.append(
            f"Matched OSM width ({explicit_width} m) leaves tight clearance for a {profile.label.lower()}."
        )
    elif is_heavy and (minor_edges >= 1 or service_edges >= 3 or single_lane_edges >= 1 or unpaved_edges >= 1):
        bottlenecks: List[str] = []
        if minor_edges:
            bottlenecks.append(f"{minor_edges} residential")
        if service_edges >= 3:
            bottlenecks.append(f"{service_edges} service")
        if single_lane_edges:
            bottlenecks.append(f"{single_lane_edges} single-lane")
        if unpaved_edges:
            bottlenecks.append(f"{unpaved_edges} unpaved")
        rating = "Risky"
        confidence = "Likely" if explicit_width is not None else "Uncertain"
        reasons.append(
            f"Caution for {profile.label.lower()}: includes {', '.join(bottlenecks)} OSM segment(s) "
            f"({minor_pct}% minor roads) with unverified turning/width clearance."
        )
    elif is_ambulance and (minor_pct >= 40 or unpaved_edges >= 2):
        rating = "Risky"
        confidence = "Likely"
        reasons.append(
            f"Caution for ambulance (van-sized): {minor_pct}% minor/residential roads or {unpaved_edges} unpaved segment(s) may slow emergency passage."
        )
    elif is_heavy and (bridge_edges >= 1 or tunnel_edges >= 1) and min_maxheight is None:
        rating = "Risky"
        confidence = "Uncertain"
        reasons.append(
            f"Caution for {profile.label.lower()}: passes {bridge_edges} bridge(s) / {tunnel_edges} tunnel(s) "
            "without recorded OSM height/weight clearance tags."
        )
    elif vehicle == "car" and (restricted_edges >= 1 or unpaved_edges >= 3):
        rating = "Risky"
        confidence = "Likely"
        reasons.append(
            f"Caution for car/SUV: includes {restricted_edges} alley/track and {unpaved_edges} unpaved OSM segment(s)."
        )
    elif is_compact and unpaved_edges >= 5:
        rating = "Risky"
        confidence = "Likely"
        reasons.append(f"Caution: {unpaved_edges} unpaved OSM segments along this route.")
    # 3. Suitable based on genuine OSM evidence -> GREEN (Suitable)
    else:
        rating = "Suitable"
        confidence = "Verified" if explicit_width is not None else "Likely"
        if is_ambulance:
            reasons.append(
                f"Suitable for van-sized ambulance across {edge_count} matched OSM edges ({major_pct}% arterial/major roads, no impassable restrictions) — verify live traffic before use."
            )
        else:
            reasons.append(
                f"Suitable for {profile.label.lower()} across {edge_count} matched OSM edges "
                f"({major_pct}% arterial/major, dominant: {dominant}, no applicable restrictions)."
            )

    traffic_light = (
        "green" if rating == "Suitable" else "red" if rating == "Unsuitable" else "orange"
    )

    synthetic_seg = {
        "id": f"osm-summary-{route.get('id', 'route')}",
        "name": route.get("name", "OSM Matched Corridor"),
        "rating": rating,
        "confidence": confidence,
        "measured_width_m": explicit_width,
        "measurement_status": (
            f"Valhalla trace_attributes ({edge_count} OSM edges; {osm.get('matched_way_count', 0)} ways)"
        ),
        "parking_on_road": False,
        "image_url": None,
        "road_width_estimate": "wide" if major_pct >= 60 else "medium" if minor_pct < 40 else "narrow",
        "obstacles": osm.get("explicit_restrictions") or [],
        "ai_reasoning": reasons[0],
        "suitability_by_vehicle": None,
        "analysis_source": osm.get("source", "valhalla_trace_attributes"),
        "reason": reasons[0],
    }

    return {
        **route,
        "rating": rating,
        "traffic_light": traffic_light,
        "confidence": confidence,
        "reason": reasons[0],
        "coverage_pct": 100 if edge_count > 0 else 0,
        "coverage_label": f"OSM edges: {edge_count}",
        "osm_evidence": osm,
        "worst_segment": synthetic_seg,
        "segments": [synthetic_seg],
        "recommended": False,
    }


def score_route(
    route: Dict[str, Any],
    vehicle: VehicleId,
    osm_evidence: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Score a full route using pilot measured segments first, then live Valhalla+Overpass OSM evidence."""
    profile = get_profile(vehicle)
    matched_segments, coverage_pct = match_segments_for_route(route)

    if not matched_segments or coverage_pct == 0:
        if osm_evidence and osm_evidence.get("edge_count", 0) > 0:
            return _score_route_from_osm_evidence(route, vehicle, osm_evidence)

        return {
            **route,
            "rating": "Uncertain",
            "traffic_light": "orange",
            "confidence": "Uncertain",
            "reason": (
                "Live OSM road-attribute enrichment was unavailable for this route. "
                "Distance and duration are live; verify clearances before travelling."
            ),
            "coverage_pct": 0,
            "coverage_label": "No road-attribute data",
            "osm_evidence": None,
            "worst_segment": None,
            "segments": [],
            "recommended": False,
        }

    scored_segments = [score_segment(seg, vehicle) for seg in matched_segments]

    # Worst segment determines the route rating (tie-break by narrowest measured width)
    worst_segment = max(
        scored_segments,
        key=lambda s: (
            SEVERITY.get(s["rating"], 2),
            CONFIDENCE_SEVERITY.get(s["confidence"], 2),
            -(float(s["measured_width_m"]) if s.get("measured_width_m") is not None else 999.0),
            1 if s.get("image_url") else 0,
        ),
    )

    route_rating = worst_segment["rating"]
    route_confidence = worst_segment["confidence"]

    # Build a crisp one-line plain-language reason for the route card
    if route_rating == "Suitable":
        if vehicle == "ambulance":
            reason = (
                f"Clearer verified corridor via {route['name'].replace('Via ', '')} "
                f"(~{worst_segment['measured_width_m']} m min) — verify before use."
                if worst_segment.get("measured_width_m") is not None
                else f"Clearer corridor via {route['name'].replace('Via ', '')} — verify before use."
            )
        else:
            width_note = (
                f" (~{worst_segment['measured_width_m']} m min)"
                if worst_segment.get("measured_width_m") is not None
                else ""
            )
            reason = (
                f"Appears passable for a {profile.label.lower()} along {route['name'].replace('Via ', '')}{width_note}."
            )
    else:
        reason = worst_segment["reason"]

    coverage_label = f"Data coverage: {coverage_pct}%"

    traffic_light = (
        "green"
        if route_rating == "Suitable"
        else "red"
        if route_rating == "Unsuitable"
        else "orange"
    )

    return {
        **route,
        "rating": route_rating,
        "traffic_light": traffic_light,
        "confidence": route_confidence,
        "reason": reason,
        "coverage_pct": coverage_pct,
        "coverage_label": coverage_label,
        "worst_segment": worst_segment,
        "segments": scored_segments,
        "recommended": False,
    }


def rank_routes(scored_routes: List[Dict[str, Any]], vehicle: VehicleId) -> List[Dict[str, Any]]:
    """Rank routes by suitability first, then shortest distance among similarly supported routes.

    Ambulance strictly avoids Risky segments when any Suitable alternative exists.
    """
    ordered = sorted(
        scored_routes,
        key=lambda r: (SEVERITY.get(r["rating"], 2), r["distance_km"], r["duration_min"]),
    )

    for idx, r in enumerate(ordered):
        # Never badge an Uncertain or Unsuitable route as Recommended
        r["recommended"] = idx == 0 and r["rating"] in ("Suitable", "Risky")
        if vehicle == "ambulance" and idx == 0 and r["rating"] == "Risky":
            # Only recommend a Risky route for Ambulance if NO Suitable alternative exists
            has_suitable = any(other["rating"] == "Suitable" for other in ordered)
            if has_suitable:
                r["recommended"] = False

    return ordered


def get_profiles_metadata() -> Dict[str, Any]:
    """Return all vehicle profiles with their mandatory starting-profile disclaimer."""
    from backend.profiles import VEHICLE_PROFILES

    return {
        "disclaimer": PROFILES_DISCLAIMER,
        "profiles": {
            vid: {
                "id": p.id,
                "label": p.label,
                "width_class": p.width_class,
                "min_road_class": p.min_road_class,
                "parking_sensitivity": p.parking_sensitivity,
                "notes": p.notes,
            }
            for vid, p in VEHICLE_PROFILES.items()
        },
    }
