#!/usr/bin/env python3
"""Rough cut for the audio editor: AAF + one WAV per track + a mix WAV + a cut list.

    python export_worker.py plan.json

Runs as a separate process (like whisper_worker.py) so it can use a Python that has
pyaaf2 installed. Without pyaaf2 it still writes the WAVs and the cut list.

plan.json:
  {"title": str, "out": folder, "ffmpeg": path,
   "items": [{"type": "text", "text": str},
             {"type": "clip", "source": path, "name": str, "speaker": str|null,
              "text": str, "parts": [[start, end], ...]}]}

Timeline rules
- 48 kHz, 24-bit. Every recording keeps its channel count (mono or stereo).
- Clip parts (cuts inside a clip) follow each other without a gap.
- Script text between clips becomes silence of its estimated reading time
  (150 words per minute, at least 0.5 s), so the host can be recorded into it.
- Every position is an integer sample count; nothing accumulates rounding error.
- Each recording (and each speaker within it) gets its own track.
- The AAF embeds the full recordings, so both edges of every clip can be extended.
"""

from __future__ import annotations

import json
import shutil
import sys
from pathlib import Path

from export.aaf import aaf_lengths, load_aaf2, write_aaf
from export.checks import check_drift, check_sync, duplicates_check, find_same_audio
from export.cut_list import cut_list
from export.names import safe
from export.progress import step
from export.sources import check_space, convert_sources, read_sources
from export.timeline import find_repeats, timeline
from export.tracks import write_mix, write_tracks
from export.wav import RATE, wav_params


def build(plan: dict) -> dict:
    out = Path(plan["out"])
    title = plan.get("title") or "Rough cut"
    clips = [it for it in plan["items"] if it.get("type") == "clip"]
    if not clips:
        raise ValueError("The script contains no clips yet. Drag passages from a recording into it first.")
    media = out / ".media"
    media.mkdir(parents=True, exist_ok=True)

    step("Reading recordings")
    srcs = read_sources(plan["ffmpeg"], clips)
    check_space(srcs, out)
    convert_sources(plan["ffmpeg"], srcs, media)
    checks, warnings = check_drift(srcs)

    step("Checking for duplicates")
    same = find_same_audio(srcs)
    events, texts, lanes, lane_keys, total, timeline_warnings = timeline(plan["items"], srcs)
    repeats, repeat_warnings = find_repeats(events, srcs)
    warnings += same + timeline_warnings + repeat_warnings
    checks["duplicates"] = duplicates_check(len(repeats), len(same))

    step("Writing tracks")
    write_tracks(out / "Tracks", srcs, lanes, lane_keys, events, total)
    step("Writing the mix")
    mix = out / f"{safe(title)} - Mix.wav"
    write_mix(mix, srcs, events, total)
    files = {"mix": str(mix)}
    lengths = {lanes[k]["name"]: wav_params(Path(lanes[k]["file"]))[3] for k in lane_keys}
    lengths["Mix"] = wav_params(mix)[3]

    aaf2 = load_aaf2()
    if aaf2:
        step("Writing the AAF")
        aaf_path = out / f"{safe(title)}.aaf"
        write_aaf(aaf2, aaf_path, title, srcs, lanes, lane_keys, events, total)
        files["aaf"] = str(aaf_path)
        lengths.update(aaf_lengths(aaf2, aaf_path, len(srcs)))
        checks["aaf"] = f"ok: {len(lane_keys)} track(s), {len(srcs)} recording(s) embedded in full"
    else:
        checks["aaf"] = "skipped: pyaaf2 is not installed (run the setup again)"
        warnings.append(
            "No AAF written: pyaaf2 is missing. Run 'Setup ScriptToPod.command' once, then export again. "
            "The track WAVs are there and line up from 00:00:00."
        )

    step("Checking")
    checks["sync"] = check_sync(lengths, total)
    shutil.rmtree(media, ignore_errors=True)

    result = {
        "title": title,
        "folder": str(out),
        "duration": total / RATE,
        "files": files,
        "tracks": [{key: lanes[k][key] for key in ("no", "name", "file", "channels")} for k in lane_keys],
        "clips": len(clips),
        "regions": len(events),
        "gaps": len(texts),
        "checks": checks,
        "warnings": warnings,
    }
    (out / "Cut list.txt").write_text(cut_list(result, srcs, lanes, events, texts), "utf-8")
    files["cutlist"] = str(out / "Cut list.txt")
    (out / "export.json").write_text(json.dumps(result, ensure_ascii=False, indent=1), "utf-8")
    return result


def main() -> None:
    plan = json.loads(Path(sys.argv[1]).read_text("utf-8"))
    out = Path(plan["out"])
    try:
        result = build(plan)
        (out / ".result.json").write_text(json.dumps(result, ensure_ascii=False), "utf-8")
    except Exception as e:  # noqa: BLE001
        shutil.rmtree(out / ".media", ignore_errors=True)
        print("ERROR " + str(e), flush=True)
        sys.exit(1)


if __name__ == "__main__":
    main()
