"""Live verification of Priority 6:
1. India destination search (Rio Business Park Mahadevapura, 560062 Talagattapura, etc.)
2. Exact journey: 16th Main Road BTM Layout (12.91530, 77.61032) -> 560062 Talagattapura
   across ALL SIX vehicle categories.
3. One journey outside Karnataka (Connaught Place -> AIIMS New Delhi).
"""

from __future__ import annotations

import httpx

BASE = "http://127.0.0.1:3001"


def main() -> None:
    print("=== HEALTH ===")
    print(httpx.get(f"{BASE}/api/health", timeout=5).json())

    print("\n=== DESTINATION SEARCH ===")
    for q in (
        "Rio Business Park, Mahadevapura",
        "560062, Talagattapura, Bengaluru",
        "Manipal Hospital, Bengaluru",
        "Manyata Tech Park",
    ):
        r = httpx.get(
            f"{BASE}/api/places/suggest",
            params={"q": q, "lat": 12.91530, "lng": 77.61032},
            timeout=15,
        ).json()
        sugs = r.get("suggestions", [])
        top = f"{sugs[0]['label']} ({sugs[0]['full_address']}) [{sugs[0]['lat']}, {sugs[0]['lng']}]" if sugs else "NONE"
        print(f"  Query: {q!r} -> {len(sugs)} suggestions (src={r.get('source')}) | Top: {top}")

    # Resolve Talagattapura destination via suggest_places
    dest_res = httpx.get(
        f"{BASE}/api/places/suggest",
        params={"q": "560062, Talagattapura, Bengaluru", "lat": 12.91530, "lng": 77.61032},
        timeout=15,
    ).json()
    dest = dest_res["suggestions"][0]
    print(f"\n=== EXACT JOURNEY: BTM Layout (12.91530, 77.61032) -> {dest['full_address']} ({dest['lat']}, {dest['lng']}) ===")

    for v in ("bike", "auto", "car", "bus", "truck", "ambulance"):
        resp = httpx.post(
            f"{BASE}/api/routes",
            json={
                "vehicle": v,
                "start": "16th Main Road, BTM Layout, Bengaluru",
                "destination": dest["full_address"],
                "start_lat": 12.91530,
                "start_lng": 77.61032,
                "dest_lat": dest["lat"],
                "dest_lng": dest["lng"],
            },
            timeout=25,
        ).json()
        routes = resp.get("routes", [])
        print(
            f"\n[{v.upper()}] provider={resp.get('data_source')} | costing={resp.get('costing_profile')} | alternatives={len(routes)}"
        )
        for idx, rt in enumerate(routes, 1):
            osm = rt.get("osm_evidence") or {}
            print(
                f"  Route {idx}: {rt['name']} | {rt['distance_km']} km, {rt['duration_min']} min | "
                f"LIGHT={rt.get('traffic_light','?').upper()} ({rt['rating']}) | CONF={rt['confidence']} | "
                f"edges={osm.get('edge_count',0)} ({osm.get('source','none')}) | rec={rt['recommended']}"
            )
            print(f"           reason: {rt['reason']}")

    print("\n=== OUTSIDE KARNATAKA: Connaught Place -> AIIMS New Delhi ===")
    for v in ("car", "truck"):
        resp = httpx.post(
            f"{BASE}/api/routes",
            json={
                "vehicle": v,
                "start": "Connaught Place, New Delhi",
                "destination": "AIIMS New Delhi",
                "start_lat": 28.6315,
                "start_lng": 77.2167,
                "dest_lat": 28.5672,
                "dest_lng": 77.2100,
            },
            timeout=25,
        ).json()
        routes = resp.get("routes", [])
        top = routes[0]
        osm = top.get("osm_evidence") or {}
        print(
            f"  DELHI [{v.upper()}]: provider={resp.get('data_source')} alts={len(routes)} | "
            f"top={top['name']} ({top['distance_km']} km) | LIGHT={top.get('traffic_light','?').upper()} | "
            f"CONF={top['confidence']} | edges={osm.get('edge_count',0)} | reason={top['reason']}"
        )


if __name__ == "__main__":
    main()
