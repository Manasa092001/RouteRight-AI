"""
Record the 2 updated V2 live application scenes at 1920x1080 via Playwright:
1. v2_scene3_real_road_scan.webm :
   Uploads the REAL privacy-safe Bengaluru road photographs directly into Road Scan
   (input[type='file']) and displays the live Gemini 4 Neon + Gemini Decision 1
   comparison between:
   - Primary Example 1: Wider Residential Road (02_wider_residential_parked_cars.jpg)
   - Primary Example 2: Extremely Narrow Passage (05_extremely_narrow_passage.jpg)
2. v2_scene5_targeted_corridor.webm :
   Demonstrates the Smart Emergency Corridor simulation clearly distinguishing
   relevant drivers on the ambulance's affected route vs unaffected drivers on
   unrelated roads, stepping through all 4 stages (Advance Warning, Proximity Alert,
   Ambulance Passed, Corridor Cleared).
"""
import shutil
import time
from pathlib import Path
from playwright.sync_api import sync_playwright, Page

ROOT = Path(__file__).resolve().parents[2]
REC_DIR = ROOT / "submission_video" / "recordings"
PUB_ROADS = ROOT / "data" / "real_roads" / "public"
BASE_URL = "http://127.0.0.1:3001"

CURSOR_JS = """
() => {
  if (document.getElementById('demo-cursor')) return;
  const c = document.createElement('div');
  c.id = 'demo-cursor';
  c.style.cssText = `
    position: fixed; top: 0; left: 0; width: 26px; height: 26px;
    border-radius: 50%; background: rgba(37, 99, 235, 0.28);
    border: 3px solid #2563eb; box-shadow: 0 0 0 2px rgba(255,255,255,0.9), 0 4px 12px rgba(0,0,0,0.25);
    pointer-events: none; z-index: 999999;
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


def wait_routes_loaded(page: Page, max_wait: float = 12.0) -> None:
    t0 = time.time()
    while time.time() - t0 < max_wait:
        loading = page.locator("text=Finding routes").count() > 0 or page.locator("text=Evaluating").count() > 0
        has_start = page.locator("button:has-text('Start Navigation')").count() > 0
        if has_start and not loading:
            time.sleep(1.0)
            return
        time.sleep(0.3)
    time.sleep(0.8)


def load_campus_demo(page: Page) -> None:
    page.goto(BASE_URL, wait_until="networkidle")
    time.sleep(1.0)
    page.evaluate(CURSOR_JS)
    demo_btn = page.locator("button:has-text('Try Google Campus Demo')").first
    if demo_btn.count() > 0:
        smooth_click(page, demo_btn, pause_before=0.4, pause_after=0.5)
        wait_routes_loaded(page)


def v2_scene3_real_road_scan(page: Page) -> None:
    load_campus_demo(page)
    # Click "Road Scan" in header
    smooth_click(page, page.locator("button:has-text('Road Scan')").first, pause_before=0.5, pause_after=0.8)

    modal = page.locator("[data-testid='road-photo-modal'] > div").first
    file_input = page.locator("[data-testid='road-photo-modal'] input[type='file']").first

    # 1. Upload Primary Example 1: Wider Residential Road
    img1 = PUB_ROADS / "02_wider_residential_parked_cars.jpg"
    print(f"  [upload 1] {img1.name}")
    file_input.set_input_files(str(img1))
    # Wait for live Gemini response to render
    t0 = time.time()
    while time.time() - t0 < 28.0:
        if page.locator("[data-testid='road-photo-modal'] :text-matches('Suitable|Risky|Unsuitable|Uncertain')").count() > 0:
            if page.locator("text=Analyzing").count() == 0:
                break
        time.sleep(0.4)
    time.sleep(4.0)
    if modal.count() > 0:
        modal.evaluate("el => el.scrollTo({ top: 340, behavior: 'smooth' })")
        time.sleep(4.2)
        modal.evaluate("el => el.scrollTo({ top: 0, behavior: 'smooth' })")
        time.sleep(1.2)

    # 2. Upload Primary Example 2: Extremely Narrow Residential Passage
    img2 = PUB_ROADS / "05_extremely_narrow_passage.jpg"
    print(f"  [upload 2] {img2.name}")
    file_input.set_input_files(str(img2))
    t0 = time.time()
    while time.time() - t0 < 28.0:
        if page.locator("[data-testid='road-photo-modal'] :text-matches('Suitable|Risky|Unsuitable|Uncertain')").count() > 0:
            if page.locator("text=Analyzing").count() == 0:
                break
        time.sleep(0.4)
    time.sleep(4.5)
    if modal.count() > 0:
        modal.evaluate("el => el.scrollTo({ top: 380, behavior: 'smooth' })")
        time.sleep(4.5)


def v2_scene5_targeted_corridor(page: Page) -> None:
    load_campus_demo(page)
    smooth_click(page, page.locator("button:has-text('Ambulance')").first, pause_before=0.4, pause_after=0.4)
    wait_routes_loaded(page)

    panel = page.locator("[data-testid='emergency-corridor-panel']").first
    panel.scroll_into_view_if_needed()
    time.sleep(1.0)

    # Start Ambulance Demo
    smooth_click(page, panel.locator("[data-testid='start-corridor-btn']").first, pause_before=0.5, pause_after=1.4)

    # Scroll to top so GlobalEmergencyBanner + Driver Placement selector + Map are all visible!
    page.evaluate("window.scrollTo({ top: 0, behavior: 'smooth' })")
    time.sleep(3.2)

    # Briefly toggle Driver Placement to "Unrelated road" so judges see unaffected drivers are NOT alerted!
    unrelated = page.locator("button:has-text('Unrelated'), button:has-text('Off-corridor'), select[aria-label*='driver' i], select[aria-label*='placement' i]").first
    if unrelated.count() > 0 and unrelated.is_visible():
        tag = unrelated.evaluate("el => el.tagName.toLowerCase()")
        if tag == "select":
            unrelated.select_option("unrelated")
            time.sleep(3.5)
            unrelated.select_option("ahead")
            time.sleep(1.8)
        else:
            smooth_click(page, unrelated, pause_before=0.4, pause_after=3.5)
            ahead_btn = page.locator("button:has-text('Ahead'), button:has-text('On route')").first
            if ahead_btn.count() > 0:
                smooth_click(page, ahead_btn, pause_before=0.3, pause_after=1.5)

    # Now start Auto-Move so ambulance glides through all 4 stages: Advance -> Proximity -> Passed -> Cleared!
    panel.scroll_into_view_if_needed()
    time.sleep(0.7)
    smooth_click(page, panel.locator("[data-testid='automove-corridor-btn']").first, pause_before=0.4, pause_after=0.5)
    page.evaluate("window.scrollTo({ top: 0, behavior: 'smooth' })")
    time.sleep(16.0)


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
    page.set_default_timeout(20000)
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


def main() -> None:
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, channel="chrome")
        try:
            record_clip(browser, "v2_scene3_real_road_scan", v2_scene3_real_road_scan)
            record_clip(browser, "v2_scene5_targeted_corridor", v2_scene5_targeted_corridor)
        finally:
            browser.close()
    print("\nCompleted V2 live recordings!")


if __name__ == "__main__":
    main()
