"""Local transcription with Whisper: one recording, or whole folders one file after another."""

from __future__ import annotations

import os
import subprocess
import sys
import threading
import time
from pathlib import Path

import jobs
import meaning
import meaning_model
import speakers
import whisper_speed
from files import CACHE, DATA, DamagedFile, audio_files, key_for, read_cache, write_json
from transcripts import cached_transcript, transcript_path

QUEUE = DATA / "queue.json"
NO_WHISPER = "No local Whisper found"

_lock = threading.Lock()
_wake = threading.Event()
_current: dict = {}  # path, name and start of the file in progress


def transcribe(p: Path) -> None:
    commands = whisper_speed.commands(p, cached_transcript(p))
    if not commands:
        raise RuntimeError(NO_WHISPER)
    for command in commands:
        error = _run(command, p)
        if not error:
            return refine(p)
        print(f"Transcription: {p.name} failed with {command[0]}: {error}", flush=True)
    raise RuntimeError(error)


def _run(command: list[str], p: Path) -> str | None:
    """Runs Whisper once; returns what went wrong."""
    log = CACHE / f"transcribe-{key_for(p)}.log"
    with open(log, "w") as lf:
        proc = subprocess.run(command, stdout=lf, stderr=subprocess.STDOUT)
    if not proc.returncode and cached_transcript(p).exists():
        return None
    lines = [line for line in log.read_text(errors="replace").splitlines() if line.strip()]
    return (lines[-1] if lines else "Transcription failed")[:400]


def refine(p: Path) -> None:
    """What follows a transcription. The transcript is good without; the app offers each step again."""
    steps = {"Speakers": speakers.recognise}
    if meaning_model.available():
        steps["Search by meaning"] = meaning.prepare
    for name, step in steps.items():
        try:
            step(p)
        except (RuntimeError, OSError, DamagedFile) as e:
            print(f"{name}: {p.name} is not ready: {e}", flush=True)


def start(p: Path) -> str:
    """Transcribes one recording now; returns the job that is doing it."""
    job = jobs.running(str(p))
    return job["id"] if job else jobs.start(lambda _: transcribe(p), path=str(p))


# ---------- folder queue ----------
def _read() -> dict:
    return {"items": [], "errors": {}, **read_cache(QUEUE, {})}


def add(folder: Path) -> int:
    return add_files(audio_files(folder))


def add_files(files) -> int:
    """Queues the recordings that have no transcript yet; returns how many."""
    with _lock:
        q = _read()
        new = [str(p) for p in files if str(p) not in q["items"] and not transcript_path(p)]
        q["items"] += new
        q["errors"] = {p: e for p, e in q["errors"].items() if p not in new}
        write_json(QUEUE, q)
    _wake.set()
    return len(new)


def finish(p: Path) -> str | None:
    """Transcribes a recording before all others that wait, and waits for it. Returns what went wrong."""
    with _lock:
        q = _read()
        q["items"] = [str(p), *(item for item in q["items"] if item != str(p))]
        q["errors"].pop(str(p), None)
        write_json(QUEUE, q)
    _wake.set()
    while str(p) in _read()["items"]:
        time.sleep(1)
    return None if transcript_path(p) else _read()["errors"].get(str(p), "The transcription was stopped")


def cancel(folder: Path) -> None:
    with _lock:
        q = _read()
        q["items"] = [p for p in q["items"] if folder not in Path(p).parents]
        write_json(QUEUE, q)


def status(folder: Path) -> dict:
    def inside(p: str) -> bool:
        return folder in Path(p).parents

    q = _read()
    files = list(audio_files(folder))
    waiting = [p for p in q["items"] if inside(p)]
    current = dict(_current)
    here = bool(current) and inside(current["path"])
    return {
        "total": len(files),
        "done": sum(1 for p in files if transcript_path(p)),
        "queued": len(waiting),
        "queuedPaths": waiting,
        "errors": {p: e for p, e in q["errors"].items() if inside(p)},
        "current": current if here else None,
        "busyElsewhere": bool(current) and not here,
    }


def work() -> None:
    """Works through queue.json in order, forever. Survives restarts; keeps the Mac awake while busy."""
    awake = None
    while True:
        with _lock:
            item = next(iter(_read()["items"]), None)
        if not item:
            if awake:
                awake.terminate()
                awake = None
            _wake.wait(30)
            _wake.clear()
            continue
        if sys.platform == "darwin" and not awake:
            awake = subprocess.Popen(["caffeinate", "-i", "-w", str(os.getpid())])
        error = _work_on(Path(item))
        with _lock:
            q = _read()
            q["items"] = [p for p in q["items"] if p != item]
            if error:
                q["errors"][item] = error
            write_json(QUEUE, q)


def _work_on(p: Path) -> str | None:
    """Transcribes one file of the queue; returns what went wrong."""
    if not p.is_file():
        return "File not found"
    if transcript_path(p):
        return None
    _current.update(path=str(p), name=p.name, started=time.time())
    try:
        return jobs.run(jobs.new_job(path=str(p)), lambda _: transcribe(p))
    finally:
        _current.clear()
