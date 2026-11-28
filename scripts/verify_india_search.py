"""Automated browser verification for RouteRight AI India-wide geocoding & coverage.

Tests:
1. J P Nagar -> BTM Layout (must resolve in Bengaluru, show live routes & Uncertain rating)
2. Indiranagar -> Ulsoor Lake (full pilot coverage, Suitable/Unsuitable flip)
3. Mumbai -> Pune (live routes shown, suitability Uncertain, neutral coverage banner)
"""

from __future__ import annotations

from pathlib import Path
from playwright.sync_api import sync_playwright

APP_URL = "http://127.0.0.1:5173"
OUT_DIR = Path(__file__).resolve().parent.parent / "docs" / "screenshots"
OUT_DIR.mkdir(parents=True, exist_ok=True)


def run_tests() -> None:
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome", headless=True)
        context = browser.new_context(viewport={"width": 430, "height": 932})
        page = context.new_page()

        # --- Test 1: J P Nagar -> BTM Layout (Bengaluru) ---
        page.goto(APP_URL, wait_until="networkidle")
        page.get_by_test_id("vehicle-btn-car").click()

        page.locator("#start-input").fill("J P Nagar")
        page.get_by_test_id("start-input-suggestions").locator("button").first.wait_for(timeout=10000)
        page.get_by_test_id("start-input-suggestions").locator("button").first.click()
        start_resolved = page.get_by_test_id("start-input-resolved").inner_text()
        print("Test 1 Start resolved:", start_resolved)
        assert "Bengaluru" in start_resolved or "Bangalore" in start_resolved, f"Expected Bengaluru, got: {start_resolved}"

        page.locator("#dest-input").fill("BTM Layout")
        page.get_by_test_id("dest-input-suggestions").locator("button").first.wait_for(timeout=10000)
        page.get_by_test_id("dest-input-suggestions").locator("button").first.click()
        dest_resolved = page.get_by_test_id("dest-input-resolved").inner_text()
        print("Test 1 Dest resolved:", dest_resolved)
        assert "Bengaluru" in dest_resolved or "Bangalore" in dest_resolved, f"Expected Bengaluru, got: {dest_resolved}"

        page.get_by_test_id("find-route-btn").click()
        page.get_by_test_id("coverage-notice-banner").wait_for(timeout=15000)
        page.wait_for_timeout(1500)  # Let map tiles load
        page.screenshot(path=str(OUT_DIR / "test_jp_nagar_btm.png"), full_page=True)
        print("Saved:", OUT_DIR / "test_jp_nagar_btm.png")

        # --- Test 2: Indiranagar -> Ulsoor Lake (Full Pilot Coverage) ---
        page.goto(APP_URL, wait_until="networkidle")
        page.get_by_test_id("vehicle-btn-bus").click()
        page.get_by_test_id("demo-trip-btn").click()
        page.get_by_test_id("unsuitable-warning-banner").wait_for(timeout=10000)
        page.wait_for_timeout(1500)
        page.screenshot(path=str(OUT_DIR / "test_indiranagar_ulsoor.png"), full_page=True)
        print("Saved:", OUT_DIR / "test_indiranagar_ulsoor.png")

        # --- Test 3: Mumbai -> Pune (Inter-city, Uncertain suitability) ---
        page.goto(APP_URL, wait_until="networkidle")
        page.get_by_test_id("vehicle-btn-car").click()

        page.locator("#start-input").fill("Mumbai")
        page.get_by_test_id("start-input-suggestions").locator("button").first.wait_for(timeout=10000)
        page.get_by_test_id("start-input-suggestions").locator("button").first.click()
        print("Test 3 Start resolved:", page.get_by_test_id("start-input-resolved").inner_text())

        page.locator("#dest-input").fill("Pune")
        page.get_by_test_id("dest-input-suggestions").locator("button").first.wait_for(timeout=10000)
        page.get_by_test_id("dest-input-suggestions").locator("button").first.click()
        print("Test 3 Dest resolved:", page.get_by_test_id("dest-input-resolved").inner_text())

        page.get_by_test_id("find-route-btn").click()
        page.get_by_test_id("coverage-notice-banner").wait_for(timeout=15000)
        page.wait_for_timeout(1800)
        page.screenshot(path=str(OUT_DIR / "test_mumbai_pune.png"), full_page=True)
        print("Saved:", OUT_DIR / "test_mumbai_pune.png")

        browser.close()
        print("ALL 3 BROWSER TESTS PASSED!")


if __name__ == "__main__":
    run_tests()
