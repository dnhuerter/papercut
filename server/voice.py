"""The AI voice of the table read. Every spoken line is kept, so the next table read starts at once.

The model is Kartoffel-TinyVoca (German). voice_worker.py runs it in the Whisper environment.
"""

from __future__ import annotations

import hashlib
import os
import re
import sys
import time
from pathlib import Path

from files import CACHE, DATA, ROOT
from helper import Helper
from whisper_setup import whisper_setup

FOLDER = ROOT / "models" / "kartoffel-tinyvoca-0.6"  # from get_voice.sh
VOICES = ("m22", "f01")
STAND_IN = os.environ.get("SCRIPTTOPOD_VOICE_WORKER")  # for the tests: a worker that needs no model
NO_VOICE = "The table read needs its AI voice. Run 'Setup ScriptToPod.command' once more."
SPOKEN = CACHE / "voice"
LOG = DATA / "voice.log"
KEPT = 30 * 24 * 3600  # seconds a line stays after it was last used


def command() -> list[str] | None:
    """What starts the worker. None while the model or the Whisper environment is missing."""
    if STAND_IN:
        return [sys.executable, STAND_IN]
    setup = whisper_setup()
    if not setup or not FOLDER.is_dir():
        return None
    return [setup["python"], str(ROOT / "server" / "voice_worker.py"), str(FOLDER)]


_helper = Helper("The AI voice", lambda: command(), lambda: LOG)
stop = _helper.stop


def speak(text: str, voice: str) -> str:
    """The key of the spoken line, from the cache if it is there."""
    key = hashlib.sha1(f"{FOLDER.name}|{voice}|{text}".encode()).hexdigest()
    file = SPOKEN / f"{key}.wav"
    if file.exists():
        file.touch()  # still in use
    else:
        SPOKEN.mkdir(parents=True, exist_ok=True)
        forget_old()
        _helper.ask({"text": text, "voice": voice, "out": str(file)})
    return key


def forget_old() -> None:
    for file in SPOKEN.glob("*.wav"):
        if time.time() - file.stat().st_mtime > KEPT:
            file.unlink()


def spoken_file(key: str) -> Path | None:
    file = SPOKEN / f"{key}.wav"
    return file if re.fullmatch(r"[0-9a-f]{40}", key) and file.exists() else None
