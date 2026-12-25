"""The state of the service, and the user's scripts with their backups."""

from __future__ import annotations

import time

import audio
import jobs
import whisper_speed
from files import DATA, EXPORTS, ROOT, STATE, read_json, roots, write_json
from params import Refused
from whisper_setup import whisper_setup

BACKUPS = DATA / "backups"
BACKUPS_KEPT = 48  # one per hour


def get_health(_) -> dict:
    return {
        "ok": True,
        "whisper": bool(whisper_setup()),
        "speed": whisper_speed.status(),
        "ffmpeg": bool(audio.ffmpeg()),
        "busy": jobs.busy(),
        "roots": [str(r) for r in roots()],
        "home": str(ROOT),
        "exports": str(EXPORTS),
    }


def get_state(_):
    return read_json(STATE, None)


def put_state(state: dict) -> dict:
    if not isinstance(state, dict) or not isinstance(state.get("scripts"), list):
        raise Refused("Invalid state")
    write_json(STATE, state)
    backup(state)
    return {"ok": True}


def backup(state: dict) -> None:
    """Keep one backup per hour."""
    file = BACKUPS / time.strftime("state-%Y%m%d-%H.json")
    if file.exists():
        return
    write_json(file, state)
    for old in sorted(BACKUPS.glob("state-*.json"))[:-BACKUPS_KEPT]:
        old.unlink()
