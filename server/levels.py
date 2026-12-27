"""A reversible minimum speech level for one recording. The original transcript and audio stay intact."""

from __future__ import annotations

import base64
from pathlib import Path

import audio
import files
from speech_groups import groups

PADDING = 0.08  # word boundaries from Whisper are approximate
MIN_SOUND = 0.04  # one loud click is not a voice


def setting(p: Path) -> Path:
    return files.DATA / "levels" / f"{files.key_for(p)}.json"


def minimum(p: Path) -> int | None:
    return files.read_json(setting(p), None)


def choose(p: Path, db: int | None) -> None:
    if db is not None:
        if type(db) is not int or not -60 <= db <= -12:
            raise ValueError("Choose a level between -60 and -12 dBFS.")
        if not audio.fine_peaks(p)["levels"]:
            raise ValueError("Could not measure this recording. Check ffmpeg.")
    files.write_json(setting(p), db)


def audible(words: list[list], peaks: dict, db: int) -> list[list]:
    """Count 10 ms peaks above the threshold, keeping word times in the original recording."""
    if not peaks["levels"]:
        return words
    step, top = peaks["seconds"], peaks["top"]
    threshold = 10 ** (db / 20)
    above = bytes(i * top / 255 >= threshold for i in range(256))
    sound = base64.b64decode(peaks["levels"]).translate(above)

    def spoken(start: float, end: float) -> bool:
        first = max(0, round((start - PADDING) / step))
        last = round((end + PADDING) / step)
        return sound.count(1, first, last) >= max(round(MIN_SOUND / step), (last - first) * 0.1)

    return [w for group in groups(words) if spoken(group[0][1], group[-1][2]) for w in group]
