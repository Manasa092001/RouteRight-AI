"""Automatic real-world OSM road evidence enrichment via Valhalla /trace_attributes + Overpass.

Design rules:
- Genuine OSM edge attributes only (never fabricate road widths or restrictions).
- Fast timeouts (5s Valhalla, 3.5s Overpass) + in-memory cache so vehicle switching is instant
  and routing NEVER fails if an upstream OSM server is slow or rate-limited.
- Works anywhere in India (Bengaluru, Delhi, Mumbai, Mysuru, highways, towns).
"""

from __future__ import annotations

import asyncio
import time
from typing import Any, Dict, List, Optional, Tuple

import httpx

VALHALLA_TRACE_URL = "https://valhalla1.openstreetmap.de/trace_attributes"
OVERPASS_URL = "https://overpass-api.de/api/interpreter"

CACHE_TTL_SEC = 600.0
_ENRICH_CACHE: Dict[str, Tuple[float, Dict[str, Any]]] = {}
_OVERPASS_COOLDOWN_UNTIL: float = 0.0

# Road classes ordered from widest arterial to narrowest minor road
MAJOR_ROAD_CLASSES = {"motorway", "trunk", "primary", "secondary"}
MEDIUM_ROAD_CLASSES = {"tertiary", "unclassified"}
MINOR_ROAD_CLASSES = {"residential", "living_street"}
# Truly narrow/non-standard uses (NOT normal campus/hospital driveways or parking aisles)
RESTRICTED_USES = {"alley", "track", "footway", "cycleway", "pedestrian"}
UNPAVED_SURFACES = {"dirt", "gravel", "compacted", "sand", "mud", "unpaved", "impassable"}


def _downsample_coords(coords: List[List[float]], max_points: int = 55) -> List[List[float]]:
    if len(coords) <= max_points:
        return coords
    step = (len(coords) - 1) / (max_points - 1)
    sampled = [coords[round(i * step)] for i in range(max_points - 1)]
    sampled.append(coords[-1])
    return sampled


def _cache_key(coords: List[List[float]]) -> str:
    if not coords:
        return "empty"
    mid = coords[len(coords) // 2]
    return (
        f"{coords[0][0]:.4f},{coords[0][1]:.4f}|"
        f"{mid[0]:.4f},{mid[1]:.4f}|"
        f"{coords[-1][0]:.4f},{coords[-1][1]:.4f}|{len(coords)}"
    )


def _parse_numeric_tag(val: Optional[str]) -> Optional[float]:
    if not val:
        return None
    cleaned = val.strip().lower().replace("m", "").replace("t", "").strip()
    try:
        num = float(cleaned)
        return num if num > 0 else None
    except ValueError:
        return None


async def _fetch_overpass_tags_for_ways(way_ids: List[int]) -> Dict[int, Dict[str, str]]:
    """Fetch explicit OSM restriction/width tags for matched way IDs (cached, cooldown on 429)."""
    global _OVERPASS_COOLDOWN_UNTIL
    if not way_ids or time.time() < _OVERPASS_COOLDOWN_UNTIL:
        return {}

    unique_ids = list(dict.fromkeys(way_ids))[:25]
    id_csv = ",".join(str(w) for w in unique_ids)
    query = f"[out:json][timeout:4];way(id:{id_csv});out tags;"

    try:
        async with httpx.AsyncClient(timeout=3.5) as client:
            resp = await client.post(
                OVERPASS_URL,
                data={"data": query},
                headers={"User-Agent": "RouteRight-AI/2.5 (india-vehicle-awareness)"},
            )
            if resp.status_code == 429:
                _OVERPASS_COOLDOWN_UNTIL = time.time() + 120.0
                return {}
            if resp.status_code != 200:
                return {}
            body = resp.json()
            tags_by_way: Dict[int, Dict[str, str]] = {}
            for el in body.get("elements", []):
                wid = el.get("id")
                tags = el.get("tags")
                if isinstance(wid, int) and isinstance(tags, dict):
                    tags_by_way[wid] = {str(k): str(v) for k, v in tags.items()}
            return tags_by_way
    except Exception:
        return {}


async def enrich_route_with_osm(route: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """Trace a route polyline through Valhalla /trace_attributes (+ optional Overpass tags).

    Returns a structured OSM evidence summary dict, or None if unavailable.
    """
    coords: List[List[float]] = route.get("coordinates") or []
    if len(coords) < 2:
        return None

    key = _cache_key(coords)
    cached = _ENRICH_CACHE.get(key)
    if cached and (time.time() - cached[0]) < CACHE_TTL_SEC:
        return cached[1]

    sampled = _downsample_coords(coords, max_points=55)
    payload = {
        "shape": [{"lat": pt[0], "lon": pt[1]} for pt in sampled],
        "costing": "auto",
        "shape_match": "map_snap",
        "filters": {
            "attributes": [
                "edge.way_id",
                "edge.road_class",
                "edge.use",
                "edge.surface",
                "edge.lane_count",
                "edge.speed",
                "edge.length",
                "edge.names",
                "edge.truck_route",
                "edge.bridge",
                "edge.tunnel",
            ],
            "action": "include",
        },
    }

    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            resp = await client.post(
                VALHALLA_TRACE_URL,
                json=payload,
                headers={"User-Agent": "RouteRight-AI/2.5 (india-vehicle-awareness)"},
            )
            if resp.status_code != 200:
                return None
            data = resp.json()
    except Exception:
        return None

    edges = data.get("edges") or []
    if not edges:
        return None

    way_ids: List[int] = []
    road_class_counts: Dict[str, int] = {}
    uses_found: set[str] = set()
    surfaces_found: set[str] = set()
    lane_counts: List[int] = []
    total_edges = len(edges)
    major_edges = 0
    minor_edges = 0
    service_edges = 0
    restricted_use_edges = 0
    unpaved_edges = 0
    bridge_edges = 0
    tunnel_edges = 0
    single_lane_edges = 0
    sample_names: List[str] = []

    for edge in edges:
        wid = edge.get("way_id")
        if isinstance(wid, int):
            way_ids.append(wid)
        rc = str(edge.get("road_class") or "unclassified").lower()
        road_class_counts[rc] = road_class_counts.get(rc, 0) + 1
        if rc in MAJOR_ROAD_CLASSES:
            major_edges += 1
        elif rc in MINOR_ROAD_CLASSES:
            minor_edges += 1
        elif rc == "service_other":
            service_edges += 1

        use = str(edge.get("use") or "road").lower()
        uses_found.add(use)
        if use in RESTRICTED_USES:
            restricted_use_edges += 1

        surface = str(edge.get("surface") or "paved").lower()
        surfaces_found.add(surface)
        if surface in UNPAVED_SURFACES:
            unpaved_edges += 1

        if edge.get("bridge"):
            bridge_edges += 1
        if edge.get("tunnel"):
            tunnel_edges += 1

        lc = edge.get("lane_count")
        if isinstance(lc, int) and lc > 0:
            lane_counts.append(lc)
            if lc == 1:
                single_lane_edges += 1

        names = edge.get("names") or []
        if names and names[0] not in sample_names and len(sample_names) < 5:
            sample_names.append(str(names[0]))

    # Optional batched Overpass lookup for explicit width/height/weight/restriction tags
    overpass_tags = await _fetch_overpass_tags_for_ways(way_ids)
    explicit_widths: List[float] = []
    explicit_maxwidths: List[float] = []
    explicit_maxheights: List[float] = []
    explicit_maxweights: List[float] = []
    hgv_banned = False
    bus_banned = False
    motor_vehicle_banned = False
    explicit_restrictions: List[str] = []

    for wid, tags in overpass_tags.items():
        w = _parse_numeric_tag(tags.get("width"))
        if w is not None:
            explicit_widths.append(w)
        mw = _parse_numeric_tag(tags.get("maxwidth"))
        if mw is not None:
            explicit_maxwidths.append(mw)
            explicit_restrictions.append(f"maxwidth={mw}m (way {wid})")
        mh = _parse_numeric_tag(tags.get("maxheight"))
        if mh is not None:
            explicit_maxheights.append(mh)
            explicit_restrictions.append(f"maxheight={mh}m (way {wid})")
        mwt = _parse_numeric_tag(tags.get("maxweight"))
        if mwt is not None:
            explicit_maxweights.append(mwt)
            explicit_restrictions.append(f"maxweight={mwt}t (way {wid})")
        if tags.get("hgv", "").lower() in ("no", "private"):
            hgv_banned = True
            explicit_restrictions.append(f"hgv=no (way {wid})")
        if tags.get("bus", "").lower() in ("no", "private"):
            bus_banned = True
            explicit_restrictions.append(f"bus=no (way {wid})")
        if tags.get("motor_vehicle", "").lower() in ("no", "private"):
            motor_vehicle_banned = True
            explicit_restrictions.append(f"motor_vehicle=no (way {wid})")

    dominant_class = max(road_class_counts.items(), key=lambda kv: kv[1])[0]
    major_share_pct = round((major_edges / total_edges) * 100) if total_edges else 0
    minor_share_pct = round(((minor_edges + service_edges) / total_edges) * 100) if total_edges else 0

    summary: Dict[str, Any] = {
        "source": "valhalla_trace_attributes" + ("+overpass" if overpass_tags else ""),
        "edge_count": total_edges,
        "matched_way_count": len(set(way_ids)),
        "dominant_road_class": dominant_class,
        "road_class_counts": road_class_counts,
        "major_share_pct": major_share_pct,
        "minor_share_pct": minor_share_pct,
        "minor_edges": minor_edges,
        "service_edges": service_edges,
        "restricted_use_edges": restricted_use_edges,
        "unpaved_edges": unpaved_edges,
        "bridge_edges": bridge_edges,
        "tunnel_edges": tunnel_edges,
        "single_lane_edges": single_lane_edges,
        "min_lanes": min(lane_counts) if lane_counts else None,
        "max_lanes": max(lane_counts) if lane_counts else None,
        "min_explicit_width_m": min(explicit_widths) if explicit_widths else None,
        "min_maxwidth_m": min(explicit_maxwidths) if explicit_maxwidths else None,
        "min_maxheight_m": min(explicit_maxheights) if explicit_maxheights else None,
        "min_maxweight_t": min(explicit_maxweights) if explicit_maxweights else None,
        "hgv_banned": hgv_banned,
        "bus_banned": bus_banned,
        "motor_vehicle_banned": motor_vehicle_banned,
        "explicit_restrictions": explicit_restrictions[:6],
        "sample_road_names": sample_names,
    }

    _ENRICH_CACHE[key] = (time.time(), summary)
    return summary


async def enrich_routes_parallel(routes: List[Dict[str, Any]]) -> List[Optional[Dict[str, Any]]]:
    """Enrich multiple candidate routes concurrently without blocking."""
    tasks = [enrich_route_with_osm(r) for r in routes]
    return list(await asyncio.gather(*tasks, return_exceptions=False))
