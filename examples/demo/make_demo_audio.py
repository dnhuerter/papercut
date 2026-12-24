#!/usr/bin/env python3
"""Builds the demo recordings for the example episode: short, synthetic English voices.

Uses macOS `say` when available (nicer voices), otherwise `espeak-ng`.
Writes audio/*.wav plus a Whisper-style transcript (*.json) with word timings and speakers,
so the pills in the example script work without running Whisper. Timings are estimated
per sentence, not measured. Run:  python3 examples/demo/make_demo_audio.py
"""

import json
import shutil
import struct
import subprocess
import tempfile
import wave
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT = HERE / "audio"
RATE = 22050
GAP = 0.55  # seconds of silence between turns

# speaker -> (macOS voice, espeak-ng voice, espeak-ng speed)
VOICES = {
    "Maya": ("Samantha", "en-us+f3", 165),
    "Jonas": ("Daniel", "en-gb-x-rp+m3", 155),
    "Ruth": ("Karen", "en-gb-scotland+f2", 160),
    "Leo": ("Fred", "en-us+m7", 170),
}

RECORDINGS = {
    "Interview_Jonas_Reed": [
        ("Maya", "Jonas, you ran the night shift at the station for almost twenty years."),
        ("Jonas", "Nineteen, to be exact. I knew every hum of that building."),
        ("Maya", "So what happened on the night the signal went quiet?"),
        ("Jonas", "At two in the morning the transmitter just stopped. No alarm, no warning. Nothing."),
        ("Jonas", "I walked up to the roof with a torch, and the whole valley was dark."),
        ("Maya", "Were you scared?"),
        ("Jonas", "Honestly? No. It was the most peaceful silence I have ever heard."),
    ],
    "Voxpop_Market": [
        ("Ruth", "I noticed it in the kitchen. The radio was on, and then there was only static."),
        ("Leo", "My dad thought it was the end of the world. I thought it was a power cut."),
        ("Ruth", "We all went outside. Neighbours I had never met were standing in the street."),
    ],
}


def synth(text: str, speaker: str, dst: Path) -> None:
    mac, voice, speed = VOICES[speaker]
    if shutil.which("say"):
        subprocess.run(["say", "-v", mac, "-o", str(dst), f"--data-format=LEI16@{RATE}", text], check=True)
    else:
        subprocess.run(["espeak-ng", "-v", voice, "-s", str(speed), "-w", str(dst), text], check=True)


def read_mono(p: Path) -> tuple[list[int], int]:
    with wave.open(str(p)) as w:
        n, ch, sw, rate = w.getnframes(), w.getnchannels(), w.getsampwidth(), w.getframerate()
        raw = w.readframes(n)
    assert sw == 2, "16-bit audio expected"
    s = list(struct.unpack(f"<{n * ch}h", raw))[::ch]
    if rate != RATE:  # simple resample
        s = [s[int(i * rate / RATE)] for i in range(int(len(s) * RATE / rate))]
    return s, RATE


def trim(s: list[int], thr: int = 300) -> list[int]:
    a = next((i for i, v in enumerate(s) if abs(v) > thr), 0)
    b = len(s) - next((i for i, v in enumerate(reversed(s)) if abs(v) > thr), 0)
    return s[max(0, a - 400) : min(len(s), b + 400)]


def build(name: str, turns: list[tuple[str, str]]) -> None:
    samples: list[int] = [0] * int(0.4 * RATE)
    segments = []
    with tempfile.TemporaryDirectory() as tmp:
        for i, (speaker, text) in enumerate(turns):
            f = Path(tmp) / f"{i}.wav"
            synth(text, speaker, f)
            s, _ = read_mono(f)
            s = trim(s)
            start = len(samples) / RATE
            samples += s
            end = len(samples) / RATE
            samples += [0] * int(GAP * RATE)
            # estimated word timings: share of the turn by word length
            toks = text.split()
            weights = [len(t) + 2 for t in toks]
            total, t0, words = sum(weights), start, []
            for tok, wgt in zip(toks, weights):
                t1 = t0 + (end - start) * wgt / total
                words.append({"word": " " + tok, "start": round(t0, 3), "end": round(t1, 3)})
                t0 = t1
            segments.append({"id": i, "start": round(start, 3), "end": round(end, 3), "text": " " + text, "speaker": speaker, "words": words})
    OUT.mkdir(exist_ok=True)
    with wave.open(str(OUT / f"{name}.wav"), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes(struct.pack(f"<{len(samples)}h", *samples))
    (OUT / f"{name}.json").write_text(json.dumps({"text": " ".join(t for _, t in turns), "language": "en", "segments": segments}, indent=1))
    print(f"{name}.wav  {len(samples) / RATE:.1f}s")


if __name__ == "__main__":
    for n, t in RECORDINGS.items():
        build(n, t)
