"""
Capture 6 crisp Full HD (1920x1080) PNG screenshots from the live RouteRight AI
application at http://127.0.0.1:3001 for the Kaggle Media Gallery.

Output directory: C:\\Users\\manas\\Downloads\\RouteRight_AI_Kaggle_Images\\
  01_Vehicle_Awareness.png
  02_Route_Comparison.png
  03_Gemini_Road_Intelligence.png
  04_Intelligent_Navigation.png
  05_Smart_Emergency_Corridor.png
  06_Multilingual_Accessibility.png
"""
import time
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright, Page

ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = Path(r"C:\Users\manas\Downloads\RouteRight_AI_Kaggle_Images")
OUT_DIR.mkdir(parents=True, exist_ok=True)
PUB_NARROW = ROOT / "data" / "real_roads" / "public" / "05_extremely_narrow_passage.jpg"
BASE_URL = "http://127.0.0.1:3001"


def wait_routes_loaded(page: Page, max_wait: float = 14.0) -> None:
    t0 = time.time()
    while time.time() - t0 < max_wait:
        loading = (
            page.locator("text=Finding routes").count() > 0
            or page.locator("text=Evaluating").count() > 0
        )
        has_start = page.locator("button:has-text('Start Navigation')").count() > 0
        if has_start and not loading:
            time.sleep(1.2)
            return
        time.sleep(0.3)
    time.sleep(1.0)


def load_campus_demo(page: Page) -> None:
    page.goto(BASE_URL, wait_until="networkidle")
    time.sleep(1.0)
    demo_btn = page.locator("button:has-text('Try Google Campus Demo')").first
    if demo_btn.count() > 0:
        demo_btn.click()
        wait_routes_loaded(page)


def save_shot(page: Page, filename: str) -> None:
    out = OUT_DIR / filename
    page.screenshot(path=str(out), full_page=False)
    with Image.open(out) as im:
        w, h = im.size
    size_kb = out.stat().st_size / 1024
    print(f"[saved] {filename}: {w}x{h}, {size_kb:.1f} KB")


def main() -> None:
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, channel="chrome")
        context = browser.new_context(viewport={"width": 1920, "height": 1080})
        page = context.new_page()
        page.set_default_timeout(20000)

        try:
            # 1. Vehicle Awareness — Google Ananta to Google Bagmane Tech Park (Car/SUV + 6 vehicles + alternatives)
            load_campus_demo(page)
            page.locator("button:has-text('Car')").first.click()
            wait_routes_loaded(page)
            page.evaluate("window.scrollTo(0, 0)")
            time.sleep(1.2)
            save_shot(page, "01_Vehicle_Awareness.png")

            # 2. Route Comparison — Truck selected showing green/orange/red vehicle-specific suitability
            page.locator("button:has-text('Truck')").first.click()
            wait_routes_loaded(page)
            page.evaluate("window.scrollTo(0, 0)")
            time.sleep(1.2)
            save_shot(page, "02_Route_Comparison.png")

            # 3. Gemini Road Intelligence — Real privacy-masked narrow road photo uploaded + live Gemini analysis
            page.locator("button:has-text('Road Scan')").first.click()
            time.sleep(0.8)
            file_input = page.locator("[data-testid='road-photo-modal'] input[type='file']").first
            file_input.set_input_files(str(PUB_NARROW))
            t0 = time.time()
            while time.time() - t0 < 30.0:
                if (
                    page.locator("[data-testid='road-photo-modal'] :text-matches('Suitable|Risky|Unsuitable|Uncertain')").count() > 0
                    and page.locator("text=Analyzing").count() == 0
                ):
                    break
                time.sleep(0.4)
            time.sleep(1.5)
            save_shot(page, "03_Gemini_Road_Intelligence.png")
            # Close modal cleanly
            page.keyboard.press("Escape")
            time.sleep(0.6)
            if page.locator("[data-testid='road-photo-modal']").count() > 0:
                page.locator("[data-testid='road-photo-modal'] button").first.click()
                time.sleep(0.5)

            # 4. Intelligent Navigation — Active NavigationView with moving vehicle, street-level map, turn card & ETA
            load_campus_demo(page)
            page.locator("button:has-text('Car')").first.click()
            wait_routes_loaded(page)
            page.locator("button:has-text('Start Navigation')").first.click()
            time.sleep(0.8)
            proceed = page.locator(
                "button:has-text('Continue anyway'), button:has-text('Proceed'), button:has-text('Start anyway')"
            ).first
            if proceed.count() > 0 and proceed.is_visible():
                proceed.click()
                time.sleep(0.8)
            sim_btn = page.locator("button:has-text('Simulate')").first
            if sim_btn.count() > 0 and sim_btn.is_visible():
                sim_btn.click()
                time.sleep(4.2)  # Mid-route street-level shot with moving vehicle & live ETA
            save_shot(page, "04_Intelligent_Navigation.png")

            # 5. Smart Emergency Corridor — Ambulance demo active, moving ambulance, targeted alert banner
            load_campus_demo(page)
            page.locator("button:has-text('Ambulance')").first.click()
            wait_routes_loaded(page)
            panel = page.locator("[data-testid='emergency-corridor-panel']").first
            panel.scroll_into_view_if_needed()
            time.sleep(0.6)
            panel.locator("[data-testid='start-corridor-btn']").first.click()
            time.sleep(1.5)
            # Advance ambulance to ~35% so moving ambulance + active banner + driver targeting are clearly shown
            slider = panel.locator("[data-testid='corridor-progress-slider']").first
            if slider.count() > 0:
                slider.fill("35")
                slider.dispatch_event("change")
            time.sleep(1.4)
            page.evaluate("window.scrollTo(0, 0)")
            time.sleep(1.2)
            save_shot(page, "05_Smart_Emergency_Corridor.png")

            # End demo corridor cleanly before Screenshot 6 so Kannada UI is clean & uncluttered
            panel.scroll_into_view_if_needed()
            end_btn = panel.locator("[data-testid='end-corridor-btn']").first
            if end_btn.count() > 0 and end_btn.is_visible():
                end_btn.click()
                time.sleep(0.8)

            # 6. Multilingual Accessibility — Complete application interface in Kannada
            load_campus_demo(page)
            header_select = page.locator("header select").first
            header_select.select_option("kn")
            time.sleep(1.5)
            page.evaluate("window.scrollTo(0, 0)")
            time.sleep(1.0)
            save_shot(page, "06_Multilingual_Accessibility.png")

        finally:
            context.close()
            browser.close()

    print("\nAll 6 Full HD Kaggle Media Gallery screenshots captured successfully!")


if __name__ == "__main__":
    main()
