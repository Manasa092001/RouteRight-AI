"""Browser verification for Priority 2 & 3: Car, Bus, Truck, Ambulance + Explain Drawer.

Runs Indiranagar -> Ulsoor Lake for Car, Bus, Truck, and Ambulance, asserts
that the recommended route changes by vehicle, checks the "Explain this rating"
drawer with road photo & Gemini reasoning, and saves screenshots to /docs/screenshots/.
"""

from __future__ import annotations

from pathlib import Path
from playwright.sync_api import sync_playwright

APP_URL = "http://127.0.0.1:5173"
OUT_DIR = Path(__file__).resolve().parent.parent / "docs" / "screenshots"
OUT_DIR.mkdir(parents=True, exist_ok=True)


def run_demo_for_vehicle(page, vehicle: str, out_name: str) -> str:
    page.goto(APP_URL, wait_until="networkidle")
    page.get_by_test_id(f"vehicle-btn-{vehicle}").click()
    page.get_by_test_id("demo-trip-btn").click()
    page.get_by_test_id("recommended-badge").wait_for(timeout=10000)
    page.wait_for_timeout(1400)  # let map tiles render

    # Grab the first route card's title (the recommended route)
    top_title = page.locator("article h3").first.inner_text()
    print(f"{vehicle.upper()} recommended -> {top_title}")
    page.screenshot(path=str(OUT_DIR / out_name), full_page=True)
    return top_title


def main() -> None:
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome", headless=True)
        context = browser.new_context(viewport={"width": 430, "height": 932})
        page = context.new_page()

        car_top = run_demo_for_vehicle(page, "car", "car.png")
        bus_top = run_demo_for_vehicle(page, "bus", "bus.png")
        truck_top = run_demo_for_vehicle(page, "truck", "truck.png")
        amb_top = run_demo_for_vehicle(page, "ambulance", "ambulance.png")

        # Verify distinct recommendations!
        assert "5th Cross" in car_top, f"Expected Car via 5th Cross, got {car_top}"
        assert "12th Main" in bus_top, f"Expected Bus via 12th Main, got {bus_top}"
        assert "Old Madras" in truck_top, f"Expected Truck via Old Madras Rd, got {truck_top}"
        assert "Old Madras" in amb_top, f"Expected Ambulance via Old Madras Rd, got {amb_top}"

        # Open "Explain this rating" drawer on the Unsuitable 5th Cross route while on Ambulance
        page.get_by_test_id("explain-btn-route-a-5th-cross").click()
        page.get_by_test_id("explain-drawer").wait_for(timeout=5000)
        page.wait_for_timeout(500)
        page.screenshot(path=str(OUT_DIR / "explain_drawer.png"))
        print("Saved explain_drawer.png")

        browser.close()
        print("ALL PRIORITY 2 & 3 BROWSER TESTS PASSED!")


if __name__ == "__main__":
    main()
