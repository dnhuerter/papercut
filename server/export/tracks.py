"""Writes the WAVs: one per track, and the mix."""

from __future__ import annotations

import wave
from pathlib import Path

from .names import safe
from .wav import RATE, WIDTH, copy, open_wav, silence


def write_tracks(folder: Path, srcs: dict, lanes: dict, lane_keys: list, events: list, total: int) -> None:
    """One WAV per track, all exactly `total` samples long."""
    folder.mkdir(exist_ok=True)
    for k in lane_keys:
        lane = lanes[k]
        ch = lane["channels"]
        path = folder / f"{lane['no']:02d} {safe(lane['name'])}.wav"
        with wave.open(str(path), "wb") as w, open_wav(srcs[lane["source"]]["wav"]) as r:
            w.setparams((ch, WIDTH, RATE, 0, "NONE", "not compressed"))
            cur = 0
            for e in events:
                if e["lane"] != k:
                    continue
                silence(w, (e["pos"] - cur) * ch)
                copy(r, w, e["start"], e["length"])
                cur = e["pos"] + e["length"]
            silence(w, (total - cur) * ch)
        lane["file"] = str(path)


def write_mix(path: Path, srcs: dict, events: list, total: int) -> None:
    """Everything in a row, stereo."""
    readers = {}
    try:
        with wave.open(str(path), "wb") as w:
            w.setparams((2, WIDTH, RATE, 0, "NONE", "not compressed"))
            cur = 0
            for e in events:
                silence(w, (e["pos"] - cur) * 2)
                r = readers.get(e["source"]) or readers.setdefault(e["source"], open_wav(srcs[e["source"]]["wav"]))
                copy(r, w, e["start"], e["length"], stereo=srcs[e["source"]]["channels"] == 1)
                cur = e["pos"] + e["length"]
            silence(w, (total - cur) * 2)
    finally:
        for r in readers.values():
            r.close()
