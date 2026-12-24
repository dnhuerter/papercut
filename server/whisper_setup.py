"""Finds the Python that has Whisper installed, and its models."""

from __future__ import annotations

import os

from files import ROOT, config


def whisper_setup() -> dict | None:
    """A Python with openai-whisper and a models folder. data/config.json may set
    "whisperPython" and "whisperModels"; otherwise ./.venv and ./models (from the setup script).
    Calls the venv's python directly, so a moved venv (stale script shebangs) still works."""
    cfg = config()
    py = cfg.get("whisperPython")
    models = cfg.get("whisperModels")
    if not py:
        cand = ROOT / ".venv" / "bin" / "python"
        if cand.exists():
            py = str(cand)
    if not models and (ROOT / "models").is_dir():
        models = str(ROOT / "models")
    if not py or not os.path.exists(os.path.expanduser(py)):
        return None
    return {"python": os.path.expanduser(py), "models": os.path.expanduser(models) if models else None, "model": cfg.get("model", "small")}


def worker_error(output: str, what: str, python: str) -> str:
    """The reason in the output of a worker that stopped; `what` it was doing, for the user."""
    last = (output.strip().splitlines() or [f"{what} failed"])[-1]
    if last.startswith("ModuleNotFoundError"):
        return f"{what} needs packages that are missing in {python} ({last}). The README says how to install them."
    return last[:400]
