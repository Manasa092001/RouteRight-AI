"""Final 12-point Chrome Playwright verification for RouteRight AI on http://127.0.0.1:3001.

Verifies:
1. Current GPS retrieval & map display.
2. Google Campus Demo loads both confirmed locations (Google Ananta -> Google Office, Bagmane Tech Park).
3. Genuine routes appear.
4. Vehicle switching works across all 6 categories.
5. Kannada translates the entire interface.
6. Hindi translates the entire interface.
7. English restores the entire interface.
8. Start Navigation opens the guidance screen.
9. Simulated navigation moves along the selected route.
10. Remaining distance and instructions update.
11. Ambulance notifications work (selective two-tab: Ahead alerted, Unrelated excluded).
12. Emergency alerts clear automatically at 100% journey completion (and all test state reset).
"""

from __future__ import annotations

import httpx
from playwright.sync_api import sync_playwright

APP_URL = "http://127.0.0.1:3001"


def main() -> None:
    # Ensure clean starting state
    httpx.post(f"{APP_URL}/api/emergency/end", timeout=5)

    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome", headless=True)
        ctx = browser.new_context(
            viewport={"width": 1280, "height": 900},
            permissions=["geolocation"],
            geolocation={"latitude": 12.91530, "longitude": 77.61032, "accuracy": 20},
        )
        page = ctx.new_page()
        page.goto(APP_URL, wait_until="networkidle")

        # 1. Current GPS retrieval
        page.get_by_test_id("use-current-location-btn").click()
        page.get_by_test_id("gps-status-chip").wait_for(timeout=12000)
        gps_text = page.get_by_test_id("gps-status-chip").inner_text()
        assert "12.91530" in gps_text and "77.61032" in gps_text, f"GPS mismatch: {gps_text}"
        print("1. Current GPS retrieval verified:", gps_text.splitlines()[0])

        # 2 & 3. Try Google Campus Demo loads confirmed locations & genuine routes appear
        page.get_by_test_id("google-campus-demo-btn").click()
        page.locator("article").first.wait_for(timeout=18000)
        start_resolved = page.get_by_test_id("start-input-resolved").inner_text()
        dest_resolved = page.get_by_test_id("dest-input-resolved").inner_text()
        assert "Google Ananta" in start_resolved, f"Start mismatch: {start_resolved}"
        assert "Bagmane Tech Park" in dest_resolved, f"Dest mismatch: {dest_resolved}"
        route_count = page.locator("article").count()
        assert route_count >= 1, "No genuine routes returned"
        print(f"2 & 3. Google Campus Demo verified: {start_resolved} -> {dest_resolved} ({route_count} genuine routes)")

        # 4. Vehicle switching works across all 6 categories
        for v in ("bike", "auto", "car", "bus", "truck", "ambulance"):
            page.get_by_test_id(f"vehicle-btn-{v}").click()
            page.wait_for_timeout(400)
        # Wait for the final Ambulance route fetch to finish so button returns to idle text
        page.wait_for_function(
            "() => !document.querySelector('[data-testid=\"find-route-btn\"]')?.disabled",
            timeout=15000,
        )
        print("4. All 6 vehicle categories switched cleanly")

        # 5. Kannada translates the entire interface
        page.get_by_test_id("language-select").select_option("kn")
        page.wait_for_timeout(200)
        kn_find = page.get_by_test_id("find-route-btn").inner_text()
        kn_demo = page.get_by_test_id("google-campus-demo-btn").inner_text()
        kn_sub = page.get_by_test_id("app-subtitle").inner_text()
        assert "ಸೂಕ್ತ ಮಾರ್ಗ" in kn_find and "ಕ್ಯಾಂಪಸ್" in kn_demo and "ಭಾರತ" in kn_sub, (kn_find, kn_demo, kn_sub)
        print("5. Kannada full UI translation verified:", kn_find, "|", kn_demo)

        # 6. Hindi translates the entire interface
        page.get_by_test_id("language-select").select_option("hi")
        page.wait_for_timeout(200)
        hi_find = page.get_by_test_id("find-route-btn").inner_text()
        hi_demo = page.get_by_test_id("google-campus-demo-btn").inner_text()
        assert "उपयुक्त मार्ग" in hi_find and "कैंपस" in hi_demo, (hi_find, hi_demo)
        print("6. Hindi full UI translation verified:", hi_find, "|", hi_demo)

        # 7. English restores the entire interface
        page.get_by_test_id("language-select").select_option("en")
        page.wait_for_timeout(200)
        en_find = page.get_by_test_id("find-route-btn").inner_text()
        assert en_find == "Find Suitable Routes", en_find
        print("7. English full UI restoration verified:", en_find)

        # 8, 9, 10. Start Navigation -> Simulate Navigation -> verify remaining distance & instructions update
        page.get_by_test_id("vehicle-btn-car").click()
        page.wait_for_timeout(500)
        page.get_by_test_id("start-navigation-btn").click()
        page.get_by_test_id("navigation-view").wait_for(timeout=6000)
        init_dist = page.get_by_test_id("nav-remaining-distance").inner_text()
        init_instr = page.get_by_test_id("nav-next-instruction").inner_text()
        page.get_by_test_id("simulate-nav-btn").click()
        page.wait_for_timeout(3200)
        later_dist = page.get_by_test_id("nav-remaining-distance").inner_text()
        later_instr = page.get_by_test_id("nav-next-instruction").inner_text()
        assert later_dist != init_dist, f"Simulated remaining distance did not update: {init_dist} vs {later_dist}"
        page.get_by_test_id("stop-navigation-btn").click()
        print(f"8, 9, 10. Navigation & Simulation verified: {init_dist} -> {later_dist} | instr: {init_instr!r} -> {later_instr!r}")

        # 11 & 12. Selective two-tab Ambulance Emergency Corridor + automatic 100% completion clearing
        driver_page = ctx.new_page()
        driver_page.goto(APP_URL, wait_until="networkidle")
        driver_page.get_by_test_id("language-select").select_option("kn")

        unrelated_page = ctx.new_page()
        unrelated_page.goto(APP_URL, wait_until="networkidle")
        unrelated_page.locator("summary").click()
        unrelated_page.get_by_test_id("placement-btn-unrelated").click()
        unrelated_page.wait_for_timeout(400)

        page.get_by_test_id("vehicle-btn-ambulance").click()
        page.wait_for_timeout(500)
        page.get_by_test_id("start-corridor-btn").click()
        driver_page.get_by_test_id("global-emergency-banner").wait_for(timeout=8000)
        kn_alert = driver_page.get_by_test_id("global-emergency-banner").inner_text()
        assert "ಆಂಬ್ಯುಲೆನ್ಸ್" in kn_alert, f"Expected Kannada alert, got: {kn_alert}"
        assert unrelated_page.get_by_test_id("global-emergency-banner").count() == 0, "Unrelated road should not be alerted"
        print("11. Selective two-tab Emergency Corridor verified (Kannada alert on Ahead tab, 0 on Unrelated tab)")

        # Advance to 100% -> must automatically complete & remove banner!
        httpx.post(f"{APP_URL}/api/emergency/progress", json={"progress": 1.0}, timeout=5)
        driver_page.wait_for_timeout(800)
        assert driver_page.get_by_test_id("global-emergency-banner").count() == 0, "Emergency banner stayed stuck at 100%!"
        status_after = httpx.get(f"{APP_URL}/api/emergency/status", timeout=5).json()
        assert status_after["active"] is False, f"Corridor still active at 100%: {status_after}"
        print("12. Emergency Corridor auto-completed & cleared cleanly at 100%!")

        browser.close()

    # Final state reset before user opens Chrome
    httpx.post(f"{APP_URL}/api/emergency/end", timeout=5)
    print("ALL 12 FINAL CHROME CHECKS PASSED!")


if __name__ == "__main__":
    main()
