"""Find parallel mono WAVs from one take and sample their envelopes at the same times."""

from __future__ import annotations

import hashlib
import math
import re
import sys
import wave
from pathlib import Path

import audio
import files

NUMBERED = re.compile(r"(.+?[_ -])\d+(#\d+)?$")
PROBES = 12


def parallel(p: Path) -> tuple[Path, ...]:
    """Only matching track numbers in the same folder, with exactly the same sample clock and length."""
    take = NUMBERED.fullmatch(p.stem)
    if not take or p.suffix.lower() != ".wav":
        return ()
    info = audio.wav_info(p)
    if not info or info["channels"] != 1 or info["width"] not in (2, 3, 4):
        return ()
    others = []
    try:
        for path in p.parent.iterdir():
            match = NUMBERED.fullmatch(path.stem)
            if path == p or not match or match.groups() != take.groups() or path.suffix.lower() != ".wav":
                continue
            if path.is_symlink() or not files.allowed(path) or files.only_in_icloud(path) or not path.is_file():
                continue
            if audio.wav_info(path) == info:
                others.append(path)
    except OSError:
        return ()
    return tuple(sorted(others))


def version(p: Path) -> str:
    """Search results depend on the neighbouring recordings as well as this one."""
    try:
        keys = [files.key_for(path) for path in parallel(p)]
        if keys:
            return hashlib.sha256("".join([files.key_for(p), *keys]).encode()).hexdigest()[:20]
    except OSError:
        pass
    return ""


def envelope(p: Path, spans: tuple[tuple[float, float], ...]) -> list[list[float]]:
    """Short probes across each phrase, measured in dB. No need to decode hours into memory."""
    with wave.open(str(p), "rb") as wav:
        rate, width = wav.getframerate(), wav.getsampwidth()
        step = max(1, rate // 100)
        result = []
        for start, end in spans:
            row = []
            for i in range(PROBES):
                pos = int((start + (end - start) * (i + 0.5) / PROBES) * rate)
                wav.setpos(max(0, min(pos, wav.getnframes())))
                row.append(peak(wav.readframes(step), width))
            result.append(row)
        return result


def peak(raw: bytes, width: int) -> float:
    """The upper 16 bits of every fourth sample are sufficient for comparing levels."""
    if not raw:
        return -96.0
    data = bytearray(2 * ((len(raw) // width + 3) // 4))
    low = 0 if sys.byteorder == "little" else 1
    data[low::2] = raw[width - 2 :: width * 4]
    data[1 - low :: 2] = raw[width - 1 :: width * 4]
    values = memoryview(data).cast("h")
    return 20 * math.log10(max(1, max(values), -min(values)) / 32768)
