"""The state of the service, and the user's scripts with their backups."""

from __future__ import annotations

import audio
import jobs
import originals
import state_store
import whisper_speed
from files import EXPORTS, ROOT, roots
from whisper_setup import whisper_setup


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


def get_state(query):
    return state_store.read(query.get("versioned") == "1")


def post_original(request: dict) -> dict:
    return {"key": originals.keep(request.get("data"))}


def put_state(request: dict) -> dict:
    return state_store.save(request)
