"""The cut list: a text file with every clip, its place and its source."""

from __future__ import annotations

import time
from pathlib import Path

from .names import hms, short
from .wav import RATE


def cut_list(result, srcs, lanes, events, texts) -> str:
    L = [
        f"{result['title']} - rough cut",
        f"Exported {time.strftime('%Y-%m-%d %H:%M')} by ScriptToPod",
        "",
        f"Length {hms(result['duration'])}  ·  48 kHz / 24-bit  ·  {len(result['tracks'])} track(s)  ·  "
        f"{result['clips']} clip(s)  ·  {result['gaps']} gap(s) for script text",
        "",
    ]
    L.append("FILES")
    if result["files"].get("aaf"):
        L.append(f"  {Path(result['files']['aaf']).name}  (open in Pro Tools, Logic, Nuendo, Resolve ...; recordings embedded in full)")
    for t in result["tracks"]:
        L.append(f"  Tracks/{Path(t['file']).name}  ({'mono' if t['channels'] == 1 else 'stereo'})")
    L.append(f"  {Path(result['files']['mix']).name}  (everything in a row, to listen through)")
    L.append("  All tracks start at 00:00:00 and have exactly the same length.")
    L += ["", "CHECKS"] + [f"  {k}: {v}" for k, v in result["checks"].items()]
    if result["warnings"]:
        L += ["", "PLEASE LOOK AT"] + [f"  - {w}" for w in result["warnings"]]
    L += ["", "TIMELINE", "  position      length    track / source in -> out"]
    rows = [(e["pos"], "clip", e) for e in events] + [(t["pos"], "text", t) for t in texts]
    last_clip = None
    for pos, kind, x in sorted(rows, key=lambda r: (r[0], r[1] == "clip")):
        if kind == "text":
            L.append(f"  {hms(pos / RATE)}  {x['length'] / RATE:7.2f}s  [script] {short(x['text'], 90)}")
            continue
        s = srcs[x["source"]]
        head = f"clip {x['clip']}" if x["clip"] != last_clip else "  cut"
        last_clip = x["clip"]
        L.append(
            f"  {hms(pos / RATE)}  {x['length'] / RATE:7.2f}s  {head:>7}  {lanes[x['lane']]['no']:02d} "
            f"{s['name']}  {hms(x['start'] / RATE)} -> {hms((x['start'] + x['length']) / RATE)}"
            + (f"  \u201c{short(x['text'], 50)}\u201d" if head.startswith("clip") else "")
        )
    return "\n".join(L) + "\n"
