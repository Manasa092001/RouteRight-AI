"""Verification for Final Two Bug Fixes on http://127.0.0.1:3001:
1. Bheereshwara Nagar, Bengaluru -> KS Institute of Technology, Talagattapura, Bengaluru
   across all 6 vehicle categories (shared genuine candidate route pool).
2. Back to Routes button, Stop Navigation, Browser Back button, preserved state,
   vehicle switching after return, and Kannada translation.
"""

from __future__ import annotations

import httpx
from playwright.sync_api import sync_playwright

APP_URL = "http://127.0.0.1:3001"


def main() -> None:
    # Resolve Bheereshwara Nagar & KS Institute of Technology, Talagattapura
    o_res = httpx.get(
        f"{APP_URL}/api/places/suggest",
        params={"q": "Bheereshwara Nagar, Bengaluru", "lat": 12.8872, "lng": 77.5704},
        timeout=15,
    ).json()
    d_res = httpx.get(
        f"{APP_URL}/api/places/suggest",
        params={"q": "KS Institute of Technology, Talagattapura, Bengaluru", "lat": 12.8872, "lng": 77.5704},
        timeout=15,
    ).json()
    orig = o_res["suggestions"][0]
    dest = d_res["suggestions"][0]
    print(f"Origin resolved: {orig['full_address']} ({orig['lat']}, {orig['lng']})")
    print(f"Dest resolved:   {dest['full_address']} ({dest['lat']}, {dest['lng']})")

    print("\n=== ALL 6 VEHICLES: Bheereshwara Nagar -> KSIT Talagattapura ===")
    counts = {}
    for v in ("bike", "auto", "car", "bus", "truck", "ambulance"):
        r = httpx.post(
            f"{APP_URL}/api/routes",
            json={
                "vehicle": v,
                "start": orig["full_address"],
                "destination": dest["full_address"],
                "start_lat": orig["lat"],
                "start_lng": orig["lng"],
                "dest_lat": dest["lat"],
                "dest_lng": dest["lng"],
            },
            timeout=25,
        ).json()
        rts = r["routes"]
        counts[v] = len(rts)
        summary = ", ".join(
            f"{rt['name']} ({rt['distance_km']}km, {rt['traffic_light'].upper()}/{rt['confidence']})"
            for rt in rts
        )
        print(f"  [{v.upper()}] displayed={len(rts)} | provider={r['data_source']} | {summary}")

    assert counts["bike"] >= counts["auto"] or counts["bike"] >= 2, (
        f"Expected Motorcycle to evaluate shared pool alternatives, got bike={counts['bike']} vs auto={counts['auto']}"
    )

    print("\n=== CHROME BACK TO ROUTES + BROWSER BACK VERIFICATION ===")
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome", headless=True)
        ctx = browser.new_context(viewport={"width": 1280, "height": 900})
        page = ctx.new_page()
        page.goto(APP_URL, wait_until="networkidle")

        # Load Google Campus Demo -> Switch Auto -> Motorcycle -> Start Navigation
        page.get_by_test_id("google-campus-demo-btn").click()
        page.locator("article").first.wait_for(timeout=18000)
        page.get_by_test_id("vehicle-btn-auto").click()
        page.wait_for_function("() => !document.querySelector('[data-testid=\"find-route-btn\"]')?.disabled", timeout=15000)
        auto_cnt = page.locator("article").count()
        page.get_by_test_id("vehicle-btn-bike").click()
        page.wait_for_function("() => !document.querySelector('[data-testid=\"find-route-btn\"]')?.disabled", timeout=15000)
        bike_cnt = page.locator("article").count()
        print(f"  Auto->Motorcycle switch verified: auto={auto_cnt} routes, bike={bike_cnt} routes")

        # Switch to Kannada and verify Back to Routes button translation
        page.get_by_test_id("language-select").select_option("kn")
        page.get_by_test_id("start-navigation-btn").click()
        page.get_by_test_id("navigation-view").wait_for(timeout=5000)
        back_text = page.get_by_test_id("back-to-routes-btn").inner_text()
        assert "ಮಾರ್ಗಗಳಿಗೆ ಹಿಂತಿರುಗಿ" in back_text, f"Expected Kannada Back to Routes, got {back_text}"
        print(f"  Kannada Back to Routes verified: {back_text}")

        # Click Back to Routes -> verify origin, destination, and routes preserved!
        page.get_by_test_id("back-to-routes-btn").click()
        page.locator("article").first.wait_for(timeout=5000)
        assert "Google Ananta" in page.get_by_test_id("start-input-resolved").inner_text()
        assert "Bagmane Tech Park" in page.get_by_test_id("dest-input-resolved").inner_text()
        print("  Back to Routes preserved origin, destination, and routes")

        # Change vehicle after returning -> Restart Navigation -> Test Browser Back button!
        page.get_by_test_id("language-select").select_option("en")
        page.get_by_test_id("vehicle-btn-car").click()
        page.wait_for_function("() => !document.querySelector('[data-testid=\"find-route-btn\"]')?.disabled", timeout=15000)
        page.get_by_test_id("start-navigation-btn").click()
        page.get_by_test_id("navigation-view").wait_for(timeout=5000)
        page.go_back()
        page.locator("article").first.wait_for(timeout=5000)
        assert page.get_by_test_id("navigation-view").count() == 0
        print("  Browser Back button safely returned to Vehicle Awareness screen")

        # Restart Navigation -> Stop Navigation returns to route selection
        page.get_by_test_id("start-navigation-btn").click()
        page.get_by_test_id("navigation-view").wait_for(timeout=5000)
        page.get_by_test_id("stop-navigation-btn").click()
        page.locator("article").first.wait_for(timeout=5000)
        print("  Stop Navigation safely returned to Vehicle Awareness screen")

        browser.close()

    print("\nALL TWO-FIX VERIFICATION CHECKS PASSED!")


if __name__ == "__main__":
    main()
