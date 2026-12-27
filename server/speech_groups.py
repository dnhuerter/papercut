"""Short stretches of speech used for both level checks and speaker recognition."""

from __future__ import annotations

from typing import Iterator

LONGEST = 6  # seconds, so that a piece rarely holds two voices
PAUSE = 0.5


def groups(words: list[list]) -> Iterator[list[list]]:
    """Do not cut a quiet syllable out of a clearly spoken sentence."""
    group = []
    for word in words:
        if group:
            text, _, end, speaker = group[-1]
            if word[3] != speaker or text.endswith((".", "?", "!", "…")) or word[1] - end > PAUSE or word[2] - group[0][1] > LONGEST:
                yield group
                group = []
        group.append(word)
    if group:
        yield group


def enough(seconds: float) -> float:
    """Minimum speech to count an automatic voice, also after filtering out bleed."""
    return min(0.04 * seconds, 20)
