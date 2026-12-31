"""The AI voices of the table read. Every spoken line is kept, so the next table read starts at once.

German is spoken by Kartoffel-TinyVoca, English by Phonon. Each has its own worker in the Whisper environment.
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

VOICES = ("m22", "f01")  # the male and the female voice, as scripts name them
FOLDER = ROOT / "models" / "kartoffel-tinyvoca-0.6"  # from get_voice.sh
ENGLISH_FOLDER = ROOT / "models" / "phonon-31m-en"  # from get_english_voice.sh
ENGLISH = {"m22": "russell", "f01": "harper"}
WORKERS = {"de": ("voice_worker.py", FOLDER), "en": ("voice_english_worker.py", ENGLISH_FOLDER)}
STAND_IN = os.environ.get("SCRIPTTOPOD_VOICE_WORKER")  # for the tests: a worker that needs no model
NO_VOICE = "The table read needs its AI voices. Run 'Setup Papercut.command' once more."
SPOKEN = CACHE / "voice"
LOG = DATA / "voice.log"
ENGLISH_LOG = DATA / "voice-english.log"
KEPT = 30 * 24 * 3600  # seconds a line stays after it was last used


def command(language: str) -> list[str] | None:
    """What starts the worker of a language. None while the model or the Whisper environment is missing."""
    if STAND_IN:
        return [sys.executable, STAND_IN]
    setup = whisper_setup()
    worker, folder = WORKERS[language]
    if not setup or not folder.is_dir():
        return None
    return [setup["python"], str(ROOT / "server" / worker), str(folder)]


_helpers = {
    "de": Helper("The AI voice", lambda: command("de"), lambda: LOG),
    "en": Helper("The English AI voice", lambda: command("en"), lambda: ENGLISH_LOG),
}


def stop() -> None:
    for helper in _helpers.values():
        helper.stop()


def speak(text: str, voice: str, language: str) -> str:
    """The key of the spoken line, from the cache if it is there."""
    name = ENGLISH[voice] if language == "en" else voice
    key = hashlib.sha1(f"{WORKERS[language][1].name}|{name}|{text}".encode()).hexdigest()
    file = SPOKEN / f"{key}.wav"
    if file.exists():
        file.touch()  # still in use
    else:
        SPOKEN.mkdir(parents=True, exist_ok=True)
        forget_old()
        _helpers[language].ask({"text": text, "voice": name, "out": str(file)})
    return key


def forget_old() -> None:
    for file in SPOKEN.glob("*.wav"):
        if time.time() - file.stat().st_mtime > KEPT:
            file.unlink()


def spoken_file(key: str) -> Path | None:
    file = SPOKEN / f"{key}.wav"
    return file if re.fullmatch(r"[0-9a-f]{40}", key) and file.exists() else None
