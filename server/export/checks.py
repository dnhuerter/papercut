"""Checks whose result is shown after the export: lengths, sample rates, duplicates, sync."""

from __future__ import annotations

from .names import hms
from .wav import RATE, pcm_hash

DRIFT_WARN = 0.02  # seconds between declared and decoded length


def check_drift(srcs: dict):
    """Header length vs what actually decodes, and resampling."""
    warnings: list[str] = []
    for s in srcs.values():
        if s["declared"] is not None and abs(s["declared"] - s["decoded"]) > DRIFT_WARN:
            diff = s["decoded"] - s["declared"]
            warnings.append(
                f"Drift: {s['name']} says it is {hms(s['declared'])} long but decodes to {hms(s['decoded'])} "
                f"({diff:+.3f} s). Players that trust the header can drift by up to that much towards the end. "
                "The export uses the decoded audio, the same as the transcript."
            )
    resampled = [f"{s['name']} ({s['rate']} Hz)" for s in srcs.values() if s["rate"] != RATE]
    checks = {
        "drift": (
            f"warning: {len(warnings)} recording(s) with a length mismatch" if warnings else "ok: every recording decodes to its stated length"
        ),
        "sample_rate": ("converted to 48 kHz, sample-exact: " + ", ".join(resampled) if resampled else "ok: every recording is 48 kHz"),
    }
    return checks, warnings


def find_same_audio(srcs: dict) -> list:
    """Names of recordings that hold exactly the same audio, one warning per group."""
    by_hash: dict[str, list[str]] = {}
    for s in srcs.values():
        by_hash.setdefault(pcm_hash(s["wav"]), []).append(s["name"])
    return ["Duplicate recording: " + " and ".join(names) + " contain exactly the same audio." for names in by_hash.values() if len(names) > 1]


def duplicates_check(repeats: int, same: int) -> str:
    found = []
    if repeats:
        found.append(f"{repeats} passage(s) used twice")
    if same:
        found.append(f"{same} duplicate recording(s)")
    return "warning: " + "; ".join(found) if found else "ok: no passage used twice, no duplicate recordings"


def check_sync(lengths: dict, total: int) -> str:
    off = {k: v for k, v in lengths.items() if v != total}
    if off:
        raise ValueError("Track check failed, lengths differ: " + ", ".join(f"{k} {v}" for k, v in off.items()))
    return f"ok: tracks, mix and AAF ({len(lengths)} in all) are exactly {total} samples ({hms(total / RATE)}) long"
