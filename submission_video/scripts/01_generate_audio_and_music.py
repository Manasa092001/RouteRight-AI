"""
Generate professional English voice-over narration (via edge-tts),
royalty-free ambient background music (procedural numpy synth),
and measure exact durations for frame-accurate subtitle and scene sync.
"""
import asyncio
import json
import math
import os
import subprocess
import wave
from pathlib import Path

import edge_tts
import imageio_ffmpeg
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = ROOT / "submission_video"
AUDIO_WORK = OUT_DIR / "work" / "audio"
AUDIO_WORK.mkdir(parents=True, exist_ok=True)

FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
VOICE = "en-US-AndrewNeural"  # Crisp, warm, natural keynote voice

SCENES = [
    {
        "id": "scene1",
        "title": "Scene 1 — The Problem",
        "target_duration": 20.0,
        "narration_delay": 1.0,
        "text": (
            "India's roads are shared by motorcycles, cars, buses, trucks and emergency vehicles. "
            "But a route suitable for a motorcycle may not be suitable for a truck. "
            "Emergency vehicles also face congestion and communication barriers. "
            "What if navigation understood the vehicle, the road and the people using it?"
        ),
        "subtitles": [
            (1.0, 5.8, "India's roads are shared by motorcycles, cars, buses, trucks and emergency vehicles."),
            (5.8, 10.2, "But a route suitable for a motorcycle may not be suitable for a truck."),
            (10.2, 14.5, "Emergency vehicles also face congestion and communication barriers."),
            (14.5, 19.5, "What if navigation understood the vehicle, the road and the people using it?"),
        ],
    },
    {
        "id": "scene2",
        "title": "Scene 2 — Vehicle-Aware Navigation",
        "target_duration": 35.0,
        "narration_delay": 2.0,
        "text": (
            "RouteRight AI goes beyond conventional directions by evaluating routes according to "
            "vehicle characteristics and available road evidence. "
            "Green indicates supported suitability, orange indicates caution or uncertainty, "
            "and red indicates established incompatibility."
        ),
        "subtitles": [
            (2.0, 8.2, "RouteRight AI goes beyond conventional directions by evaluating routes"),
            (8.2, 13.0, "according to vehicle characteristics and available road evidence."),
            (13.0, 19.5, "Green indicates supported suitability, orange indicates caution or uncertainty,"),
            (19.5, 24.5, "and red indicates established incompatibility."),
        ],
    },
    {
        "id": "scene3",
        "title": "Scene 3 — Intelligent Navigation",
        "target_duration": 25.0,
        "narration_delay": 1.5,
        "text": (
            "Our navigation interface provides vehicle-specific movement, turn-by-turn guidance "
            "and a focused street-level map, creating a familiar and intuitive driving experience."
        ),
        "subtitles": [
            (1.5, 6.8, "Our navigation interface provides vehicle-specific movement,"),
            (6.8, 11.5, "turn-by-turn guidance and a focused street-level map,"),
            (11.5, 16.5, "creating a familiar and intuitive driving experience."),
        ],
    },
    {
        "id": "scene4",
        "title": "Scene 4 — Gemini Road Intelligence",
        "target_duration": 30.0,
        "narration_delay": 1.5,
        "text": (
            "Powered by Gemini 4 Neon and Gemini Decision 1, RouteRight AI analyzes road imagery "
            "and evaluates visible road conditions to support more informed mobility decisions. "
            "When evidence is insufficient, the system communicates uncertainty instead of inventing restrictions."
        ),
        "subtitles": [
            (1.5, 7.5, "Powered by Gemini 4 Neon and Gemini Decision 1, RouteRight AI analyzes road imagery"),
            (7.5, 13.5, "and evaluates visible road conditions to support more informed mobility decisions."),
            (13.5, 21.5, "When evidence is insufficient, the system communicates uncertainty instead of inventing restrictions."),
        ],
    },
    {
        "id": "scene5",
        "title": "Scene 5 — Smart Emergency Corridor",
        "target_duration": 35.0,
        "narration_delay": 1.5,
        "text": (
            "Our Smart Emergency Corridor demonstrates how route-aware alerts could help drivers "
            "prepare for an approaching ambulance. Instead of notifying everyone indiscriminately, "
            "the prototype targets relevant participating drivers along the simulated corridor."
        ),
        "subtitles": [
            (1.5, 7.5, "Our Smart Emergency Corridor demonstrates how route-aware alerts"),
            (7.5, 12.0, "could help drivers prepare for an approaching ambulance."),
            (12.0, 17.5, "Instead of notifying everyone indiscriminately, the prototype targets"),
            (17.5, 23.0, "relevant participating drivers along the simulated corridor."),
        ],
    },
    {
        "id": "scene6",
        "title": "Scene 6 — Multilingual Accessibility",
        "target_duration": 20.0,
        "narration_delay": 0.6,
        "text": (
            "RouteRight AI supports seven languages through a hybrid voice system with 84 bundled "
            "audio assets, helping make navigation and emergency communication more accessible."
        ),
        "subtitles": [
            (0.6, 5.2, "RouteRight AI supports seven languages through a hybrid voice system"),
            (5.2, 9.8, "with 84 bundled audio assets, helping make navigation and emergency communication more accessible."),
            (10.3, 13.4, "[English Alert] Ambulance approaching ahead on your route. Please prepare to yield."),
            (13.7, 16.8, "[Kannada Alert] ನಿಮ್ಮ ಮಾರ್ಗದಲ್ಲಿ ಆಂಬ್ಯುಲೆನ್ಸ್ ಸಮೀಪಿಸುತ್ತಿದೆ. ದಯವಿಟ್ಟು ದಾರಿ ಬಿಡಿ."),
            (17.1, 19.9, "[Hindi Alert] आपके मार्ग पर एम्बुलेंस आ रही है। कृपया रास्ता देने के लिए तैयार रहें।"),
        ],
    },
    {
        "id": "scene7",
        "title": "Scene 7 — Closing",
        "target_duration": 13.0,
        "narration_delay": 0.8,
        "text": (
            "Starting with Bengaluru, RouteRight AI explores a future of safer, smarter and more "
            "inclusive mobility for India. Every vehicle. Every language. Every life matters."
        ),
        "subtitles": [
            (0.8, 6.2, "Starting with Bengaluru, RouteRight AI explores a future of safer, smarter and more inclusive mobility for India."),
            (6.2, 11.8, "Every vehicle. Every language. Every life matters."),
        ],
    },
]


def probe_duration(path: Path) -> float:
    """Measure audio duration using ffmpeg -i stderr parsing."""
    res = subprocess.run(
        [FFMPEG, "-i", str(path)],
        capture_output=True,
        text=True,
        check=False,
    )
    for line in res.stderr.splitlines():
        if "Duration:" in line:
            part = line.split("Duration:")[1].split(",")[0].strip()
            h, m, s = part.split(":")
            return int(h) * 3600 + int(m) * 60 + float(s)
    return 0.0


async def synthesize_all() -> dict:
    meta = {}
    for sc in SCENES:
        mp3_path = AUDIO_WORK / f"{sc['id']}_vo.mp3"
        wav_path = AUDIO_WORK / f"{sc['id']}_vo.wav"
        communicate = edge_tts.Communicate(sc["text"], VOICE, rate="+3%")
        await communicate.save(str(mp3_path))
        # Convert to 48kHz stereo WAV with loudnorm for clean mixing
        subprocess.run(
            [
                FFMPEG, "-y", "-i", str(mp3_path),
                "-ar", "48000", "-ac", "2",
                "-af", "loudnorm=I=-16:TP=-1.5:LRA=9",
                str(wav_path),
            ],
            capture_output=True,
            check=True,
        )
        dur = probe_duration(wav_path)
        meta[sc["id"]] = {
            "wav": str(wav_path),
            "vo_duration": round(dur, 3),
            "target_duration": sc["target_duration"],
            "narration_delay": sc["narration_delay"],
        }
        print(f"[{sc['id']}] VO duration = {dur:.2f}s (target scene = {sc['target_duration']:.1f}s)")
    return meta


def generate_ambient_music(duration_sec: float = 185.0, sr: int = 48000) -> Path:
    """
    Generate a clean, subtle, royalty-free ambient corporate/tech instrumental bed
    using warm sine/triangle harmonic chords and a gentle pulsing arpeggio.
    """
    out_wav = AUDIO_WORK / "bg_music.wav"
    n_samples = int(duration_sec * sr)
    t = np.linspace(0, duration_sec, n_samples, endpoint=False, dtype=np.float32)

    # 4-chord warm uplifting progression (8 seconds per chord = 32s loop):
    # Cmaj9 -> Am9 -> Fmaj7 -> G6
    chords = [
        [130.81, 196.00, 246.94, 293.66, 329.63],  # C3, G3, B3, D4, E4
        [110.00, 164.81, 220.00, 246.94, 329.63],  # A2, E3, A3, B3, E4
        [87.31,  174.61, 220.00, 261.63, 329.63],  # F2, F3, A3, C4, E4
        [98.00,  196.00, 246.94, 293.66, 329.63],  # G2, G3, B3, D4, E4
    ]
    chord_len = 8.0
    left = np.zeros(n_samples, dtype=np.float32)
    right = np.zeros(n_samples, dtype=np.float32)

    num_chords = int(math.ceil(duration_sec / chord_len))
    for i in range(num_chords):
        start_s = int(i * chord_len * sr)
        end_s = min(n_samples, int((i + 1) * chord_len * sr))
        if start_s >= end_s:
            break
        seg_t = t[start_s:end_s] - (i * chord_len)
        seg_n = end_s - start_s

        # Smooth crossfade envelope per chord
        env = np.ones(seg_n, dtype=np.float32)
        fade_n = min(int(1.2 * sr), seg_n // 3)
        if fade_n > 0:
            ramp = 0.5 - 0.5 * np.cos(np.linspace(0, math.pi, fade_n, dtype=np.float32))
            env[:fade_n] *= ramp
            env[-fade_n:] *= ramp[::-1]

        freqs = chords[i % len(chords)]
        pad_l = np.zeros(seg_n, dtype=np.float32)
        pad_r = np.zeros(seg_n, dtype=np.float32)
        for idx, f in enumerate(freqs):
            detune = 1.0 + (0.002 if idx % 2 == 0 else -0.002)
            weight = 0.22 if idx == 0 else 0.14
            # Fundamental + gentle 2nd harmonic
            wave_l = np.sin(2.0 * math.pi * f * seg_t) + 0.18 * np.sin(4.0 * math.pi * f * seg_t)
            wave_r = np.sin(2.0 * math.pi * f * detune * seg_t + 0.4) + 0.18 * np.sin(4.0 * math.pi * f * detune * seg_t)
            pad_l += weight * wave_l
            pad_r += weight * wave_r

        # Gentle soft pulse every 2 seconds (subtle motion without drums)
        pulse = 0.85 + 0.15 * np.sin(2.0 * math.pi * 0.5 * seg_t)
        left[start_s:end_s] += pad_l * env * pulse
        right[start_s:end_s] += pad_r * env * pulse

    # Subtle high shimmer arpeggio (pentatonic notes, very quiet)
    arp_notes = [523.25, 659.25, 783.99, 659.25, 587.33, 659.25, 523.25, 392.00]
    step_sec = 0.5
    n_steps = int(duration_sec / step_sec)
    for step in range(n_steps):
        s0 = int(step * step_sec * sr)
        s1 = min(n_samples, int((step + 1) * step_sec * sr))
        st = t[s0:s1] - step * step_sec
        freq = arp_notes[step % len(arp_notes)]
        a_env = np.exp(-st * 5.5) * (1.0 - np.exp(-st * 60.0))
        note = 0.045 * np.sin(2.0 * math.pi * freq * st) * a_env
        if step % 2 == 0:
            left[s0:s1] += note * 1.1
            right[s0:s1] += note * 0.8
        else:
            left[s0:s1] += note * 0.8
            right[s0:s1] += note * 1.1

    # Global fade-in (2.5s) and fade-out (4.0s)
    fi = int(2.5 * sr)
    fo = int(4.0 * sr)
    left[:fi] *= np.linspace(0, 1, fi, dtype=np.float32)
    right[:fi] *= np.linspace(0, 1, fi, dtype=np.float32)
    left[-fo:] *= np.linspace(1, 0, fo, dtype=np.float32)
    right[-fo:] *= np.linspace(1, 0, fo, dtype=np.float32)

    # Normalize safely to peak 0.75
    peak = max(float(np.max(np.abs(left))), float(np.max(np.abs(right))), 1e-6)
    left = (left / peak) * 0.72
    right = (right / peak) * 0.72

    stereo = np.stack([left, right], axis=1)
    pcm = (np.clip(stereo, -1.0, 1.0) * 32767.0).astype(np.int16)
    with wave.open(str(out_wav), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(pcm.tobytes())

    print(f"[music] Generated {out_wav} ({duration_sec:.1f}s)")
    return out_wav


def fmt_srt_time(sec: float) -> str:
    ms = int(round(max(0.0, sec) * 1000))
    h = ms // 3_600_000
    ms %= 3_600_000
    m = ms // 60_000
    ms %= 60_000
    s = ms // 1000
    ms %= 1000
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


def write_narration_and_srt(meta: dict) -> None:
    narration_lines = [
        "ROUTERIGHT AI — FINAL HACKATHON DEMONSTRATION NARRATION SCRIPT",
        "Event: Google Gemini 4 Sprints — Bangalore Edition",
        "Target Duration: ~2:55 (175 seconds) | 1920x1080 | 30 FPS",
        "=" * 72,
        "",
    ]
    srt_entries = []
    idx = 1
    # Account for 0.5s xfade overlap between consecutive scenes (6 transitions = -3.0s)
    xfade = 0.5
    cursor = 0.0

    for i, sc in enumerate(SCENES):
        start_t = cursor
        end_t = cursor + sc["target_duration"]
        narration_lines.append(
            f"{sc['title']} ({int(start_t//60)}:{int(start_t%60):02d}–{int(end_t//60)}:{int(end_t%60):02d})"
        )
        narration_lines.append("-" * 60)
        narration_lines.append(sc["text"])
        if sc["id"] == "scene6":
            narration_lines.append(
                "[Audio Samples — no narrator overlap]: English, Kannada, and Hindi "
                "emergency corridor audio played from bundled assets (public/audio/emergency/)."
            )
        narration_lines.append("")

        for s_rel, e_rel, line in sc["subtitles"]:
            srt_entries.append(
                f"{idx}\n{fmt_srt_time(start_t + s_rel)} --> {fmt_srt_time(start_t + e_rel)}\n{line}\n"
            )
            idx += 1

        cursor += sc["target_duration"] - (xfade if i < len(SCENES) - 1 else 0.0)

    (OUT_DIR / "RouteRight_AI_Narration.txt").write_text(
        "\n".join(narration_lines), encoding="utf-8"
    )
    (OUT_DIR / "RouteRight_AI_Subtitles.srt").write_text(
        "\n".join(srt_entries), encoding="utf-8"
    )
    (AUDIO_WORK / "audio_meta.json").write_text(
        json.dumps(
            {
                "scenes": meta,
                "total_expected_duration": round(cursor, 2),
                "xfade": xfade,
            },
            indent=2,
        ),
        encoding="utf-8",
    )
    print(f"[docs] Wrote RouteRight_AI_Narration.txt & RouteRight_AI_Subtitles.srt (total {cursor:.1f}s)")


if __name__ == "__main__":
    meta = asyncio.run(synthesize_all())
    generate_ambient_music(duration_sec=185.0)
    write_narration_and_srt(meta)
