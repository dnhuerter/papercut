"""The language model behind the search by meaning: which program runs it, and what to ask it."""

from __future__ import annotations

import os
import sys
from pathlib import Path

from files import DATA, ROOT
from helper import Helper
from whisper_setup import whisper_setup

FOLDER = ROOT / "models" / "paraphrase-multilingual-MiniLM-L12-v2"
FILES = ("model.onnx", "tokenizer.json")
STAND_IN = os.environ.get("SCRIPTTOPOD_MEANING_WORKER")  # for the tests: a worker that needs no model
NO_MODEL = "Searching by meaning needs its language model. Run 'Setup ScriptToPod.command' once more."
LOG = DATA / "meaning.log"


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


def program() -> list[str]:
    found = command()
    if not found:
        raise RuntimeError(NO_MODEL)
    return found


_helper = Helper("Searching by meaning", program, lambda: LOG)
ask, stop = _helper.ask, _helper.stop
