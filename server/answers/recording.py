"""One recording: its transcript, waveform, markers and speakers."""

from __future__ import annotations

import audio
import jobs
import levels
import places
import speakers
import transcripts
from files import read_json, write_json
from params import Refused, folder_param, recording_param

LONGEST_PART = 600  # seconds


def get_recording(q: dict) -> dict:
    p = recording_param(q)
    places.remember(p)
    return {
        "path": str(p),
        "name": p.name,
        "job": jobs.running(str(p)),
        "duration": audio.duration(p),
        "transcript": speakers.load(p, unfiltered=q.get("allWords") == "1"),
        "minimumDb": levels.minimum(p),
        "markers": read_json(places.markers_file(p), []),
    }


def get_peaks(q: dict) -> dict:
    return audio.peaks(recording_param(q))


def get_fine_peaks(q: dict) -> dict:
    """All of it, or `length` seconds from `from` on."""
    p = recording_param(q)
    if "from" not in q:
        return audio.fine_peaks(p)
    try:
        start, length = float(q["from"]), float(q["length"])
    except (KeyError, ValueError) as e:
        raise Refused("Not a part of a recording") from e
    if not (start >= 0 and 0 < length <= LONGEST_PART):
        raise Refused("Not a part of a recording")
    return audio.fine_part(p, start, length)


def put_markers(q: dict) -> dict:
    write_json(places.markers_file(recording_param(q)), q.get("markers", []))
    return {"ok": True}


def post_moved(q: dict) -> dict:
    """Where the recordings of clips are now, if their folder was moved. `folder`: the one the user is looking at."""
    paths = [str(path) for path in q.get("paths") or []]
    return {"moved": places.find(paths, folder_param({"path": q["folder"]}) if q.get("folder") else None)}


def post_speakers(q: dict) -> dict:
    p = recording_param(q)
    if not transcripts.transcript_path(p):
        raise Refused("Transcribe the recording first", 409)
    return {"job": speakers.start(p)}


def put_speakers(q: dict) -> dict:
    speakers.rename(recording_param(q), str(q["from"]), str(q["to"]))
    return {"ok": True}


def put_level(q: dict) -> dict:
    p = recording_param(q)
    if "minimumDb" not in q:
        raise Refused("Missing minimum level")
    try:
        levels.choose(p, q["minimumDb"])
    except ValueError as error:
        raise Refused(str(error)) from error
    return get_recording(q)
