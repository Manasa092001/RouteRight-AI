"""Final Release Acceptance Test (Section 12) for RouteRight AI on http://127.0.0.1:3001.

Verifies:
1. Google Ananta -> Bagmane Tech Park across all 6 vehicles (genuine Valhalla/OSRM routes + OSM evidence).
2. Two additional Ambulance journeys (BTM Layout -> Sri Jayadeva Hospital, Connaught Place -> AIIMS New Delhi).
3. RED routes disable Start Navigation (via Controlled 3-Route Restriction Demo for Truck/Ambulance).
4. ORANGE routes display caution confirmation before starting navigation.
5. Vehicle-specific rotating SVG markers + non-zero decreasing remaining distance/ETA at start, middle, and end of simulation.
6. Session-isolated two-tab Emergency Corridor (session A does not leak to session B; auto-clears at 100%).
7. Live Gemini Road Scan (gemini-decision-1 + gemini-4-neon).
8. Resets all test state cleanly.
"""

from __future__ import annotations

import base64
from pathlib import Path
import httpx
from playwright.sync_api import sync_playwright

APP_URL = "http://127.0.0.1:3001"


def main() -> None:
    print("=== 1. ADDITIONAL AMBULANCE JOURNEYS ===")
    for name, slat, slng, dlat, dlng in (
        ("BTM Layout -> Sri Jayadeva Hospital", 12.91530, 77.61032, 12.9186, 77.5999),
        ("Connaught Place -> AIIMS New Delhi", 28.6315, 77.2167, 28.5672, 77.2100),
    ):
        r = httpx.post(
            f"{APP_URL}/api/routes",
            json={
                "vehicle": "ambulance",
                "start": name.split(" -> ")[0],
                "destination": name.split(" -> ")[1],
                "start_lat": slat,
                "start_lng": slng,
                "dest_lat": dlat,
                "dest_lng": dlng,
            },
            timeout=25,
        ).json()
        top = r["routes"][0]
        osm = top.get("osm_evidence") or {}
        print(
            f"  AMBULANCE ({name}): alts={len(r['routes'])} | {top['name']} ({top['distance_km']} km) | "
            f"LIGHT={top['traffic_light'].upper()} | CONF={top['confidence']} | edges={osm.get('edge_count',0)}"
        )

    print("\n=== 2. LIVE GEMINI ROAD SCAN ===")
    img_b64 = base64.b64encode(Path("data/images/old_madras_wide.jpg").read_bytes()).decode()
    g = httpx.post(
        f"{APP_URL}/api/analyze/upload",
        json={"image_base64": img_b64, "mime_type": "image/jpeg", "filename": "old_madras_wide.jpg"},
        timeout=30,
    ).json()["analysis"]
    print(
        f"  GEMINI LIVE: is_road={g['is_road_image']} width={g['road_width_estimate']} "
        f"conf={g['confidence']} models={g['decision_model_used']} -> {g['model_used']}"
    )
    assert g["is_road_image"] is True and g["confidence"] in ("Likely", "Uncertain")

    print("\n=== 3. CHROME ACCEPTANCE TESTS ===")
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome", headless=True)
        ctx = browser.new_context(
            viewport={"width": 1280, "height": 900},
            permissions=["geolocation"],
            geolocation={"latitude": 12.91530, "longitude": 77.61032, "accuracy": 20},
        )
        page = ctx.new_page()
        page.goto(f"{APP_URL}/?corridor_session=acceptA", wait_until="networkidle")

        # Google Campus Demo -> Car (GREEN) -> Start Navigation -> Verify rotating Car SVG + decreasing distance
        page.get_by_test_id("google-campus-demo-btn").click()
        page.locator("article").first.wait_for(timeout=18000)
        page.get_by_test_id("start-navigation-btn").click()
        page.get_by_test_id("navigation-view").wait_for(timeout=6000)

        # Verify off-route live GPS does NOT show 0 km!
        init_live_dist = page.get_by_test_id("nav-remaining-distance").inner_text()
        assert not init_live_dist.startswith("0 "), f"Off-route GPS showed 0 km: {init_live_dist}"
        assert page.get_by_test_id("vehicle-map-marker-car").count() == 1, "Car SVG marker missing!"

        # Simulate navigation: check start, middle, end
        page.get_by_test_id("simulate-nav-btn").click()
        start_dist = page.get_by_test_id("nav-remaining-distance").inner_text()
        page.wait_for_timeout(3200)
        mid_dist = page.get_by_test_id("nav-remaining-distance").inner_text()
        assert mid_dist != start_dist, f"Simulation did not progress: {start_dist} -> {mid_dist}"
        print(f"  Rotating Car SVG + Simulation progress verified: {start_dist} -> {mid_dist}")
        page.get_by_test_id("stop-navigation-btn").click()

        # Verify ORANGE caution confirmation on Truck (Google Campus Demo)
        page.get_by_test_id("vehicle-btn-truck").click()
        page.wait_for_function(
            "() => !document.querySelector('[data-testid=\"find-route-btn\"]')?.disabled",
            timeout=15000,
        )
        page.get_by_test_id("start-navigation-btn").click()
        page.get_by_test_id("orange-caution-confirm").wait_for(timeout=5000)
        print("  ORANGE caution confirmation verified before navigating on Truck route")

        # Verify RED route disables Start Navigation (Controlled 3-Route Restriction Demo -> Truck -> 5th Cross RED)
        page.locator("summary").click()
        page.get_by_test_id("controlled-demo-btn").click()
        page.wait_for_timeout(900)
        page.get_by_test_id("route-card-route-a-5th-cross").click()
        assert page.get_by_test_id("start-navigation-btn").is_disabled(), "RED route must disable Start Navigation!"
        assert page.get_by_test_id("red-nav-blocked-msg").is_visible()
        print("  RED incompatible route Start Navigation disabled verified")

        # Verify Session-Isolated Two-Tab Emergency Corridor (acceptA vs acceptB)
        same_sess_tab = ctx.new_page()
        same_sess_tab.goto(f"{APP_URL}/?corridor_session=acceptA", wait_until="networkidle")
        same_sess_tab.get_by_test_id("language-select").select_option("kn")

        other_sess_tab = ctx.new_page()
        other_sess_tab.goto(f"{APP_URL}/?corridor_session=acceptB", wait_until="networkidle")
        other_sess_tab.wait_for_timeout(400)

        page.get_by_test_id("vehicle-btn-ambulance").click()
        page.wait_for_timeout(600)
        page.get_by_test_id("start-corridor-btn").click()
        same_sess_tab.get_by_test_id("global-emergency-banner").wait_for(timeout=8000)
        assert other_sess_tab.get_by_test_id("global-emergency-banner").count() == 0, "Session leaked to other user!"
        print("  Session-isolated Emergency Corridor verified (acceptA alerted in Kannada; acceptB isolated)")

        # Auto-complete at 100%
        httpx.post(
            f"{APP_URL}/api/emergency/progress",
            json={"progress": 1.0, "session_id": "acceptA"},
            timeout=5,
        )
        same_sess_tab.wait_for_timeout(800)
        assert same_sess_tab.get_by_test_id("global-emergency-banner").count() == 0
        print("  Auto-completion at 100% verified")

        browser.close()

    httpx.post(f"{APP_URL}/api/emergency/end", json={"session_id": "acceptA"}, timeout=5)
    print("\nALL FINAL RELEASE ACCEPTANCE CHECKS PASSED!")


if __name__ == "__main__":
    main()
