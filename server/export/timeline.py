"""Where every clip goes, in samples. Pure: no files are read or written.

Unit-tested in tests/test_export_worker.py.
"""

from __future__ import annotations

from pathlib import Path

from .names import hms, short, speaker_label
from .wav import RATE

WPM = 150
MIN_GAP = 0.5
REPEAT_MIN = 0.5  # seconds of overlap that count as the same passage used twice


def timeline(items: list, srcs: dict):
    """Place the script on the timeline, in samples. Pure: no files are read or written.

    srcs maps a source path to {"name", "channels", "frames"} (frames = decoded length).
    Returns (events, texts, lanes, lane_keys, total, warnings).
    """
    warnings: list[str] = []
    events = []  # {pos, length, source, start, lane, clip}
    texts = []  # moderation gaps
    lanes: dict[tuple, dict] = {}
    pos = 0
    clip_no = 0
    for it in items:
        if it.get("type") == "text":
            words = len((it.get("text") or "").split())
            if not words:
                continue
            gap = round(max(MIN_GAP, words * 60 / WPM) * RATE)
            texts.append({"pos": pos, "length": gap, "text": it["text"].strip()})
            pos += gap
            continue
        clip_no += 1
        s = srcs[it["source"]]
        key = (it["source"], it.get("speaker") or None)
        if key not in lanes:
            spk = speaker_label(it.get("speaker"))
            lanes[key] = {"name": Path(s["name"]).stem + (f" · {spk}" if spk else ""), "source": it["source"], "channels": s["channels"]}
        parts = it.get("parts") or []
        for a, b in parts:
            start, end = round(float(a) * RATE), round(float(b) * RATE)
            if end > s["frames"]:
                warnings.append(
                    f"Clip {clip_no} ({short(it.get('text', ''), 40)}) ends "
                    f"{(end - s['frames']) / RATE:.2f} s after the end of {s['name']}; shortened."
                )
                end = s["frames"]
            if end - start <= 0:
                continue
            events.append(
                {"pos": pos, "length": end - start, "source": it["source"], "start": start, "lane": key, "clip": clip_no, "text": it.get("text", "")}
            )
            pos += end - start
    total = pos
    if not events:
        raise ValueError("The clips in this script contain no audio.")
    lane_keys = sorted(lanes, key=lambda k: (list(srcs).index(k[0]), k[1] or ""))
    for n, k in enumerate(lane_keys, 1):
        lanes[k]["no"] = n
    return events, texts, lanes, lane_keys, total, warnings


def find_repeats(events: list, srcs: dict):
    """Pairs of clips that use at least REPEAT_MIN seconds of the same recording."""
    warnings: list[str] = []
    repeats = []
    for i, e in enumerate(events):
        for f in events[i + 1 :]:
            if f["source"] != e["source"] or f["clip"] == e["clip"]:
                continue
            ov = min(e["start"] + e["length"], f["start"] + f["length"]) - max(e["start"], f["start"])
            if ov >= REPEAT_MIN * RATE:
                pair = (e["clip"], f["clip"])
                if pair in [r[0] for r in repeats]:
                    continue
                repeats.append((pair, ov))
                warnings.append(
                    f"Used twice: clip {e['clip']} and clip {f['clip']} share {ov / RATE:.1f} s of "
                    f"{srcs[e['source']]['name']} (from {hms(max(e['start'], f['start']) / RATE, False)}). "
                    f"\u201c{short(f['text'], 50)}\u201d"
                )
    return repeats, warnings
