"""India-only place autocomplete (Photon + Nominatim + progressive fallback),
reverse geocoding, and Google Maps link import.

Design rules:
1. Restrict search, reverse geocoding, and routing to India (countrycodes=in + India bounds).
2. Support full & partial addresses, business parks, company names, hospitals, colleges,
   landmarks, residential layouts, villages, 6-digit PIN codes, and Google Maps links.
3. Combine Photon (fuzzy POI/business-park search) + Nominatim (structured addresses/PINs)
   with progressive query simplification when an exact full address returns nothing.
4. Use live GPS as a search bias, NEVER as a strict boundary.
5. Reverse geocoding ALWAYS preserves the exact GPS lat/lng supplied by the browser.
"""

from __future__ import annotations

import asyncio
import math
import re
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import parse_qs, unquote, urlparse

import httpx

INDIA_LAT_MIN = 6.5
INDIA_LAT_MAX = 37.6
INDIA_LNG_MIN = 68.0
INDIA_LNG_MAX = 97.5

INDIA_ONLY_ERROR = (
    "Only locations within India are supported in this prototype. "
    "Please choose a starting point and destination inside India."
)

PHOTON_SEARCH_URL = "https://photon.komoot.io/api/"
NOMINATIM_SEARCH_URL = "https://nominatim.openstreetmap.org/search"
NOMINATIM_REVERSE_URL = "https://nominatim.openstreetmap.org/reverse"

ALLOWED_MAPS_HOSTS = {
    "google.com",
    "www.google.com",
    "maps.google.com",
    "google.co.in",
    "www.google.co.in",
    "maps.google.co.in",
    "maps.app.goo.gl",
    "goo.gl",
}

OFFLINE_INDIAN_PLACES: List[Dict[str, Any]] = [
    # Confirmed Google Campus Demo locations (Bengaluru)
    {"id": "in-blr-google-ananta", "label": "Google Ananta", "area": "Mahadevapura", "city": "Bengaluru", "state": "Karnataka", "lat": 12.982827, "lng": 77.691729},
    {"id": "in-blr-google-bagmane", "label": "Google Office, Bagmane Tech Park", "area": "C V Raman Nagar", "city": "Bengaluru", "state": "Karnataka", "lat": 12.978774, "lng": 77.658857},
    # Bengaluru
    {"id": "in-blr-indiranagar", "label": "Indiranagar 100ft Rd", "area": "Indiranagar", "city": "Bengaluru", "state": "Karnataka", "lat": 12.9784, "lng": 77.6408},
    {"id": "in-blr-ulsoor", "label": "Ulsoor Lake", "area": "Ulsoor", "city": "Bengaluru", "state": "Karnataka", "lat": 12.9817, "lng": 77.6203},
    {"id": "in-blr-jpnagar", "label": "J P Nagar", "area": "JP Nagar", "city": "Bengaluru", "state": "Karnataka", "lat": 12.9063, "lng": 77.5857},
    {"id": "in-blr-btm", "label": "BTM Layout", "area": "BTM Layout", "city": "Bengaluru", "state": "Karnataka", "lat": 12.9166, "lng": 77.6101},
    {"id": "in-blr-talagattapura", "label": "Talagattapura (560062)", "area": "Talagattapura", "city": "Bengaluru", "state": "Karnataka", "lat": 12.8744, "lng": 77.5396},
    {"id": "in-blr-mahadevapura", "label": "Mahadevapura", "area": "Mahadevapura", "city": "Bengaluru", "state": "Karnataka", "lat": 12.9916, "lng": 77.6959},
    {"id": "in-blr-koramangala", "label": "Koramangala", "area": "Koramangala", "city": "Bengaluru", "state": "Karnataka", "lat": 12.9352, "lng": 77.6245},
    {"id": "in-blr-mgroad", "label": "MG Road", "area": "MG Road", "city": "Bengaluru", "state": "Karnataka", "lat": 12.9756, "lng": 77.6066},
    {"id": "in-blr-whitefield", "label": "Whitefield", "area": "Whitefield", "city": "Bengaluru", "state": "Karnataka", "lat": 12.9698, "lng": 77.7500},
    {"id": "in-blr-jayanagar", "label": "Jayanagar", "area": "Jayanagar", "city": "Bengaluru", "state": "Karnataka", "lat": 12.9299, "lng": 77.5824},
    {"id": "in-blr-hsr", "label": "HSR Layout", "area": "HSR Layout", "city": "Bengaluru", "state": "Karnataka", "lat": 12.9121, "lng": 77.6446},
    {"id": "in-blr-jayadeva", "label": "Sri Jayadeva Hospital", "area": "Bannerghatta Road", "city": "Bengaluru", "state": "Karnataka", "lat": 12.9186, "lng": 77.5999},
    {"id": "in-blr-manyata", "label": "Manyata Tech Park", "area": "Nagavara", "city": "Bengaluru", "state": "Karnataka", "lat": 13.0458, "lng": 77.6203},
    # Smaller Indian towns
    {"id": "in-ka-mysuru", "label": "Mysuru", "area": "Mysuru", "city": "Mysuru", "state": "Karnataka", "lat": 12.2958, "lng": 76.6394},
    {"id": "in-ka-udupi", "label": "Udupi", "area": "Udupi", "city": "Udupi", "state": "Karnataka", "lat": 13.3409, "lng": 74.7421},
    {"id": "in-mh-nashik", "label": "Nashik", "area": "Nashik", "city": "Nashik", "state": "Maharashtra", "lat": 19.9975, "lng": 73.7898},
    # Mumbai & Pune
    {"id": "in-bom-city", "label": "Mumbai", "area": "South Mumbai", "city": "Mumbai", "state": "Maharashtra", "lat": 19.0760, "lng": 72.8777},
    {"id": "in-bom-bandra", "label": "Bandra West", "area": "Bandra", "city": "Mumbai", "state": "Maharashtra", "lat": 19.0596, "lng": 72.8295},
    {"id": "in-bom-andheri", "label": "Andheri East", "area": "Andheri", "city": "Mumbai", "state": "Maharashtra", "lat": 19.1136, "lng": 72.8697},
    {"id": "in-bom-bkc", "label": "Bandra Kurla Complex (BKC)", "area": "BKC", "city": "Mumbai", "state": "Maharashtra", "lat": 19.0653, "lng": 72.8687},
    {"id": "in-pnq-city", "label": "Pune", "area": "Shivajinagar", "city": "Pune", "state": "Maharashtra", "lat": 18.5204, "lng": 73.8567},
    {"id": "in-pnq-hinjawadi", "label": "Hinjawadi IT Park", "area": "Hinjawadi", "city": "Pune", "state": "Maharashtra", "lat": 18.5913, "lng": 73.7389},
    # Delhi
    {"id": "in-del-city", "label": "New Delhi", "area": "Connaught Place", "city": "New Delhi", "state": "Delhi", "lat": 28.6315, "lng": 77.2167},
    {"id": "in-del-aiims", "label": "AIIMS New Delhi", "area": "Ansari Nagar", "city": "New Delhi", "state": "Delhi", "lat": 28.5672, "lng": 77.2100},
    {"id": "in-del-saket", "label": "Saket", "area": "Saket", "city": "New Delhi", "state": "Delhi", "lat": 28.5245, "lng": 77.2066},
    # Chennai & Hyderabad
    {"id": "in-maa-city", "label": "Chennai", "area": "Central", "city": "Chennai", "state": "Tamil Nadu", "lat": 13.0827, "lng": 80.2707},
    {"id": "in-hyd-city", "label": "Hyderabad", "area": "Banjara Hills", "city": "Hyderabad", "state": "Telangana", "lat": 17.3850, "lng": 78.4867},
    {"id": "in-hyd-hitec", "label": "HITEC City", "area": "HITEC City", "city": "Hyderabad", "state": "Telangana", "lat": 17.4435, "lng": 78.3772},
]


def is_valid_lat_lng(lat: float, lng: float) -> bool:
    return (
        math.isfinite(lat)
        and math.isfinite(lng)
        and -90.0 <= lat <= 90.0
        and -180.0 <= lng <= 180.0
    )


def is_within_india(lat: float, lng: float) -> bool:
    if not is_valid_lat_lng(lat, lng):
        return False
    return INDIA_LAT_MIN <= lat <= INDIA_LAT_MAX and INDIA_LNG_MIN <= lng <= INDIA_LNG_MAX


def _haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def _normalize_query(text: str) -> str:
    return "".join(ch for ch in text.lower() if ch.isalnum())


def _build_progressive_queries(raw_query: str) -> List[str]:
    """Generate progressively simplified Indian search queries when exact string fails."""
    cleaned = re.sub(r"\s+", " ", raw_query.strip())
    if not cleaned:
        return []

    variants: List[str] = [cleaned]

    # If a 6-digit Indian PIN code is mixed with locality (e.g. "560062, Talagattapura, Bengaluru"),
    # also try without the PIN and try the PIN + India!
    pin_match = re.search(r"\b([1-9]\d{5})\b", cleaned)
    if pin_match:
        pin = pin_match.group(1)
        without_pin = re.sub(r"\b[1-9]\d{5}\b", "", cleaned).strip(" ,-")
        without_pin = re.sub(r"\s*,\s*,+", ",", without_pin).strip(" ,-")
        if without_pin and without_pin not in variants:
            variants.append(without_pin)
        if pin not in variants:
            variants.append(pin)

    # Comma-separated address: drop leading building/company/unit name (e.g. "Rio Business Park, Mahadevapura" -> "Mahadevapura")
    parts = [p.strip() for p in cleaned.split(",") if p.strip()]
    if len(parts) >= 2:
        # Drop first token (often building/floor/park name)
        tail = ", ".join(parts[1:])
        if len(tail) >= 3 and tail not in variants:
            variants.append(tail)
        # Try first + last (e.g. "Rio Business Park, Bengaluru")
        if len(parts) >= 3:
            first_last = f"{parts[0]}, {parts[-1]}"
            if first_last not in variants:
                variants.append(first_last)
        # Try just the first part if it's a named landmark/park
        if len(parts[0]) >= 4 and not parts[0].isdigit() and parts[0] not in variants:
            variants.append(parts[0])

    return variants[:4]


def search_offline_places(
    query: str,
    bias_lat: Optional[float] = None,
    bias_lng: Optional[float] = None,
    limit: int = 5,
) -> List[Dict[str, Any]]:
    q_raw = query.strip().lower()
    q_norm = _normalize_query(q_raw)
    if not q_norm:
        return []

    matches: List[tuple[int, float, Dict[str, Any]]] = []
    for place in OFFLINE_INDIAN_PLACES:
        full_address = (
            f"{place['label']}, {place['state']}"
            if place["label"].lower() == place["city"].lower()
            else f"{place['label']}, {place['city']}, {place['state']}"
        )
        haystack_raw = f"{place['label']} {place['area']} {place['city']} {place['state']}".lower()
        haystack_norm = _normalize_query(haystack_raw)
        label_norm = _normalize_query(place["label"])

        if q_norm in haystack_norm or q_raw in haystack_raw:
            score = 0 if label_norm.startswith(q_norm) else 1
            dist = (
                _haversine_km(bias_lat, bias_lng, place["lat"], place["lng"])
                if bias_lat is not None and bias_lng is not None
                else 0.0
            )
            matches.append(
                (
                    score,
                    dist,
                    {
                        "id": place["id"],
                        "label": place["label"],
                        "full_address": full_address,
                        "area": place["area"],
                        "city": place["city"],
                        "state": place["state"],
                        "lat": place["lat"],
                        "lng": place["lng"],
                        "country_code": "in",
                        "source": "offline",
                    },
                )
            )

    matches.sort(key=lambda item: (item[0], item[1]))
    return [item[2] for item in matches[:limit]]


async def _suggest_photon(
    query: str,
    bias_lat: Optional[float],
    bias_lng: Optional[float],
    limit: int = 6,
) -> List[Dict[str, Any]]:
    """Query Photon (Komoot OSM fuzzy geocoder) for POIs, business parks, colleges, hospitals."""
    params: Dict[str, Any] = {
        "q": query,
        "limit": limit * 2,
        "lang": "en",
    }
    if bias_lat is not None and bias_lng is not None and is_within_india(bias_lat, bias_lng):
        params["lat"] = round(bias_lat, 5)
        params["lon"] = round(bias_lng, 5)

    try:
        async with httpx.AsyncClient(timeout=4.5) as client:
            resp = await client.get(
                PHOTON_SEARCH_URL,
                params=params,
                headers={"User-Agent": "RouteRight-AI/2.5 (india-navigation-prototype)"},
            )
            if resp.status_code != 200:
                return []
            body = resp.json()
            features = body.get("features") or []
            parsed: List[Dict[str, Any]] = []
            for idx, feat in enumerate(features):
                geom = feat.get("geometry") or {}
                coords = geom.get("coordinates") or []
                if len(coords) < 2:
                    continue
                lng, lat = float(coords[0]), float(coords[1])
                props = feat.get("properties") or {}
                cc = str(props.get("countrycode") or "").lower()
                if (cc and cc != "in") or not is_within_india(lat, lng):
                    continue

                name = props.get("name") or props.get("street") or props.get("locality") or query
                district = props.get("district") or props.get("locality") or props.get("suburb") or ""
                city = props.get("city") or props.get("county") or ""
                state = props.get("state") or ""
                postcode = props.get("postcode") or ""

                parts = [
                    p
                    for p in [
                        name,
                        district if district and district != name else "",
                        city if city and city not in (name, district) else "",
                        state,
                        postcode if postcode and postcode not in name else "",
                    ]
                    if p
                ]
                full_address = ", ".join(parts) if parts else name
                parsed.append(
                    {
                        "id": f"photon-{props.get('osm_id', idx)}-{round(lat,4)}",
                        "label": name,
                        "full_address": full_address,
                        "area": district or name,
                        "city": city,
                        "state": state,
                        "lat": round(lat, 6),
                        "lng": round(lng, 6),
                        "country_code": "in",
                        "source": "photon",
                    }
                )
            return parsed[:limit]
    except Exception:
        return []


async def _suggest_nominatim(
    query: str,
    bias_lat: Optional[float],
    bias_lng: Optional[float],
    limit: int = 6,
) -> List[Dict[str, Any]]:
    """Query OpenStreetMap Nominatim across all of India (countrycodes=in)."""
    params: Dict[str, Any] = {
        "q": query,
        "format": "jsonv2",
        "addressdetails": 1,
        "countrycodes": "in",
        "limit": limit * 2,
    }
    if bias_lat is not None and bias_lng is not None and is_within_india(bias_lat, bias_lng):
        delta = 0.35
        params["viewbox"] = f"{bias_lng - delta},{bias_lat + delta},{bias_lng + delta},{bias_lat - delta}"
        params["bounded"] = 0

    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            resp = await client.get(
                NOMINATIM_SEARCH_URL,
                params=params,
                headers={
                    "User-Agent": "RouteRight-AI/2.5 (india-navigation-prototype)",
                    "Accept-Language": "en",
                },
            )
            if resp.status_code != 200:
                return []
            rows = resp.json()
            if not rows:
                return []

            parsed: List[Dict[str, Any]] = []
            for row in rows:
                addr = row.get("address", {})
                cc = str(addr.get("country_code", "")).lower()
                lat = float(row["lat"])
                lng = float(row["lon"])
                if (cc and cc != "in") or not is_within_india(lat, lng):
                    continue

                area = (
                    addr.get("suburb")
                    or addr.get("neighbourhood")
                    or addr.get("city_district")
                    or addr.get("road")
                    or addr.get("village")
                    or row.get("name")
                    or ""
                )
                city = (
                    addr.get("city")
                    or addr.get("town")
                    or addr.get("village")
                    or addr.get("county")
                    or addr.get("state_district")
                    or ""
                )
                state = addr.get("state") or ""
                postcode = addr.get("postcode") or ""
                label = row.get("name") or area or city or query

                parts = [
                    p
                    for p in [
                        label,
                        area if area != label else "",
                        city if city not in (label, area) else "",
                        state,
                        postcode if postcode and postcode not in label else "",
                    ]
                    if p
                ]
                full_address = ", ".join(parts) if parts else row.get("display_name", label)

                parsed.append(
                    {
                        "id": f"osm-{row.get('place_id', len(parsed))}",
                        "label": label,
                        "full_address": full_address,
                        "area": area or label,
                        "city": city,
                        "state": state,
                        "lat": round(lat, 6),
                        "lng": round(lng, 6),
                        "country_code": "in",
                        "source": "nominatim",
                    }
                )
            return parsed[:limit]
    except Exception:
        return []


def _dedupe_and_rank(
    items: List[Dict[str, Any]],
    query: str,
    bias_lat: Optional[float],
    bias_lng: Optional[float],
    limit: int,
) -> List[Dict[str, Any]]:
    q_norm = _normalize_query(query)
    seen: List[Tuple[float, float, str]] = []
    unique: List[Dict[str, Any]] = []

    for item in items:
        lat, lng = item["lat"], item["lng"]
        addr_key = _normalize_query(item["full_address"])
        is_dup = False
        for slat, slng, skey in seen:
            if skey == addr_key or _haversine_km(lat, lng, slat, slng) < 0.08:
                is_dup = True
                break
        if not is_dup:
            seen.append((lat, lng, addr_key))
            unique.append(item)

    def sort_key(it: Dict[str, Any]) -> Tuple[int, int, float]:
        lbl_norm = _normalize_query(it["label"])
        exact = 0 if lbl_norm == q_norm else (1 if q_norm and q_norm in lbl_norm else 2)
        dist = (
            _haversine_km(bias_lat, bias_lng, it["lat"], it["lng"])
            if bias_lat is not None and bias_lng is not None
            else 0.0
        )
        near = 0 if bias_lat is not None and dist < 60.0 else 1
        return (exact, near, dist)

    unique.sort(key=sort_key)
    return unique[:limit]


async def suggest_places(
    query: str,
    bias_lat: Optional[float] = None,
    bias_lng: Optional[float] = None,
    limit: int = 6,
) -> Dict[str, Any]:
    """Return up to 6 India-only suggestions using Photon + Nominatim + progressive simplification."""
    cleaned = query.strip()
    if len(cleaned) < 2:
        return {"suggestions": [], "demo_mode": False, "source": "none", "india_only": True}

    variants = _build_progressive_queries(cleaned)
    combined: List[Dict[str, Any]] = []
    sources_used: List[str] = []

    for idx, q_variant in enumerate(variants):
        photon_res, nom_res = await asyncio.gather(
            _suggest_photon(q_variant, bias_lat, bias_lng, limit=limit),
            _suggest_nominatim(q_variant, bias_lat, bias_lng, limit=limit),
        )
        if photon_res:
            sources_used.append("photon")
            combined.extend(photon_res)
        if nom_res:
            sources_used.append("nominatim")
            combined.extend(nom_res)

        if len(combined) >= 3:
            break
        # If first exact query got 1-2 hits, also try 1 simplified query to give helpful alternatives
        if idx >= 1 and combined:
            break

    if combined:
        ranked = _dedupe_and_rank(combined, cleaned, bias_lat, bias_lng, limit=limit)
        return {
            "suggestions": ranked,
            "demo_mode": False,
            "source": "+".join(dict.fromkeys(sources_used)),
            "india_only": True,
        }

    # Offline curated Indian places fallback (try progressive variants too)
    for q_variant in variants:
        offline = search_offline_places(q_variant, bias_lat, bias_lng, limit=limit)
        if offline:
            return {
                "suggestions": offline,
                "demo_mode": True,
                "source": "offline",
                "india_only": True,
            }

    return {
        "suggestions": [],
        "demo_mode": False,
        "source": "none",
        "india_only": True,
        "message": (
            "No matching location found in India. Try a simpler area/PIN name, paste a "
            "Google Maps link, or click directly on the map to drop a destination pin."
        ),
    }


async def reverse_geocode_india(lat: float, lng: float) -> Dict[str, Any]:
    """Reverse-geocode coordinates inside India while preserving exact lat/lng."""
    if not is_valid_lat_lng(lat, lng):
        raise ValueError("Invalid coordinates received.")
    if not is_within_india(lat, lng):
        raise ValueError(INDIA_ONLY_ERROR)

    exact_lat = round(float(lat), 6)
    exact_lng = round(float(lng), 6)

    try:
        async with httpx.AsyncClient(timeout=6.0) as client:
            resp = await client.get(
                NOMINATIM_REVERSE_URL,
                params={
                    "lat": exact_lat,
                    "lon": exact_lng,
                    "format": "jsonv2",
                    "addressdetails": 1,
                },
                headers={
                    "User-Agent": "RouteRight-AI/2.5 (india-navigation-prototype)",
                    "Accept-Language": "en",
                },
            )
            resp.raise_for_status()
            row = resp.json()
            addr = row.get("address", {})
            cc = str(addr.get("country_code", "")).lower()
            if cc and cc != "in":
                raise ValueError(INDIA_ONLY_ERROR)

            road = addr.get("road") or addr.get("pedestrian") or ""
            area = (
                addr.get("suburb")
                or addr.get("neighbourhood")
                or addr.get("city_district")
                or addr.get("village")
                or ""
            )
            city = (
                addr.get("city")
                or addr.get("town")
                or addr.get("village")
                or addr.get("state_district")
                or ""
            )
            state = addr.get("state") or ""
            postcode = addr.get("postcode") or ""

            primary = road or area or city or f"Pin ({exact_lat}, {exact_lng})"
            parts = [
                p
                for p in [
                    primary,
                    area if area and area != primary else "",
                    city if city and city not in (primary, area) else "",
                    state,
                    postcode,
                ]
                if p
            ]
            full_address = ", ".join(parts) if parts else f"India ({exact_lat}, {exact_lng})"

            return {
                "id": f"gps-{exact_lat}-{exact_lng}",
                "label": primary,
                "full_address": full_address,
                "area": area or primary,
                "city": city,
                "state": state,
                "lat": exact_lat,
                "lng": exact_lng,
                "country_code": "in",
                "source": "gps_live",
            }
    except ValueError:
        raise
    except Exception:
        return {
            "id": f"gps-{exact_lat}-{exact_lng}",
            "label": f"Pin ({exact_lat:.4f}, {exact_lng:.4f})",
            "full_address": f"Coordinates ({exact_lat:.5f}, {exact_lng:.5f}), India",
            "area": "Pinned Location",
            "city": "",
            "state": "India",
            "lat": exact_lat,
            "lng": exact_lng,
            "country_code": "in",
            "source": "gps_live",
        }


def _extract_coords_from_maps_url(url: str) -> Optional[Tuple[float, float]]:
    m_pin = re.search(r"!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)", url)
    if m_pin:
        return float(m_pin.group(1)), float(m_pin.group(2))

    m_at = re.search(r"@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)", url)
    if m_at:
        return float(m_at.group(1)), float(m_at.group(2))

    parsed = urlparse(url)
    qs = parse_qs(parsed.query)
    for key in ("q", "ll", "query", "destination", "daddr"):
        vals = qs.get(key)
        if not vals:
            continue
        m_q = re.match(r"^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$", vals[0])
        if m_q:
            return float(m_q.group(1)), float(m_q.group(2))

    return None


def _extract_place_query_from_maps_url(url: str) -> Optional[str]:
    parsed = urlparse(url)
    m_place = re.search(r"/maps/place/([^/]+)", parsed.path)
    if m_place:
        return unquote(m_place.group(1)).replace("+", " ").strip()

    qs = parse_qs(parsed.query)
    for key in ("q", "query", "destination", "daddr"):
        vals = qs.get(key)
        if vals and vals[0].strip():
            return vals[0].strip()
    return None


async def import_google_maps_link(raw_url: str) -> Dict[str, Any]:
    """SSRF-safe Google Maps link parser & India-only destination resolver."""
    url = raw_url.strip()
    if not url:
        raise ValueError("Please paste a Google Maps link.")

    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https"):
        raise ValueError("Link must start with http:// or https://.")

    host = (parsed.hostname or "").lower()
    if host not in ALLOWED_MAPS_HOSTS:
        raise ValueError(
            "Only Google Maps links (maps.google.com, google.com/maps, maps.app.goo.gl) are supported."
        )

    final_url = url
    if host in ("maps.app.goo.gl", "goo.gl"):
        try:
            async with httpx.AsyncClient(timeout=6.0, follow_redirects=False) as client:
                current = url
                for _ in range(5):
                    resp = await client.get(current, headers={"User-Agent": "RouteRight-AI/2.5"})
                    loc = resp.headers.get("location")
                    if resp.status_code in (301, 302, 303, 307, 308) and loc:
                        next_host = (urlparse(loc).hostname or "").lower()
                        if next_host and next_host not in ALLOWED_MAPS_HOSTS:
                            raise ValueError("Redirected outside Google Maps; link rejected for safety.")
                        current = loc
                        final_url = loc
                    else:
                        break
        except ValueError:
            raise
        except Exception as exc:
            raise ValueError("Could not expand short Google Maps link. Try pasting the full Maps URL.") from exc

    coords = _extract_coords_from_maps_url(final_url)
    if coords is not None:
        lat, lng = coords
        if not is_within_india(lat, lng):
            raise ValueError(INDIA_ONLY_ERROR)
        place = await reverse_geocode_india(lat, lng)
        place["source"] = "google_maps_link"
        return place

    place_query = _extract_place_query_from_maps_url(final_url)
    if place_query:
        res = await suggest_places(place_query, limit=1)
        if res["suggestions"]:
            top = res["suggestions"][0]
            top["source"] = "google_maps_link"
            return top
        raise ValueError(f"Could not find '{place_query}' inside India. {INDIA_ONLY_ERROR}")

    raise ValueError("Could not extract a location or coordinates from this Google Maps link.")
