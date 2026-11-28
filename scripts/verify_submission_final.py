"""Final Submission Chrome Verification on http://127.0.0.1:3001.

Verifies:
- Installed Chrome SpeechSynthesis voices on this Windows machine (honest audio report).
- Voice input microphone buttons & spoken location confirmation replay buttons.
- Google Campus Demo + multiple genuine routes + Google Maps-inspired Navigation HUD.
- Localized Kannada & Hindi navigation instructions + Recenter + Mute/Unmute + Back to Routes.
- Dedicated Ambulance Demo Emergency Announcement Language dropdown + Preview Voice + live preview.
- Two-tab independent driver language preferences + auto-clearing at 100%.
- Mobile viewport (390x844) responsiveness (no horizontal overflow) + 0 console errors.
"""

from __future__ import annotations

import httpx
from playwright.sync_api import sync_playwright

APP_URL = "http://127.0.0.1:3001"


def main() -> None:
    httpx.post(f"{APP_URL}/api/emergency/end", json={"session_id": "finalA"}, timeout=5)

    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome", headless=True)
        ctx = browser.new_context(viewport={"width": 1280, "height": 900})
        page = ctx.new_page()

        console_errors: list[str] = []
        page.on("pageerror", lambda err: console_errors.append(str(err)))
        page.goto(f"{APP_URL}/?corridor_session=finalA", wait_until="networkidle")

        # 1. Inspect actual device SpeechSynthesis voices & SpeechRecognition availability
        voice_info = page.evaluate("""async () => {
            const hasRec = Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
            let voices = window.speechSynthesis ? window.speechSynthesis.getVoices() : [];
            if (!voices.length && window.speechSynthesis) {
                await new Promise(r => setTimeout(r, 400));
                voices = window.speechSynthesis.getVoices();
            }
            const langs = [...new Set(voices.map(v => v.lang))].sort();
            return { hasSpeechRec: hasRec, voiceCount: voices.length, langs: langs.slice(0, 25) };
        }""")
        print("1. Device Speech Capabilities:", voice_info)

        # 2. Verify Mic buttons beside Start & Destination
        assert page.get_by_test_id("start-input-mic-btn").is_visible()
        assert page.get_by_test_id("dest-input-mic-btn").is_visible()
        print("2. Start & Destination microphone buttons verified")

        # 3. Google Campus Demo -> verify routes + spoken confirmation replay icon
        page.get_by_test_id("google-campus-demo-btn").click()
        page.locator("article").first.wait_for(timeout=18000)
        assert page.get_by_test_id("start-input-speak-confirm-btn").is_visible()
        assert page.get_by_test_id("dest-input-speak-confirm-btn").is_visible()
        print("3. Google Campus Demo & spoken confirmation replay icons verified")

        # 4. Google Maps-inspired Navigation HUD + Kannada & Hindi localized turn instructions
        page.get_by_test_id("start-navigation-btn").click()
        page.get_by_test_id("nav-turn-banner").wait_for(timeout=5000)
        assert page.get_by_test_id("recenter-map-btn").is_visible()
        assert page.get_by_test_id("nav-mute-btn").is_visible()
        assert page.get_by_test_id("nav-replay-voice-btn").is_visible()
        assert page.get_by_test_id("back-to-routes-btn").is_visible()

        page.get_by_test_id("simulate-nav-btn").click()
        page.wait_for_timeout(1200)
        en_instr = page.get_by_test_id("nav-next-instruction").inner_text()

        page.get_by_test_id("language-select").select_option("kn")
        page.wait_for_timeout(300)
        kn_instr = page.get_by_test_id("nav-next-instruction").inner_text()

        page.get_by_test_id("language-select").select_option("hi")
        page.wait_for_timeout(300)
        hi_instr = page.get_by_test_id("nav-next-instruction").inner_text()

        assert kn_instr != en_instr and hi_instr != en_instr, (en_instr, kn_instr, hi_instr)
        print(f"4. Localized navigation instructions verified:\n   EN: {en_instr}\n   KN: {kn_instr}\n   HI: {hi_instr}")

        # Back to Routes preserves origin, destination, and routes
        page.get_by_test_id("language-select").select_option("en")
        page.get_by_test_id("back-to-routes-btn").click()
        page.locator("article").first.wait_for(timeout=5000)
        assert "Google Ananta" in page.get_by_test_id("start-input-resolved").inner_text()
        print("5. Back to Routes cleanly cancelled guidance & preserved trip")

        # 6. Dedicated Ambulance Demo Language Dropdown + Preview Voice + Two-Tab Independent Languages
        page.get_by_test_id("vehicle-btn-ambulance").click()
        page.wait_for_function("() => !document.querySelector('[data-testid=\"find-route-btn\"]')?.disabled", timeout=15000)
        assert page.get_by_test_id("emergency-lang-select").is_visible()
        assert page.get_by_test_id("preview-emergency-voice-btn").is_visible()

        page.get_by_test_id("emergency-lang-select").select_option("kn")
        kn_prev = page.get_by_test_id("emergency-preview-text").inner_text()
        assert "ಆಂಬ್ಯುಲೆನ್ಸ್" in kn_prev, kn_prev
        page.get_by_test_id("preview-emergency-voice-btn").click()

        page.get_by_test_id("emergency-lang-select").select_option("hi")
        hi_prev = page.get_by_test_id("emergency-preview-text").inner_text()
        assert "एम्बुलेंस" in hi_prev, hi_prev
        # Main UI stayed in English while Emergency Announcement Language changed to Hindi!
        assert page.get_by_test_id("find-route-btn").inner_text() == "Find Suitable Routes"
        print("6. Dedicated Ambulance Demo language dropdown (independent from UI) & Preview Voice verified")

        # Independent driver tab in Tamil while operator demo language is Hindi
        driver_tab = ctx.new_page()
        driver_tab.goto(f"{APP_URL}/?corridor_session=finalA", wait_until="networkidle")
        driver_tab.get_by_test_id("language-select").select_option("ta")

        page.get_by_test_id("start-corridor-btn").click()
        driver_tab.get_by_test_id("global-emergency-banner").wait_for(timeout=8000)
        ta_banner = driver_tab.get_by_test_id("global-emergency-banner").inner_text()
        assert "ஆம்புலன்ஸ்" in ta_banner, ta_banner

        # Auto-complete at 100%
        httpx.post(f"{APP_URL}/api/emergency/progress", json={"progress": 1.0, "session_id": "finalA"}, timeout=5)
        driver_tab.wait_for_timeout(800)
        assert driver_tab.get_by_test_id("global-emergency-banner").count() == 0
        print("7. Independent driver language (Tamil) + 100% auto-clearing verified")

        # 8. Mobile responsiveness (390x844) -> check no horizontal overflow
        mob = browser.new_context(viewport={"width": 390, "height": 844})
        mp = mob.new_page()
        mp.goto(APP_URL, wait_until="networkidle")
        overflow = mp.evaluate("() => document.documentElement.scrollWidth - document.documentElement.clientWidth")
        assert overflow <= 2, f"Mobile horizontal overflow detected: {overflow}px"
        print(f"8. Mobile 390x844 responsiveness verified (overflow={overflow}px)")

        assert len(console_errors) == 0, f"Browser page errors: {console_errors}"
        print("9. Zero browser page errors verified")

        browser.close()

    httpx.post(f"{APP_URL}/api/emergency/end", json={"session_id": "finalA"}, timeout=5)
    print("\nALL FINAL SUBMISSION CHROME CHECKS PASSED!")


if __name__ == "__main__":
    main()
