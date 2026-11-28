"""
Record real, live 1920x1080 screen captures of RouteRight AI at http://127.0.0.1:3001
using Playwright with smooth animated cursor movements for hackathon presentation.

Scenes recorded:
- scene2_vehicle_aware.webm   : Google Ananta -> Bagmane Tech Park across Motorcycle, Car, Truck, Ambulance
- scene3_navigation.webm      : Active Google Maps-style NavigationView with moving vehicle & arrival
- scene4_gemini_road_scan.webm: Live Road Scan modal with authorized Bengaluru road photo & real Gemini analysis
- scene5_emergency_corridor.webm : Smart Emergency Corridor demo with moving ambulance & all 4 alert stages
- scene6_multilingual.webm    : Switching English, Kannada, Hindi emergency voice alerts in the real UI
"""
import shutil
import time
from pathlib import Path
from playwright.sync_api import sync_playwright, Page

ROOT = Path(__file__).resolve().parents[2]
REC_DIR = ROOT / "submission_video" / "recordings"
REC_DIR.mkdir(parents=True, exist_ok=True)
BASE_URL = "http://127.0.0.1:3001"


CURSOR_JS = """
() => {
  if (document.getElementById('demo-cursor')) return;
  const c = document.createElement('div');
  c.id = 'demo-cursor';
  c.style.cssText = `
    position: fixed;
    top: 0; left: 0;
    width: 26px; height: 26px;
    border-radius: 50%;
    background: rgba(37, 99, 235, 0.28);
    border: 3px solid #2563eb;
    box-shadow: 0 0 0 2px rgba(255,255,255,0.9), 0 4px 12px rgba(0,0,0,0.25);
    pointer-events: none;
    z-index: 999999;
    transform: translate(-50%, -50%) translate(960px, 540px);
    transition: transform 0.35s cubic-bezier(0.22, 1, 0.36, 1), background 0.15s ease;
  `;
  document.body.appendChild(c);
  window.__moveDemoCursor = (x, y, click = false) => {
    c.style.transform = `translate(-50%, -50%) translate(${x}px, ${y}px) scale(${click ? 0.78 : 1})`;
    if (click) {
      c.style.background = 'rgba(37, 99, 235, 0.65)';
      setTimeout(() => {
        c.style.transform = `translate(-50%, -50%) translate(${x}px, ${y}px) scale(1)`;
        c.style.background = 'rgba(37, 99, 235, 0.28)';
      }, 180);
    }
  };
}
"""


def inject_cursor(page: Page) -> None:
    page.evaluate(CURSOR_JS)


def smooth_click(page: Page, locator, pause_before: float = 0.45, pause_after: float = 0.8) -> bool:
    try:
        locator.wait_for(state="visible", timeout=8000)
        locator.scroll_into_view_if_needed(timeout=4000)
        box = locator.bounding_box()
        if box:
            x = box["x"] + box["width"] / 2
            y = box["y"] + box["height"] / 2
            page.evaluate(f"window.__moveDemoCursor && window.__moveDemoCursor({x:.1f}, {y:.1f}, false)")
            time.sleep(pause_before)
            page.evaluate(f"window.__moveDemoCursor && window.__moveDemoCursor({x:.1f}, {y:.1f}, true)")
            time.sleep(0.12)
        locator.click()
        time.sleep(pause_after)
        return True
    except Exception as exc:
        print(f"  [warn] smooth_click failed: {exc}")
        return False


def wait_routes_loaded(page: Page, max_wait: float = 14.0) -> None:
    t0 = time.time()
    while time.time() - t0 < max_wait:
        # Check if any Start Navigation button or route card is visible and spinner is gone
        loading = page.locator("text=Finding routes").count() > 0 or page.locator("text=Evaluating").count() > 0
        has_start = page.locator("button:has-text('Start Navigation')").count() > 0
        if has_start and not loading:
            time.sleep(1.2)
            return
        time.sleep(0.35)
    time.sleep(1.0)


def record_clip(browser, name: str, fn) -> Path:
    tmp_dir = REC_DIR / f"_tmp_{name}"
    if tmp_dir.exists():
        shutil.rmtree(tmp_dir)
    tmp_dir.mkdir(parents=True, exist_ok=True)

    context = browser.new_context(
        viewport={"width": 1920, "height": 1080},
        record_video_dir=str(tmp_dir),
        record_video_size={"width": 1920, "height": 1080},
    )
    page = context.new_page()
    page.set_default_timeout(15000)
    print(f"\n=== Recording {name} ===")
    try:
        fn(page)
    finally:
        video = page.video
        context.close()
        raw_path = Path(video.path())
        final_path = REC_DIR / f"{name}.webm"
        if final_path.exists():
            final_path.unlink()
        shutil.move(str(raw_path), str(final_path))
        shutil.rmtree(tmp_dir, ignore_errors=True)
        print(f"Saved {final_path} ({final_path.stat().st_size // 1024} KB)")
    return final_path


def load_campus_demo(page: Page) -> None:
    page.goto(BASE_URL, wait_until="networkidle")
    time.sleep(1.2)
    inject_cursor(page)
    # Click "Try Google Campus Demo"
    demo_btn = page.locator("button:has-text('Try Google Campus Demo')").first
    if demo_btn.count() > 0:
        smooth_click(page, demo_btn, pause_before=0.5, pause_after=0.6)
        wait_routes_loaded(page)
    else:
        print("  [warn] Try Google Campus Demo button not found")


def scene2_vehicle_aware(page: Page) -> None:
    load_campus_demo(page)
    # Capture crisp hero screenshot for thumbnail while Car/SUV Google Campus demo is visible
    page.screenshot(path=str(REC_DIR / "hero_app_capture.png"))

    # 1. Motorcycle
    smooth_click(page, page.locator("button:has-text('Motorcycle')").first, pause_before=0.5, pause_after=0.4)
    wait_routes_loaded(page)
    time.sleep(4.2)

    # 2. Car / SUV
    smooth_click(page, page.locator("button:has-text('Car')").first, pause_before=0.5, pause_after=0.4)
    wait_routes_loaded(page)
    time.sleep(4.2)

    # 3. Truck
    smooth_click(page, page.locator("button:has-text('Truck')").first, pause_before=0.5, pause_after=0.4)
    wait_routes_loaded(page)
    time.sleep(4.5)

    # 4. Ambulance
    smooth_click(page, page.locator("button:has-text('Ambulance')").first, pause_before=0.5, pause_after=0.4)
    wait_routes_loaded(page)
    time.sleep(4.8)


def scene3_navigation(page: Page) -> None:
    load_campus_demo(page)
    # Use Car/SUV (or Motorcycle) and start navigation
    smooth_click(page, page.locator("button:has-text('Car')").first, pause_before=0.4, pause_after=0.3)
    wait_routes_loaded(page)

    start_btn = page.locator("button:has-text('Start Navigation')").first
    smooth_click(page, start_btn, pause_before=0.5, pause_after=0.8)

    # If Orange caution modal appears, click Continue / Proceed
    proceed = page.locator("button:has-text('Continue anyway'), button:has-text('Proceed'), button:has-text('Start anyway')").first
    if proceed.count() > 0 and proceed.is_visible():
        smooth_click(page, proceed, pause_before=0.4, pause_after=0.8)

    time.sleep(2.0)
    inject_cursor(page)

    # Click Simulate button inside NavigationView so vehicle smoothly glides along street-level map
    sim_btn = page.locator("button:has-text('Simulate')").first
    if sim_btn.count() > 0 and sim_btn.is_visible():
        smooth_click(page, sim_btn, pause_before=0.5, pause_after=0.5)

    # Let navigation run until arrival screen appears (up to 24s)
    t0 = time.time()
    arrived = False
    while time.time() - t0 < 23.0:
        if page.locator("text=Arrived").count() > 0 or page.locator("text=You have arrived").count() > 0:
            arrived = True
            time.sleep(3.2)
            break
        time.sleep(0.5)
    if not arrived:
        time.sleep(2.0)


def scene4_gemini_road_scan(page: Page) -> None:
    load_campus_demo(page)
    time.sleep(1.2)
    # Click "Road Scan" button in top header
    scan_btn = page.locator("button:has-text('Road Scan')").first
    smooth_click(page, scan_btn, pause_before=0.6, pause_after=1.0)

    # Click authorized Bengaluru sample road photo: "Narrow lane (5th Cross)"
    sample1 = page.locator("button:has-text('Narrow lane')").first
    smooth_click(page, sample1, pause_before=0.6, pause_after=0.6)

    # Wait for real Gemini analysis to finish
    t0 = time.time()
    while time.time() - t0 < 20.0:
        if page.locator("text=Gemini").count() > 1 or page.locator("text=Suitable").count() > 0 or page.locator("text=Unsuitable").count() > 0:
            # Wait for loading spinner to vanish
            if page.locator("text=Analyzing").count() == 0:
                break
        time.sleep(0.4)
    time.sleep(4.5)

    # Smoothly scroll inside the modal to reveal vehicle suitability & honest uncertainty badges
    modal = page.locator("[data-testid='road-photo-modal'] > div").first
    if modal.count() > 0:
        modal.evaluate("el => el.scrollTo({ top: 280, behavior: 'smooth' })")
        time.sleep(4.0)
        modal.evaluate("el => el.scrollTo({ top: 520, behavior: 'smooth' })")
        time.sleep(4.0)
        modal.evaluate("el => el.scrollTo({ top: 0, behavior: 'smooth' })")
        time.sleep(1.5)

    # Also analyze second authorized Bengaluru road photo: "Parked street (12th Main)"
    sample2 = page.locator("button:has-text('Parked street')").first
    if sample2.count() > 0:
        smooth_click(page, sample2, pause_before=0.5, pause_after=0.6)
        t0 = time.time()
        while time.time() - t0 < 15.0:
            if page.locator("text=Analyzing").count() == 0:
                break
            time.sleep(0.4)
        time.sleep(4.5)
        if modal.count() > 0:
            modal.evaluate("el => el.scrollTo({ top: 320, behavior: 'smooth' })")
            time.sleep(3.5)


def scene5_emergency_corridor(page: Page) -> None:
    load_campus_demo(page)
    # Select Ambulance vehicle category
    smooth_click(page, page.locator("button:has-text('Ambulance')").first, pause_before=0.5, pause_after=0.5)
    wait_routes_loaded(page)

    panel = page.locator("[data-testid='emergency-corridor-panel']").first
    panel.scroll_into_view_if_needed()
    time.sleep(1.2)

    # Click Start Ambulance Demo using exact data-testid
    start_demo = panel.locator("[data-testid='start-corridor-btn']").first
    smooth_click(page, start_demo, pause_before=0.6, pause_after=1.8)

    # Show Advance Warning stage clearly (scroll to top briefly to show GlobalEmergencyBanner + map)
    page.evaluate("window.scrollTo({ top: 0, behavior: 'smooth' })")
    time.sleep(3.5)

    # Scroll back to panel and start Auto-Move using exact data-testid
    panel.scroll_into_view_if_needed()
    time.sleep(0.8)
    auto_btn = panel.locator("[data-testid='automove-corridor-btn']").first
    if auto_btn.count() > 0 and auto_btn.is_visible():
        smooth_click(page, auto_btn, pause_before=0.5, pause_after=0.6)
        page.evaluate("window.scrollTo({ top: 0, behavior: 'smooth' })")
        # Watch moving ambulance on map + banner cycling: Advance Warning -> Proximity Alert -> Passed -> Cleared
        time.sleep(15.5)
    else:
        slider = panel.locator("[data-testid='corridor-progress-slider']").first
        for val in ["25", "55", "85", "100"]:
            if slider.count() > 0:
                slider.fill(val)
                slider.dispatch_event("change")
            time.sleep(3.5)

    time.sleep(2.5)


def scene6_multilingual(page: Page) -> None:
    load_campus_demo(page)
    smooth_click(page, page.locator("button:has-text('Ambulance')").first, pause_before=0.4, pause_after=0.4)
    wait_routes_loaded(page)

    panel = page.locator("[data-testid='emergency-corridor-panel']").first
    panel.scroll_into_view_if_needed()
    time.sleep(1.0)

    # Find emergency announcement language select inside panel
    lang_select = panel.locator("select").first
    preview_btn = panel.locator("button:has-text('Preview')").first

    # Cycle English -> Kannada -> Hindi cleanly
    for code, hold in [("en", 5.0), ("kn", 5.0), ("hi", 5.0)]:
        if lang_select.count() > 0:
            box = lang_select.bounding_box()
            if box:
                page.evaluate(f"window.__moveDemoCursor && window.__moveDemoCursor({box['x']+box['width']/2:.1f}, {box['y']+box['height']/2:.1f}, true)")
            lang_select.select_option(code)
            time.sleep(0.7)
        if preview_btn.count() > 0:
            smooth_click(page, preview_btn, pause_before=0.4, pause_after=hold)
        else:
            time.sleep(hold)


def main() -> None:
    import sys
    only = None
    if "--only" in sys.argv:
        idx = sys.argv.index("--only")
        if idx + 1 < len(sys.argv):
            only = sys.argv[idx + 1]

    all_scenes = [
        ("scene2_vehicle_aware", scene2_vehicle_aware),
        ("scene3_navigation", scene3_navigation),
        ("scene4_gemini_road_scan", scene4_gemini_road_scan),
        ("scene5_emergency_corridor", scene5_emergency_corridor),
        ("scene6_multilingual", scene6_multilingual),
    ]
    to_run = [s for s in all_scenes if (only is None or only in s[0])]

    with sync_playwright() as p:
        browser = None
        for ch in ("chrome", "msedge", None):
            try:
                browser = p.chromium.launch(headless=True, **({"channel": ch} if ch else {}))
                print(f"Launched Playwright browser (channel={ch or 'bundled'})")
                break
            except Exception as exc:
                print(f"Channel {ch} unavailable: {exc}")
        if browser is None:
            raise RuntimeError("No Chromium/Chrome/Edge browser available for Playwright.")
        try:
            for name, fn in to_run:
                record_clip(browser, name, fn)
        finally:
            browser.close()
    print(f"\nCompleted {len(to_run)} live application screen recording(s)!")


if __name__ == "__main__":
    main()
