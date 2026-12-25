"""The AI voice of the table read: speaking a line, and the line's sound."""

from __future__ import annotations

from pathlib import Path

import voice
from params import Refused

LONGEST = 5000  # characters; several minutes, far more than a paragraph of a script


def post_voice(q: dict) -> dict:
    """Speaks a line. The key leads to its sound."""
    text, name = str(q.get("text") or "").strip(), q.get("voice")
    if name not in voice.VOICES:
        raise Refused("Unknown voice")
    if not text or len(text) > LONGEST:
        raise Refused(f"The voice reads 1 to {LONGEST} characters at a time")
    if not voice.command():
        raise Refused(voice.NO_VOICE, 409)
    return {"key": voice.speak(text, name)}


def spoken_line(q: dict) -> Path:
    file = voice.spoken_file(q.get("key") or "")
    if not file:
        raise Refused("This line has not been spoken yet", 404)
    return file
