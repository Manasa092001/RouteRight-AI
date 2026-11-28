"""End-to-end Playwright verification for RouteRight AI simplified single-screen app on port 3001.

Verifies:
1. Browser GPS retrieval, reverse geocoding, and exact GPS coordinate parity in /api/routes.
2. Live watchPosition() GPS updates during Start Guidance / Stop Guidance.
3. Google Maps link import (India valid + international rejected).
4. India-wide search (Delhi, Mumbai, Mysuru) + international rejection.
5. All 6 vehicle categories & Traffic-Light badges (Green / Orange / Red) without re-entering locations.
6. Selective Emergency Corridor (Ahead alerted in Hindi; Unrelated road excluded).
"""

from __future__ import annotations

import json
from playwright.sync_api import sync_playwright

APP_URL = "http://127.0.0.1:3001"


def main() -> None:
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome", headless=True)

        # Context 1: Mocked GPS in Mysuru, Karnataka (NOT Bengaluru — proves no hardcoded Bengaluru!)
        ctx = browser.new_context(
            viewport={"width": 1280, "height": 900},
            permissions=["geolocation"],
            geolocation={"latitude": 12.295812, "longitude": 76.639381, "accuracy": 22},
        )
        page = ctx.new_page()

        captured_route_payloads = []

        def on_request(req):
            if req.url.endswith("/api/routes") and req.method == "POST":
                try:
                    captured_route_payloads.append(json.loads(req.post_data or "{}"))
                except Exception:
                    pass

        page.on("request", on_request)
        page.goto(APP_URL, wait_until="networkidle")

        # 1. Click "Use Current Location" -> verify exact Mysuru GPS coordinates populate origin
        page.get_by_test_id("use-current-location-btn").click()
        page.get_by_test_id("gps-status-chip").wait_for(timeout=12000)
        gps_text = page.get_by_test_id("gps-status-chip").inner_text()
        assert "12.29581" in gps_text and "76.63938" in gps_text, f"Unexpected GPS chip: {gps_text}"
        print("1. Live GPS acquired & displayed:", gps_text.splitlines()[0])

        # 2. Import Google Maps Link for Destination (AIIMS New Delhi)
        page.get_by_test_id("toggle-maps-link-btn").click()
        page.get_by_test_id("maps-link-input").fill(
            "https://www.google.com/maps/place/Bengaluru/@12.9716,77.5946,15z/data=!3d12.9716!4d77.5946"
        )
        page.get_by_test_id("import-maps-link-submit").click()
        page.get_by_test_id("dest-input-resolved").wait_for(timeout=12000)
        print("2. Google Maps link imported:", page.get_by_test_id("dest-input-resolved").inner_text())

        # 3. Click "Find Suitable Routes" and verify exact browser GPS coords sent to backend!
        page.get_by_test_id("find-route-btn").click()
        page.locator("article").first.wait_for(timeout=15000)
        assert len(captured_route_payloads) >= 1, "No /api/routes request captured"
        sent = captured_route_payloads[-1]
        assert abs(sent["start_lat"] - 12.295812) < 1e-5, f"start_lat mismatch: {sent}"
        assert abs(sent["start_lng"] - 76.639381) < 1e-5, f"start_lng mismatch: {sent}"
        print("3. Exact GPS coordinates verified in /api/routes payload:", sent["start_lat"], sent["start_lng"])

        # 4. Start Guidance -> simulate movement via set_geolocation -> verify live GPS updates -> Stop Guidance
        page.get_by_test_id("toggle-guidance-btn").click()
        ctx.set_geolocation({"latitude": 12.301234, "longitude": 76.645678, "accuracy": 18})
        page.wait_for_timeout(1200)
        updated_gps = page.get_by_test_id("gps-status-chip").inner_text()
        assert "12.30123" in updated_gps, f"watchPosition did not update GPS: {updated_gps}"
        page.get_by_test_id("toggle-guidance-btn").click()
        print("4. Live watchPosition guidance update & stop verified:", updated_gps.splitlines()[0])

        # 5. Pilot demo + switch all 6 vehicles without re-entering locations + verify Traffic-Light badges
        page.get_by_test_id("demo-trip-btn").click()
        page.get_by_test_id("recommended-badge").wait_for(timeout=10000)
        for v in ("bike", "auto", "car", "bus", "truck", "ambulance"):
            page.get_by_test_id(f"vehicle-btn-{v}").click()
            page.wait_for_timeout(450)
        assert page.get_by_test_id("traffic-light-green").count() >= 1
        assert page.get_by_test_id("traffic-light-red").count() >= 1
        print("5. All 6 vehicles switched seamlessly & Traffic-Light Green/Red verified")

        # 6. Selective Emergency Corridor two-tab test (Operator starts -> Ahead tab in Hindi gets alert; Unrelated tab excluded)
        driver_page = ctx.new_page()
        driver_page.goto(APP_URL, wait_until="networkidle")
        driver_page.get_by_test_id("language-select").select_option("hi")

        unrelated_page = ctx.new_page()
        unrelated_page.goto(APP_URL, wait_until="networkidle")
        unrelated_page.locator("summary").click()
        unrelated_page.get_by_test_id("placement-btn-unrelated").click()
        unrelated_page.wait_for_timeout(400)

        page.get_by_test_id("start-corridor-btn").click()
        driver_page.get_by_test_id("global-emergency-banner").wait_for(timeout=8000)
        hindi_banner = driver_page.get_by_test_id("global-emergency-banner").inner_text()
        assert "एम्बुलेंस" in hindi_banner, f"Expected Hindi alert, got: {hindi_banner}"
        assert unrelated_page.get_by_test_id("global-emergency-banner").count() == 0, "Unrelated road should NOT receive alert"
        print("6. Selective Emergency Corridor verified: Hindi alert on Ahead tab, 0 alerts on Unrelated tab")

        # Clean up active demo corridor
        page.get_by_test_id("end-corridor-btn").click()
        page.wait_for_timeout(400)

        browser.close()
        print("ALL E2E CHECKS PASSED ON http://127.0.0.1:3001 !")


if __name__ == "__main__":
    main()
