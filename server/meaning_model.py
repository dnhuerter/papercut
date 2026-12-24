"""The language model behind the search by meaning: starts meaning_worker.py and talks to it.

Loading the model takes a moment, so the worker stays for the next question and leaves after a while.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
import threading
from pathlib import Path

from files import DATA, ROOT
from whisper_setup import whisper_setup, worker_error

FOLDER = ROOT / "models" / "paraphrase-multilingual-MiniLM-L12-v2"
FILES = ("model.onnx", "tokenizer.json")
STAND_IN = os.environ.get("SCRIPTTOPOD_MEANING_WORKER")  # for the tests: a worker that needs no model
NO_MODEL = "Searching by meaning needs its language model. Run 'Setup ScriptToPod.command' once more."
LOG = DATA / "meaning.log"
IDLE = 600  # seconds without a question until the worker gives its memory back

_lock = threading.Lock()  # one request at a time
_worker: subprocess.Popen | None = None
_leave: threading.Timer | None = None


def available() -> bool:
    return command() is not None


def command() -> list[str] | None:
    """What starts the worker. None while the model or the Whisper environment is missing."""
    if STAND_IN:
        return [sys.executable, STAND_IN]
    setup = whisper_setup()
    if not setup or not all((FOLDER / name).is_file() for name in FILES):
        return None
    return [setup["python"], str(ROOT / "server" / "meaning_worker.py"), str(FOLDER)]


def embed(texts: list[str], out: Path) -> None:
    """Writes one row of numbers per text to a .npy file."""
    ask({"do": "embed", "texts": texts, "out": str(out)})


def closest(query: str, files: list[Path], limit: int) -> list[list]:
    """[[number of the file, row, similarity], …], best first."""
    return ask({"do": "closest", "query": query, "files": [str(f) for f in files], "limit": limit})


def ask(request: dict):
    """Sends one request, one line of JSON each way."""
    global _worker, _leave
    with _lock:
        if _leave:
            _leave.cancel()
        if not _worker or _worker.poll() is not None:
            _worker = start()
        answer = exchange(_worker, json.dumps(request))
        _leave = threading.Timer(IDLE, stop)
        _leave.daemon = True
        _leave.start()
    return json.loads(answer)


def exchange(worker: subprocess.Popen, line: str) -> str:
    try:
        worker.stdin.write(line + "\n")
        worker.stdin.flush()
        answer = worker.stdout.readline()
    except BrokenPipeError:
        answer = ""
    if not answer:  # it crashed; the next request starts a new one
        worker.wait()
        raise RuntimeError(worker_error(LOG.read_text(errors="replace"), "Searching by meaning", worker.args[0]))
    return answer


def start() -> subprocess.Popen:
    program = command()
    if not program:
        raise RuntimeError(NO_MODEL)
    LOG.parent.mkdir(parents=True, exist_ok=True)
    with open(LOG, "w") as log:
        return subprocess.Popen(program, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=log, text=True, encoding="utf-8")


def stop() -> None:
    """The worker ends when nobody can ask it any more."""
    global _worker
    with _lock:
        if _worker:
            _worker.communicate()
            _worker = None
