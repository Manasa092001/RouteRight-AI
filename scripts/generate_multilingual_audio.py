"""Generate locally bundled, natural native-pronunciation multilingual MP3 assets for RouteRight AI.

Regenerates navigation audio assets (public/audio/nav/) with natural phrasing,
comfortable speaking rate (-4%), and consistent audio quality across all 7 languages:
English (India), Kannada, Hindi, Tamil, Telugu, Marathi, and Arabic.
Also generates public/audio/preview.html for local human listening verification.
"""

from __future__ import annotations

import asyncio
import sys
from pathlib import Path
import edge_tts

ROOT = Path(__file__).resolve().parent.parent
EMERG_DIR = ROOT / "public" / "audio" / "emergency"
NAV_DIR = ROOT / "public" / "audio" / "nav"
EMERG_DIR.mkdir(parents=True, exist_ok=True)
NAV_DIR.mkdir(parents=True, exist_ok=True)

VOICES = {
    "en": ("en-IN-NeerjaNeural", "English (India)"),
    "kn": ("kn-IN-SapnaNeural", "Kannada (ಕನ್ನಡ)"),
    "hi": ("hi-IN-SwaraNeural", "Hindi (हिन्दी)"),
    "ta": ("ta-IN-PallaviNeural", "Tamil (தமிழ்)"),
    "te": ("te-IN-ShrutiNeural", "Telugu (తెలుగు)"),
    "mr": ("mr-IN-AarohiNeural", "Marathi (मराठी)"),
    "ar": ("ar-SA-ZariyahNeural", "Arabic (العربية)"),
}

NAV_PHRASES = {
    "en": {
        "left": "In 200 metres, turn left.",
        "right": "In 300 metres, turn right.",
        "straight": "Continue straight for one kilometre.",
        "roundabout": "At the roundabout, take the second exit.",
        "uturn": "Make a U-turn when safe.",
        "approaching": "You are approaching your destination.",
        "arrive": "You have arrived at your destination.",
        "start": "Navigation started. Follow the highlighted route.",
        "end": "Navigation ended.",
    },
    "kn": {
        "left": "ಇನ್ನೂರು ಮೀಟರ್ ನಂತರ ಎಡಕ್ಕೆ ತಿರುಗಿ.",
        "right": "ಮುನ್ನೂರು ಮೀಟರ್ ನಂತರ ಬಲಕ್ಕೆ ತಿರುಗಿ.",
        "straight": "ಒಂದು ಕಿಲೋಮೀಟರ್ ನೇರವಾಗಿ ಮುಂದುವರಿಯಿರಿ.",
        "roundabout": "ವೃತ್ತದಲ್ಲಿ ಎರಡನೇ ನಿರ್ಗಮನ ತೆಗೆದುಕೊಳ್ಳಿ.",
        "uturn": "ಸುರಕ್ಷಿತವಾಗಿದ್ದಾಗ ಯು-ಟರ್ನ್ ತೆಗೆದುಕೊಳ್ಳಿ.",
        "approaching": "ನೀವು ನಿಮ್ಮ ಗಮ್ಯಸ್ಥಾನದ ಸಮೀಪದಲ್ಲಿದ್ದೀರಿ.",
        "arrive": "ನೀವು ನಿಮ್ಮ ಗಮ್ಯಸ್ಥಾನವನ್ನು ತಲುಪಿದ್ದೀರಿ.",
        "start": "ನ್ಯಾವಿಗೇಷನ್ ಪ್ರಾರಂಭವಾಗಿದೆ. ತೋರಿಸಿದ ಮಾರ್ಗವನ್ನು ಅನುಸರಿಸಿ.",
        "end": "ನ್ಯಾವಿಗೇಷನ್ ಮುಕ್ತಾಯವಾಗಿದೆ.",
    },
    "hi": {
        "left": "दो सौ मीटर बाद बाईं ओर मुड़ें।",
        "right": "तीन सौ मीटर बाद दाईं ओर मुड़ें।",
        "straight": "एक किलोमीटर तक सीधे आगे बढ़ें।",
        "roundabout": "गोलचक्कर से दूसरा निकास लें।",
        "uturn": "सुरक्षित होने पर यू-टर्न लें।",
        "approaching": "आप अपने गंतव्य के करीब पहुँच रहे हैं।",
        "arrive": "आप अपने गंतव्य पर पहुँच गए हैं।",
        "start": "नेविगेशन शुरू हो गया है। दिखाए गए मार्ग पर चलें।",
        "end": "नेविगेशन समाप्त हुआ।",
    },
    "ta": {
        "left": "இருநூறு மீட்டருக்குப் பிறகு இடதுபுறம் திரும்பவும்.",
        "right": "முந்நூறு மீட்டருக்குப் பிறகு வலதுபுறம் திரும்பவும்.",
        "straight": "ஒரு கிலோமீட்டர் நேராகச் செல்லவும்.",
        "roundabout": "ரவுண்டானாவில் இரண்டாவது வழியில் வெளியேறவும்.",
        "uturn": "பாதுகாப்பாக இருக்கும்போது யூ-டர்ன் செய்யவும்.",
        "approaching": "நீங்கள் சேருமிடத்தை நெருங்குகிறீர்கள்.",
        "arrive": "நீங்கள் உங்கள் சேருமிடத்தை அடைந்துவிட்டீர்கள்.",
        "start": "வழிகாட்டல் தொடங்கியது. காட்டப்பட்டுள்ள பாதையைப் பின்பற்றவும்.",
        "end": "வழிகாட்டல் முடிந்தது.",
    },
    "te": {
        "left": "రెండు వందల మీటర్ల తర్వాత ఎడమవైపు తిరగండి.",
        "right": "మూడు వందల మీటర్ల తర్వాత కుడివైపు తిరగండి.",
        "straight": "ఒక కిలోమీటర్ నేరుగా కొనసాగండి.",
        "roundabout": "రౌండ్‌అబౌట్ వద్ద రెండవ ఎగ్జిట్ తీసుకోండి.",
        "uturn": "సురక్షితంగా ఉన్నప్పుడు యు-టర్న్ తీసుకోండి.",
        "approaching": "మీరు మీ గమ్యానికి దగ్గరగా ఉన్నారు.",
        "arrive": "మీరు మీ గమ్యాన్ని చేరుకున్నారు.",
        "start": "నావిగేషన్ ప్రారంభమైంది. చూపించిన మార్గాన్ని అనుసరించండి.",
        "end": "నావిగేషన్ ముగిసింది.",
    },
    "mr": {
        "left": "दोनशे मीटर नंतर डावीकडे वळा.",
        "right": "तीनशे मीटर नंतर उजवीकडे वळा.",
        "straight": "एक किलोमीटर सरळ पुढे जा.",
        "roundabout": "गोलचक्करावरून दुसरा मार्ग घ्या.",
        "uturn": "सुरक्षित असताना यू-टर्न घ्या.",
        "approaching": "तुम्ही तुमच्या गंतव्यस्थानाजवळ पोहोचत आहात.",
        "arrive": "तुम्ही तुमच्या गंतव्यस्थानी पोहोचला आहात.",
        "start": "नेव्हिगेशन सुरू झाले आहे. दाखवलेल्या मार्गाने जा.",
        "end": "नेव्हिगेशन समाप्त झाले.",
    },
    "ar": {
        "left": "بعد مئتي متر، انعطف يسارًا.",
        "right": "بعد ثلاثمئة متر، انعطف يمينًا.",
        "straight": "تابع السير للأمام لمسافة كيلومتر واحد.",
        "roundabout": "عند الدوار، اسلك المخرج الثاني.",
        "uturn": "قم بالالتفاف للخلف عندما يكون ذلك آمنًا.",
        "approaching": "أنت تقترب من وجهتك.",
        "arrive": "لقد وصلت إلى وجهتك.",
        "start": "بدأت الملاحة. اتبع المسار الموضح.",
        "end": "انتهت الملاحة.",
    },
}


async def _synth_one(sem: asyncio.Semaphore, text: str, voice: str, out_path: Path, force: bool) -> tuple[str, int]:
    if not force and out_path.exists() and out_path.stat().st_size > 1500:
        return out_path.name, out_path.stat().st_size
    async with sem:
        comm = edge_tts.Communicate(text=text, voice=voice, rate="-4%")
        await comm.save(str(out_path))
        return out_path.name, out_path.stat().st_size


def write_preview_html() -> None:
    rows = []
    for lang, (voice, label) in VOICES.items():
        items = []
        for key in ["start", "left", "right", "straight", "roundabout", "uturn", "arrive"]:
            phrase = NAV_PHRASES[lang][key]
            items.append(
                f"""<div class="clip">
                  <div class="meta"><strong>{key.upper()}</strong> — <span>{phrase}</span></div>
                  <audio controls preload="none" src="/audio/nav/{lang}_{key}.mp3"></audio>
                </div>"""
            )
        rows.append(
            f"""<section class="lang-card">
              <h2>{label} <code>{voice}</code></h2>
              <div class="grid">{''.join(items)}</div>
            </section>"""
        )

    html = f"""<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>RouteRight AI — 7-Language Navigation Voice Preview</title>
  <style>
    body {{ font-family: 'Segoe UI', system-ui, sans-serif; background: #0f172a; color: #f1f5f9; margin: 0; padding: 28px; }}
    h1 {{ margin: 0 0 8px; font-size: 26px; }}
    p.sub {{ color: #94a3b8; margin: 0 0 24px; }}
    .lang-card {{ background: #1e293b; border: 1px solid #334155; border-radius: 16px; padding: 18px 20px; margin-bottom: 18px; }}
    .lang-card h2 {{ margin: 0 0 14px; font-size: 18px; color: #93c5fd; }}
    .lang-card code {{ font-size: 12px; color: #cbd5e1; background: #0f172a; padding: 3px 8px; border-radius: 8px; margin-left: 8px; }}
    .grid {{ display: grid; grid-template-columns: repeat(auto-fill, minmax(340px, 1fr)); gap: 12px; }}
    .clip {{ background: #0f172a; border: 1px solid #334155; border-radius: 12px; padding: 12px; }}
    .meta {{ font-size: 13px; margin-bottom: 8px; line-height: 1.4; }}
    audio {{ width: 100%; height: 34px; }}
  </style>
</head>
<body>
  <h1>RouteRight AI — Navigation Voice Pronunciation Preview (7 Languages)</h1>
  <p class="sub">Listen directly to each regenerated native-voice navigation prompt across English (India), Kannada, Hindi, Tamil, Telugu, Marathi, and Arabic.</p>
  {''.join(rows)}
</body>
</html>"""
    out = ROOT / "public" / "audio" / "preview.html"
    out.write_text(html, encoding="utf-8")
    print(f"Wrote local audio preview page: {out}")


async def main() -> None:
    force_nav = "--force-nav" in sys.argv
    sem = asyncio.Semaphore(8)
    tasks = []
    for lang, (voice, _) in VOICES.items():
        for key, text in NAV_PHRASES[lang].items():
            tasks.append(_synth_one(sem, text, voice, NAV_DIR / f"{lang}_{key}.mp3", force=force_nav))

    results = await asyncio.gather(*tasks)
    ok = sum(1 for _, sz in results if sz > 1000)
    print(f"Regenerated {ok}/{len(results)} natural navigation MP3 files!")
    write_preview_html()


if __name__ == "__main__":
    asyncio.run(main())
