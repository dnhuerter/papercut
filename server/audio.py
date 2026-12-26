"""Length and overview waveform of a recording. WAVs are read directly, everything else through ffmpeg."""

from __future__ import annotations

import array
import base64
import os
import re
import shutil
import subprocess
import sys
import wave
from pathlib import Path

from files import CACHE, key_for, read_cache, write_json
from whisper_setup import whisper_setup

PEAKS = 4000  # overview resolution: points across the whole recording
FINE = 0.01  # seconds per point to zoom into, enough to see single words
FINE_RATE = 8000  # samples a second to find them in


def ffmpeg() -> str | None:
    found = shutil.which("ffmpeg")
    if found:
        return found
    for c in ("/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg"):
        if os.path.exists(c):
            return c
    # The ffmpeg that ships with imageio-ffmpeg inside the Whisper venv.
    setup = whisper_setup()
    if setup:
        venv = Path(setup["python"]).parent.parent
        for c in sorted(venv.glob("lib/python*/site-packages/imageio_ffmpeg/binaries/ffmpeg*")):
            if c.is_file() and os.access(c, os.X_OK):
                return str(c)
    return None


def wav_info(p: Path) -> dict | None:
    """Header of a WAV that Python can read itself; None for everything else (ffmpeg takes over)."""
    try:
        with wave.open(str(p), "rb") as w:
            return {"rate": w.getframerate(), "channels": w.getnchannels(), "width": w.getsampwidth(), "frames": w.getnframes()}
    except (OSError, EOFError, wave.Error):
        return None


def duration(p: Path) -> float | None:
    info = wav_info(p)
    if info and info["rate"]:
        return info["frames"] / info["rate"]
    m = re.search(r"Duration: (\d+):(\d+):(\d+\.\d+)", describe(p))
    return int(m[1]) * 3600 + int(m[2]) * 60 + float(m[3]) if m else None


def tags(p: Path) -> dict[str, str]:
    """Artist, comment, title … as far as the file has them."""
    return {name.lower(): text for name, text in re.findall(r"^ {4,}(\w+) *: (\S.*)$", describe(p), re.M)}


def describe(p: Path) -> str:
    """What ffmpeg says about a file: its tags, length and streams."""
    ff = ffmpeg()
    if not ff:
        return ""
    try:
        return subprocess.run([ff, "-hide_banner", "-i", str(p)], capture_output=True, text=True, errors="replace", timeout=20).stderr
    except (OSError, subprocess.TimeoutExpired) as e:
        print(f"Could not read the file info of {p.name}: {e}", flush=True)
        return ""


def peaks(p: Path) -> dict:
    """Max-abs peaks for the overview waveform, cached per file version."""
    cache = CACHE / f"peaks-{key_for(p)}.json"
    hit = read_cache(cache, None)
    if hit and hit.get("peaks"):
        return hit
    info = wav_info(p)
    result = {"peaks": [], "duration": duration(p) or 0}
    if info and info["width"] in (2, 3, 4) and info["frames"]:
        result = wav_peaks(p, info)
    elif ffmpeg():
        result = ffmpeg_peaks(p)
    if result.get("peaks"):  # never cache an empty result, ffmpeg may show up later
        write_json(cache, result)
    return result


def wav_peaks(p: Path, info: dict) -> dict:
    """Sparse read: 12 short probes per bucket. Fast even for multi-hour, multi-GB WAVs."""
    frames, ch, width, rate = info["frames"], info["channels"], info["width"], info["rate"]
    n = min(PEAKS, frames)
    per = frames / n
    probe, probes = 400, 12
    out = []
    with wave.open(str(p), "rb") as w:
        for b in range(n):
            lo, m = int(b * per), 0
            step = max(probe, int(per / probes))
            for k in range(probes):
                pos = lo + k * step
                if pos >= min(frames, int((b + 1) * per)):
                    break
                w.setpos(pos)
                m = max(m, peak_of(w.readframes(probe), ch, width))
            out.append(round(min(1.0, m), 3))
    return {"peaks": out, "duration": frames / rate}


def peak_of(raw: bytes, ch: int, width: int) -> float:
    if width == 2:
        a = array.array("h", raw[: len(raw) - len(raw) % 2])
        if sys.byteorder == "big":
            a.byteswap()
        return max((abs(v) for v in a), default=0) / 32768
    if width == 4:
        a = array.array("i", raw[: len(raw) - len(raw) % 4])
        return max((abs(v) for v in a), default=0) / 2147483648
    m = 0
    for i in range(0, len(raw) - 2, 3 * ch):
        m = max(m, abs(int.from_bytes(raw[i : i + 3], "little", signed=True)))
    return m / 8388608


def ffmpeg_peaks(p: Path) -> dict:
    dur = duration(p) or 0
    rate = 400  # downsampled mono is plenty for an overview
    try:
        raw = subprocess.run(
            [ffmpeg(), "-v", "quiet", "-i", str(p), "-ac", "1", "-ar", str(rate), "-f", "s16le", "-"],
            capture_output=True,
            timeout=600,
        ).stdout
    except (OSError, subprocess.TimeoutExpired) as e:
        print(f"No waveform for {p.name}: {e}", flush=True)
        return {"peaks": [], "duration": dur}
    a = array.array("h", raw)
    if sys.byteorder == "big":
        a.byteswap()
    n = len(a)
    if not n:
        return {"peaks": [], "duration": dur}
    per = max(1, n // PEAKS)
    out = [round(max(abs(v) for v in a[i : i + per]) / 32768, 3) for i in range(0, n, per)]
    return {"peaks": out[:PEAKS], "duration": dur or n / rate}


def fine_peaks(p: Path) -> dict:
    """Peaks to zoom into, as base64 bytes where 255 stands for `top`. Reads the whole file, so only once per version."""
    cache = CACHE / f"fine-{key_for(p)}.json"
    hit = read_cache(cache, None)
    if hit:
        return hit
    result = packed(every_peak(p))
    if result["levels"]:  # never cache an empty result, ffmpeg may show up later
        write_json(cache, result)
    return result


def fine_part(p: Path, start: float, length: float) -> dict:
    """The same for a part. It is there at once, while all of a long recording takes a while."""
    return packed(every_peak(p, "-ss", str(start), "-t", str(length)))


def packed(found: list[int]) -> dict:
    if not found:
        return {"levels": "", "top": 0, "seconds": FINE}
    top = max(sorted(found)[int(len(found) * 0.999)], 1)  # a single knock must not cost the speech its detail
    levels = bytes(min(255, round(v * 255 / top)) for v in found)
    return {"levels": base64.b64encode(levels).decode(), "top": round(top / 32768, 5), "seconds": FINE}


def every_peak(p: Path, *part: str) -> list[int]:
    """The loudest sample of every step of FINE seconds; empty without ffmpeg or if it cannot read the file."""
    ff = ffmpeg()
    if not ff:
        return []
    step = int(FINE_RATE * FINE)
    out = []
    command = [ff, "-v", "quiet", *part, "-i", str(p), "-vn", "-ac", "1", "-ar", str(FINE_RATE), "-f", "s16le", "-"]
    try:
        with subprocess.Popen(command, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE) as run:
            while raw := run.stdout.read(FINE_RATE * 2 * 60):  # a minute at a time, recordings can be hours long
                a = array.array("h", raw)
                if sys.byteorder == "big":
                    a.byteswap()
                out += [max(max(a[i : i + step]), -min(a[i : i + step])) for i in range(0, len(a), step)]
    except OSError as e:
        print(f"No fine waveform for {p.name}: {e}", flush=True)
        return []
    return out if run.returncode == 0 else []
