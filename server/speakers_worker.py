"""Tells the voices of a recording apart. Runs in the Whisper environment (numpy, scipy, Resemblyzer).

    <python> server/speakers_worker.py <plan.json>

The plan has "audio", "ffmpeg", "out" and "pieces": [[start, end], …], short stretches that one
person speaks. Every piece gets a voice fingerprint (Resemblyzer, Apache-2.0, the model is inside
the package), and similar fingerprints form one voice. Writes one voice number per piece, counted
in order of appearance, to "out".
"""

from __future__ import annotations

import json
import os
import subprocess
import sys

import numpy as np
from scipy.cluster.hierarchy import fcluster, linkage

from speech_groups import enough

RATE = 16000  # what the voice model expects
CLEAR = 1.5  # seconds a piece needs for a reliable fingerprint
ALIKE = 0.72  # similarity (cosine) from which two groups are the same voice


def main(plan_file: str) -> None:
    with open(plan_file, encoding="utf-8") as f:
        plan = json.load(f)
    pieces = np.array(plan["pieces"], dtype=float).reshape(-1, 2)
    prints = fingerprints(read_audio(plan["ffmpeg"], plan["audio"]), pieces)
    voices = tell_apart(prints, pieces[:, 1] - pieces[:, 0], pieces[1:, 0] - pieces[:-1, 1])
    with open(plan["out"], "w", encoding="utf-8") as f:
        json.dump(voices, f)


def read_audio(ffmpeg: str, path: str) -> np.ndarray:
    command = [ffmpeg, "-v", "error", "-i", path, "-ac", "1", "-ar", str(RATE), "-f", "s16le", "-"]
    return np.frombuffer(subprocess.run(command, stdout=subprocess.PIPE, check=True).stdout, dtype=np.int16)


def fingerprints(audio: np.ndarray, pieces: np.ndarray) -> np.ndarray:
    # Resemblyzer's model file is older than PyTorch's safe format. It comes with the package itself,
    # and this process loads nothing else.
    os.environ["TORCH_FORCE_NO_WEIGHTS_ONLY_LOAD"] = "1"
    from resemblyzer import VoiceEncoder
    from resemblyzer.audio import normalize_volume

    encoder = VoiceEncoder("cpu", verbose=False)
    prints = np.zeros((len(pieces), 256), dtype=np.float32)
    for i, (start, end) in enumerate(pieces):
        sound = audio[int(start * RATE) : int(end * RATE)].astype(np.float32) / 32768
        if sound.any():  # silence has no voice
            prints[i] = encoder.embed_utterance(normalize_volume(sound, -30, increase_only=True))
    return prints


def tell_apart(prints: np.ndarray, seconds: np.ndarray, gaps: np.ndarray | None = None) -> list[int | None]:
    """Learn voices from clear pieces. Resolve short, ambiguous answers only with nearby evidence."""
    if not len(prints):
        return []
    clear = np.flatnonzero((seconds >= CLEAR) & prints.any(axis=1))
    if len(clear) < 2:
        return [0 if row.any() else None for row in prints]
    groups = fcluster(linkage(prints[clear], "average", metric="cosine"), 1 - ALIKE, "distance")
    voices = np.array([centre(prints[clear[groups == g]]) for g in people(groups, seconds[clear])])
    scores = prints @ voices.T
    best = scores.argmax(axis=1)
    best[~prints.any(axis=1)] = -1
    if len(voices) > 1:
        top = np.sort(scores, axis=1)
        unsure = (seconds < CLEAR) & ((top[:, -1] < 0.55) | (top[:, -1] - top[:, -2] < 0.06))
        anchors = np.where((top[:, -1] >= ALIKE) & ~unsure, best, -1)
        best[unsure] = -1
        for i in np.flatnonzero(unsure):
            if gaps is None or i == 0 or i + 1 == len(best) or max(gaps[i - 1], gaps[i]) > 0.5:
                continue
            left, right = anchors[i - 1], anchors[i + 1]
            # Require two independent anchors. An inferred label never backs another guess.
            if left >= 0 and left == right and scores[i, left] >= max(0.45, top[i, -1] - 0.06):
                best[i] = left
    return in_order(best)


def people(groups: np.ndarray, seconds: np.ndarray) -> list[int]:
    """The groups that speak long enough to be a person; the largest one always is."""
    spoken = {g: seconds[groups == g].sum() for g in np.unique(groups)}
    threshold = enough(seconds.sum())
    return [g for g, s in spoken.items() if s >= threshold or s == max(spoken.values())]


def centre(prints: np.ndarray) -> np.ndarray:
    mean = prints.mean(axis=0)
    return mean / np.linalg.norm(mean)


def in_order(voices: np.ndarray) -> list[int | None]:
    """Numbers the voices by their first appearance."""
    number: dict[int, int] = {}
    return [number.setdefault(int(v), len(number)) if v >= 0 else None for v in voices]


if __name__ == "__main__":
    main(sys.argv[1])
