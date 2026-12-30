"""Detect microphone bleed by comparing simultaneous speech across a take. No fixed gain or speaker count."""

from __future__ import annotations

import math
import wave
from functools import lru_cache
from pathlib import Path
from statistics import mean

import tracks
from files import key_for
from speech_groups import groups

MIN_SEPARATION = 16  # dB between the two speech levels on this track
DOMINANCE = 10  # dB louder on the other microphone
MIN_MATCHES = 12  # matching speech contours before trusting a second track


def boundary(levels: list[float]) -> float | None:
    """Separate direct and distant speech only if both groups have enough examples."""
    speech = sorted(x for x in levels if x > -70)
    if len(speech) < 2 * MIN_MATCHES:
        return None
    low, high = speech[len(speech) // 10], speech[9 * len(speech) // 10]
    for _ in range(10):
        split = (low + high) / 2
        quiet = [x for x in speech if x < split]
        if min(len(quiet), len(speech) - len(quiet)) < MIN_MATCHES:
            return None
        low, high = mean(quiet), mean(speech[len(quiet) :])
    return (low + high) / 2 if high - low >= MIN_SEPARATION else None


def similarity(a: list[float], b: list[float]) -> float:
    """Correlation of the two loudness contours, independent of gain."""
    x, y = sum(a) / len(a), sum(b) / len(b)
    spread = sum((v - x) ** 2 for v in a) * sum((v - y) ** 2 for v in b)
    if not spread:
        return 0
    return sum((u - x) * (v - y) for u, v in zip(a, b)) / math.sqrt(spread)


@lru_cache(maxsize=16)
def analyse(take: tuple[tuple[Path, str], ...], spans: tuple[tuple[float, float], ...]) -> tuple[set[int], set[int]]:
    local = tracks.envelope(take[0][0], spans)
    # Ignore the highest probe, which may be an isolated click.
    loudness = [sorted(row)[-2] for row in local]
    split = boundary(loudness)
    if split is None:
        return set(), set()
    quiet = {i for i, level in enumerate(loudness) if level < split}
    bleed = set()
    for path, _ in take[1:]:
        other = tracks.envelope(path, spans)
        matches = {i: similarity(local[i], other[i]) for i in quiet if sorted(other[i])[-2] - loudness[i] >= DOMINANCE}
        strong = sum(score >= 0.5 for score in matches.values())
        if strong >= MIN_MATCHES and strong * 2 >= len(matches):
            bleed.update(i for i, score in matches.items() if score >= 0.25)
    return bleed, quiet if bleed else set()


def separate(p: Path, words: list[list]) -> tuple[list[list], set[float]]:
    """Keep ambiguous quiet speech in the text, without using it to establish extra voices."""
    if len(words) < 2 * MIN_MATCHES or any(w[3] for w in words):
        return words, set()
    peers = tracks.parallel(p)
    if not peers:
        return words, set()
    phrases = list(groups(words))
    spans = tuple((g[0][1], g[-1][2]) for g in phrases)
    try:
        take = tuple((path, key_for(path)) for path in (p, *peers))
        bleed, quiet = analyse(take, spans)
    except (OSError, EOFError, wave.Error):
        return words, set()
    kept = [w for i, g in enumerate(phrases) if i not in bleed for w in g]
    return kept, {w[1] for i in quiet - bleed for w in phrases[i]}
