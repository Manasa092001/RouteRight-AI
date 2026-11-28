"""Vehicle-specific multi-route routing provider for RouteRight AI.

Primary provider:
- Valhalla (`https://valhalla1.openstreetmap.de/route`) with genuine vehicle-specific
  costing profiles (`motorcycle`, `auto`, `bus`, `truck`) and `alternates: 2` (up to 3
  genuine routes).
Fallback / complementary provider:
- Public OSRM (`alternatives=3`) when Valhalla is unavailable or returns fewer routes.
- Offline geometry estimate ONLY when all live providers fail.

Design rules:
- Vehicle profile + dimensions are ALWAYS included in the route cache key.
- Deduplicate substantially overlapping routes; NEVER fabricate fake routes.
- If only 1 genuine route is returned, disclose that transparently.
- NEVER re-geocode explicit GPS coordinates supplied by the browser.
"""

from __future__ import annotations

import asyncio
import math
import time
from typing import Any, Dict, List, Optional, Tuple

import httpx

from backend.mock_routes import (
    DEMO_DEST_COORDS,
    DEMO_DEST_LABEL,
    DEMO_START_COORDS,
    DEMO_START_LABEL,
    get_demo_routes,
)
from backend.places import INDIA_ONLY_ERROR, is_within_india, suggest_places
from backend.profiles import VehicleId

VALHALLA_ROUTE_URL = "https://valhalla1.openstreetmap.de/route"
OSRM_BASE_URL = "https://router.project-osrm.org/route/v1/driving"

ROUTE_CACHE_TTL_SEC = 300.0
_ROUTE_CACHE: Dict[str, Tuple[float, Dict[str, Any]]] = {}
_POOL_CACHE: Dict[str, Tuple[float, List[Dict[str, Any]]]] = {}

# Verified Valhalla costing configurations per motorized vehicle category
VALHALLA_VEHICLE_PROFILES: Dict[VehicleId, Dict[str, Any]] = {
    "bike": {
        "costing": "motorcycle",
        "costing_options": {
            "motorcycle": {
                "use_highways": 0.4,
                "use_trails": 0.0,
            }
        },
        "profile_label": "valhalla:motorcycle",
        "disclosure": "Valhalla motorcycle costing profile.",
    },
    "auto": {
        "costing": "auto",
        "costing_options": {
            "auto": {
                "use_highways": 0.25,
                "use_tolls": 0.2,
                "shortest": True,
            }
        },
        "profile_label": "valhalla:auto (auto-rickshaw urban approximation)",
        "disclosure": (
            "Auto-rickshaw uses Valhalla auto costing biased away from expressways/tolls "
            "(disclosed approximation — Valhalla has no native three-wheeler profile)."
        ),
    },
    "car": {
        "costing": "auto",
        "costing_options": {
            "auto": {
                "use_highways": 0.85,
            }
        },
        "profile_label": "valhalla:auto",
        "disclosure": "Valhalla standard car/SUV (auto) costing profile.",
    },
    "bus": {
        "costing": "bus",
        "costing_options": {
            "bus": {
                "height": 3.5,
                "width": 2.55,
                "length": 12.0,
                "weight": 12.0,
                "use_highways": 0.9,
            }
        },
        "profile_label": "valhalla:bus (3.5m H, 2.55m W, 12t)",
        "disclosure": "Valhalla bus costing with standard city-bus dimensions (3.5 m height, 2.55 m width, 12 t).",
    },
    "truck": {
        "costing": "truck",
        "costing_options": {
            "truck": {
                "height": 4.0,
                "width": 2.6,
                "length": 10.5,
                "weight": 16.0,
                "axle_load": 8.0,
                "use_highways": 0.95,
            }
        },
        "profile_label": "valhalla:truck (4.0m H, 2.6m W, 16t)",
        "disclosure": "Valhalla truck costing with heavy commercial dimensions (4.0 m height, 2.6 m width, 16 t).",
    },
    "ambulance": {
        "costing": "auto",
        "costing_options": {
            "auto": {
                "use_highways": 0.95,
                "alley_penalty": 200.0,
            }
        },
        "profile_label": "valhalla:auto (ambulance arterial preference + strict accessibility scoring)",
        "disclosure": (
            "Ambulance uses Valhalla road-vehicle costing with high alley penalty plus "
            "stricter deterministic corridor accessibility evaluation."
        ),
    },
}


def _haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def _decode_valhalla_polyline(encoded: str, precision: int = 6) -> List[List[float]]:
    """Decode a Valhalla precision-6 encoded polyline into [[lat, lng], ...]."""
    inv = 1.0 / (10 ** precision)
    points: List[List[float]] = []
    index = 0
    lat = 0
    lng = 0
    length = len(encoded)

    while index < length:
        for coord_idx in range(2):
            shift = 0
            result = 0
            while True:
                b = ord(encoded[index]) - 63
                index += 1
                result |= (b & 0x1F) << shift
                shift += 5
                if b < 0x20:
                    break
            delta = ~(result >> 1) if (result & 1) else (result >> 1)
            if coord_idx == 0:
                lat += delta
            else:
                lng += delta
        points.append([round(lat * inv, 6), round(lng * inv, 6)])
    return points


def _is_pilot_demo_trip(
    start_coords: Optional[Tuple[float, float]],
    dest_coords: Optional[Tuple[float, float]],
    start_query: str,
    dest_query: str,
) -> bool:
    s_low = start_query.strip().lower()
    d_low = dest_query.strip().lower()
    if "indiranagar" in s_low and "ulsoor" in d_low:
        return True
    if start_coords and dest_coords:
        d_start = _haversine_km(start_coords[0], start_coords[1], DEMO_START_COORDS[0], DEMO_START_COORDS[1])
        d_dest = _haversine_km(dest_coords[0], dest_coords[1], DEMO_DEST_COORDS[0], DEMO_DEST_COORDS[1])
        if d_start <= 0.8 and d_dest <= 0.8:
            return True
    return False


def _extract_valhalla_maneuvers(trip: Dict[str, Any], coords: List[List[float]]) -> List[Dict[str, Any]]:
    """Extract real turn-by-turn maneuvers from Valhalla trip legs."""
    maneuvers: List[Dict[str, Any]] = []
    for leg in trip.get("legs") or []:
        for man in leg.get("maneuvers") or []:
            instruction = str(man.get("instruction") or "").strip()
            if not instruction:
                continue
            begin_idx = int(man.get("begin_shape_index") or 0)
            pt = coords[min(begin_idx, len(coords) - 1)] if coords else [0.0, 0.0]
            maneuvers.append(
                {
                    "instruction": instruction,
                    "distance_km": round(float(man.get("length") or 0.0), 2),
                    "duration_min": max(0.1, round(float(man.get("time") or 0.0) / 60.0, 1)),
                    "lat": pt[0],
                    "lng": pt[1],
                    "shape_index": min(begin_idx, max(0, len(coords) - 1)),
                }
            )
    return maneuvers


def _extract_osrm_maneuvers(route: Dict[str, Any]) -> List[Dict[str, Any]]:
    """Extract real turn-by-turn maneuvers from OSRM leg steps."""
    maneuvers: List[Dict[str, Any]] = []
    for leg in route.get("legs") or []:
        for step in leg.get("steps") or []:
            man = step.get("maneuver") or {}
            m_type = str(man.get("type") or "continue").replace("_", " ").capitalize()
            modifier = str(man.get("modifier") or "").replace("_", " ").strip()
            road_name = str(step.get("name") or "").strip()
            if modifier and road_name:
                text = f"{m_type} {modifier} onto {road_name}"
            elif road_name:
                text = f"{m_type} onto {road_name}"
            elif modifier:
                text = f"{m_type} {modifier}"
            else:
                text = m_type
            loc = man.get("location") or [0.0, 0.0]
            maneuvers.append(
                {
                    "instruction": text,
                    "distance_km": round(float(step.get("distance") or 0.0) / 1000.0, 2),
                    "duration_min": max(0.1, round(float(step.get("duration") or 0.0) / 60.0, 1)),
                    "lat": round(float(loc[1]), 6),
                    "lng": round(float(loc[0]), 6),
                    "shape_index": 0,
                }
            )
    return maneuvers


def _extract_valhalla_route_name(trip: Dict[str, Any], idx: int) -> str:
    """Derive a clean human-readable corridor name from Valhalla leg maneuvers."""
    road_lengths: Dict[str, float] = {}
    for leg in trip.get("legs", []):
        for man in leg.get("maneuvers", []):
            names = man.get("street_names") or []
            length = float(man.get("length") or 0.0)
            if names and length > 0:
                primary = str(names[0])
                road_lengths[primary] = road_lengths.get(primary, 0.0) + length
    if road_lengths:
        top = sorted(road_lengths.items(), key=lambda kv: kv[1], reverse=True)[:2]
        return "Via " + " & ".join(name for name, _ in top)
    return f"Route {idx + 1}"


def _routes_substantially_overlap(a: Dict[str, Any], b: Dict[str, Any]) -> bool:
    """Check whether two candidate routes are nearly identical in length and midpoint path."""
    dist_diff = abs(a["distance_km"] - b["distance_km"])
    if dist_diff > max(0.35, 0.05 * max(a["distance_km"], b["distance_km"], 1.0)):
        return False
    ca = a.get("coordinates") or []
    cb = b.get("coordinates") or []
    if len(ca) < 3 or len(cb) < 3:
        return False
    # Compare 3 interior sample points (25%, 50%, 75%)
    close_count = 0
    for frac in (0.25, 0.5, 0.75):
        pa = ca[int(len(ca) * frac)]
        pb = cb[int(len(cb) * frac)]
        if _haversine_km(pa[0], pa[1], pb[0], pb[1]) < 0.18:
            close_count += 1
    return close_count >= 3


def _deduplicate_routes(routes: List[Dict[str, Any]], max_routes: int = 3) -> List[Dict[str, Any]]:
    unique: List[Dict[str, Any]] = []
    for r in routes:
        if any(_routes_substantially_overlap(r, existing) for existing in unique):
            continue
        unique.append(r)
        if len(unique) >= max_routes:
            break
    return unique


async def _fetch_valhalla_routes(
    start: Tuple[float, float],
    dest: Tuple[float, float],
    vehicle: VehicleId,
) -> Optional[List[Dict[str, Any]]]:
    """Fetch up to 3 genuine vehicle-specific alternative routes from Valhalla."""
    vcfg = VALHALLA_VEHICLE_PROFILES[vehicle]
    payload: Dict[str, Any] = {
        "locations": [
            {"lat": start[0], "lon": start[1]},
            {"lat": dest[0], "lon": dest[1]},
        ],
        "costing": vcfg["costing"],
        "costing_options": vcfg["costing_options"],
        "alternates": 2,
        "units": "kilometers",
    }

    try:
        async with httpx.AsyncClient(timeout=8.5) as client:
            resp = await client.post(
                VALHALLA_ROUTE_URL,
                json=payload,
                headers={"User-Agent": "RouteRight-AI/2.5 (india-vehicle-awareness)"},
            )
            if resp.status_code != 200:
                return None
            body = resp.json()

            trips: List[Dict[str, Any]] = []
            if isinstance(body.get("trip"), dict):
                trips.append(body["trip"])
            for alt in body.get("alternates") or []:
                if isinstance(alt, dict) and isinstance(alt.get("trip"), dict):
                    trips.append(alt["trip"])

            if not trips:
                return None

            normalized: List[Dict[str, Any]] = []
            for idx, trip in enumerate(trips[:3]):
                summary = trip.get("summary") or {}
                dist_km = round(float(summary.get("length") or 0.0), 1)
                dur_min = max(1, round(float(summary.get("time") or 0.0) / 60.0))

                coords: List[List[float]] = []
                for leg in trip.get("legs") or []:
                    shape = leg.get("shape")
                    if shape:
                        decoded = _decode_valhalla_polyline(shape, precision=6)
                        if coords and decoded:
                            coords.extend(decoded[1:])
                        else:
                            coords.extend(decoded)

                if len(coords) < 2:
                    coords = [list(start), list(dest)]

                normalized.append(
                    {
                        "id": f"valhalla-{vehicle}-{idx + 1}",
                        "name": _extract_valhalla_route_name(trip, idx),
                        "distance_km": dist_km,
                        "duration_min": dur_min,
                        "coordinates": coords,
                        "maneuvers": _extract_valhalla_maneuvers(trip, coords),
                        "segment_ids": [],
                        "provider": "valhalla",
                        "costing_profile": vcfg["profile_label"],
                    }
                )
            return _deduplicate_routes(normalized, max_routes=3)
    except Exception:
        return None


async def _fetch_osrm_routes(
    start: Tuple[float, float],
    dest: Tuple[float, float],
    vehicle: VehicleId,
) -> Optional[List[Dict[str, Any]]]:
    """Fetch up to 3 alternative routes from public OSRM (fallback / complementary)."""
    coords_str = f"{start[1]},{start[0]};{dest[1]},{dest[0]}"
    url = f"{OSRM_BASE_URL}/{coords_str}"
    params = {
        "alternatives": "3",
        "overview": "full",
        "geometries": "geojson",
        "steps": "true",
    }
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.get(url, params=params)
            resp.raise_for_status()
            body = resp.json()
            raw_routes = body.get("routes", [])[:3]
            if not raw_routes:
                return None

            normalized: List[Dict[str, Any]] = []
            for idx, r in enumerate(raw_routes):
                geojson_coords = r.get("geometry", {}).get("coordinates", [])
                lat_lngs = [[pt[1], pt[0]] for pt in geojson_coords]
                summary = ""
                legs = r.get("legs", [])
                if legs and legs[0].get("summary"):
                    summary = legs[0]["summary"]
                name = f"Via {summary}" if summary else f"OSRM Route {idx + 1}"
                normalized.append(
                    {
                        "id": f"osrm-{vehicle}-{idx + 1}",
                        "name": name,
                        "distance_km": round(r.get("distance", 0) / 1000.0, 1),
                        "duration_min": max(1, round(r.get("duration", 0) / 60.0)),
                        "coordinates": lat_lngs,
                        "maneuvers": _extract_osrm_maneuvers(r),
                        "segment_ids": [],
                        "provider": "osrm",
                        "costing_profile": "osrm:driving (fallback — car profile)",
                    }
                )
            return _deduplicate_routes(normalized, max_routes=3)
    except Exception:
        return None


def _build_offline_routes_for_coords(
    start: Tuple[float, float],
    dest: Tuple[float, float],
    vehicle: VehicleId,
) -> List[Dict[str, Any]]:
    straight_km = max(0.8, _haversine_km(start[0], start[1], dest[0], dest[1]))
    road_km_1 = round(straight_km * 1.22, 1)
    avg_speed = 55.0 if straight_km > 40 else 26.0
    dur_1 = max(3, round((road_km_1 / avg_speed) * 60))
    return [
        {
            "id": f"offline-{vehicle}-1",
            "name": "Offline Straight-Line Estimate (Live routing unavailable)",
            "distance_km": road_km_1,
            "duration_min": dur_1,
            "coordinates": [list(start), list(dest)],
            "segment_ids": [],
            "provider": "offline_estimate",
            "costing_profile": "offline_estimate",
        }
    ]


async def _get_shared_candidate_pool(
    start: Tuple[float, float],
    dest: Tuple[float, float],
) -> List[Dict[str, Any]]:
    """Discover genuine candidate road routes across Motorcycle, Auto-rickshaw, and Car profiles.

    Cached by (origin, destination) so switching vehicles reuses the genuine route pool
    instantly while every candidate is still independently evaluated for the selected vehicle.
    """
    pool_key = f"{start[0]:.5f},{start[1]:.5f}->{dest[0]:.5f},{dest[1]:.5f}"
    cached = _POOL_CACHE.get(pool_key)
    if cached and (time.time() - cached[0]) < ROUTE_CACHE_TTL_SEC:
        return cached[1]

    moto_res, auto_res, car_res = await asyncio.gather(
        _fetch_valhalla_routes(start, dest, "bike"),
        _fetch_valhalla_routes(start, dest, "auto"),
        _fetch_valhalla_routes(start, dest, "car"),
    )
    raw_pool: List[Dict[str, Any]] = []
    for batch in (car_res, moto_res, auto_res):
        if batch:
            raw_pool.extend(batch)

    deduped = _deduplicate_routes(raw_pool, max_routes=4)
    _POOL_CACHE[pool_key] = (time.time(), deduped)
    return deduped


async def fetch_alternative_routes(
    start_query: str,
    dest_query: str,
    vehicle: VehicleId = "car",
    use_demo_trip: bool = False,
    start_coords: Optional[Tuple[float, float]] = None,
    dest_coords: Optional[Tuple[float, float]] = None,
    bias_lat: Optional[float] = None,
    bias_lng: Optional[float] = None,
) -> Dict[str, Any]:
    """Return up to 3 genuine vehicle-specific alternative routes inside India.

    - Never re-geocodes explicit browser GPS coordinates.
    - Includes vehicle & costing profile in cache key so vehicles never collide.
    - Never fabricates fake routes; discloses when only 1 genuine route exists.
    """
    vcfg = VALHALLA_VEHICLE_PROFILES[vehicle]

    if use_demo_trip:
        return {
            "routes": get_demo_routes(),
            "start_label": start_query.strip() or DEMO_START_LABEL,
            "destination_label": dest_query.strip() or DEMO_DEST_LABEL,
            "origin_coords": list(DEMO_START_COORDS),
            "destination_coords": list(DEMO_DEST_COORDS),
            "demo_mode": True,
            "data_source": "pilot_bundle",
            "costing_profile": f"controlled_demo:{vehicle}",
            "routing_disclosure": "Controlled 3-route Bengaluru simulation (not mixed with live routes).",
        }

    if start_coords and dest_coords:
        if not is_within_india(start_coords[0], start_coords[1]) or not is_within_india(
            dest_coords[0], dest_coords[1]
        ):
            raise ValueError(INDIA_ONLY_ERROR)
        if _is_pilot_demo_trip(start_coords, dest_coords, start_query, dest_query):
            return {
                "routes": get_demo_routes(),
                "start_label": start_query.strip() or DEMO_START_LABEL,
                "destination_label": dest_query.strip() or DEMO_DEST_LABEL,
                "origin_coords": [round(start_coords[0], 6), round(start_coords[1], 6)],
                "destination_coords": [round(dest_coords[0], 6), round(dest_coords[1], 6)],
                "demo_mode": True,
                "data_source": "pilot_bundle",
                "costing_profile": f"controlled_demo:{vehicle}",
                "routing_disclosure": "Controlled 3-route Bengaluru simulation.",
            }

    resolved_start_label = start_query.strip()
    resolved_dest_label = dest_query.strip()

    if start_coords is None and resolved_start_label:
        s_res = await suggest_places(resolved_start_label, bias_lat=bias_lat, bias_lng=bias_lng, limit=1)
        if s_res["suggestions"]:
            top = s_res["suggestions"][0]
            start_coords = (top["lat"], top["lng"])
            resolved_start_label = top["full_address"]
        else:
            raise ValueError(
                f"Could not resolve starting location '{resolved_start_label}' inside India. {INDIA_ONLY_ERROR}"
            )

    if dest_coords is None and resolved_dest_label:
        d_res = await suggest_places(resolved_dest_label, bias_lat=bias_lat, bias_lng=bias_lng, limit=1)
        if d_res["suggestions"]:
            top = d_res["suggestions"][0]
            dest_coords = (top["lat"], top["lng"])
            resolved_dest_label = top["full_address"]
        else:
            raise ValueError(
                f"Could not resolve destination '{resolved_dest_label}' inside India. {INDIA_ONLY_ERROR}"
            )

    if not start_coords or not dest_coords:
        raise ValueError("Please provide both a valid starting location and destination inside India.")

    if not is_within_india(start_coords[0], start_coords[1]) or not is_within_india(
        dest_coords[0], dest_coords[1]
    ):
        raise ValueError(INDIA_ONLY_ERROR)

    exact_origin = [round(start_coords[0], 6), round(start_coords[1], 6)]
    exact_dest = [round(dest_coords[0], 6), round(dest_coords[1], 6)]

    # Vehicle-specific cache key (includes vehicle ID & profile label!)
    cache_key = (
        f"{vehicle}|{vcfg['profile_label']}|"
        f"{exact_origin[0]:.5f},{exact_origin[1]:.5f}->{exact_dest[0]:.5f},{exact_dest[1]:.5f}"
    )
    cached = _ROUTE_CACHE.get(cache_key)
    if cached and (time.time() - cached[0]) < ROUTE_CACHE_TTL_SEC:
        return cached[1]

    # 1. Primary: selected vehicle's own Valhalla routes + shared genuine candidate pool
    primary_routes, shared_pool = await asyncio.gather(
        _fetch_valhalla_routes(start_coords, dest_coords, vehicle),
        _get_shared_candidate_pool(start_coords, dest_coords),
    )

    routes: List[Dict[str, Any]] = []
    data_source = "valhalla"
    costing_profile = vcfg["profile_label"]
    disclosure = vcfg["disclosure"]
    candidates_discovered = 0

    merged_candidates: List[Dict[str, Any]] = []
    if primary_routes:
        merged_candidates.extend(primary_routes)
    if shared_pool:
        for cand in shared_pool:
            # Tag supplemental candidates cleanly with unique ID for this vehicle
            merged_candidates.append(
                {
                    **cand,
                    "id": f"{cand['id']}-eval-{vehicle}",
                }
            )

    if merged_candidates:
        routes = _deduplicate_routes(merged_candidates, max_routes=3)
        candidates_discovered = len(routes)
        # If Valhalla pool still yielded only 1 route, check OSRM for genuine non-overlapping alternatives
        if len(routes) < 2:
            osrm_extra = await _fetch_osrm_routes(start_coords, dest_coords, vehicle)
            if osrm_extra:
                merged = _deduplicate_routes(routes + osrm_extra, max_routes=3)
                if len(merged) > len(routes):
                    routes = merged
                    candidates_discovered = len(routes)
                    data_source = "valhalla+osrm"
                    disclosure += " Additional non-overlapping alternative(s) supplemented via OSRM."
    else:
        # Fallback: OSRM alternatives=3
        osrm_routes = await _fetch_osrm_routes(start_coords, dest_coords, vehicle)
        if osrm_routes:
            routes = osrm_routes
            candidates_discovered = len(routes)
            data_source = "osrm"
            costing_profile = "osrm:driving (Valhalla unavailable — fallback car profile)"
            disclosure = (
                "Valhalla vehicle-specific routing was temporarily unavailable; "
                "routes were fetched from OSRM driving profile and evaluated with vehicle-specific OSM evidence."
            )
        else:
            routes = _build_offline_routes_for_coords(start_coords, dest_coords, vehicle)
            candidates_discovered = len(routes)
            data_source = "offline_estimate"
            costing_profile = "offline_estimate"
            disclosure = "Live routing servers were unreachable; showing offline straight-line estimate."

    if len(routes) == 1:
        disclosure += " Only 1 genuine route alternative was returned by the routing provider for this trip."

    result = {
        "routes": routes,
        "candidates_discovered": candidates_discovered,
        "start_label": resolved_start_label,
        "destination_label": resolved_dest_label,
        "origin_coords": exact_origin,
        "destination_coords": exact_dest,
        "demo_mode": data_source == "offline_estimate",
        "data_source": data_source,
        "costing_profile": costing_profile,
        "routing_disclosure": disclosure,
    }
    _ROUTE_CACHE[cache_key] = (time.time(), result)
    return result
