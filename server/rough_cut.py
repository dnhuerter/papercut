"""Starts the rough cut export (export_worker.py) in a Python that can write the AAF."""
from __future__ import annotations

import functools
import json
import os
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

import jobs
from files import EXPORTS, ROOT
from whisper_setup import whisper_setup


def start(title: str, items: list, ffmpeg: str) -> str:
    """Returns the job. Its result is what export_worker.py reports."""
    out = export_folder(title)
    plan = {"title": title, "out": str(out), "ffmpeg": ffmpeg, "items": items}
    return jobs.start(lambda job: export(job, plan, out), step="Starting")


def export(job: str, plan: dict, out: Path) -> dict:
    out.mkdir(parents=True)
    try:
        return run_worker(job, plan, out)
    except Exception:
        shutil.rmtree(out, ignore_errors=True)  # leave no half-finished export behind
        raise


def run_worker(job: str, plan: dict, out: Path) -> dict:
    plan_file, result_file = out / ".plan.json", out / ".result.json"
    plan_file.write_text(json.dumps(plan, ensure_ascii=False), "utf-8")
    proc = subprocess.Popen([export_python(), str(ROOT / "server" / "export_worker.py"), str(plan_file)],
                            stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    last = ""
    for line in filter(None, map(str.strip, proc.stdout)):
        if line.startswith("STEP "):
            jobs.update(job, step=line[len("STEP "):])
        else:
            last = line
    if proc.wait() or not result_file.exists():
        raise RuntimeError(re.sub(r"^ERROR ", "", last) or "Export failed")
    result = json.loads(result_file.read_text("utf-8"))
    result_file.unlink()
    plan_file.unlink()
    return result


@functools.lru_cache(maxsize=1)
def export_python() -> str:
    """A Python that has pyaaf2: the Whisper venv, ./.venv, or this one. Falls back to the
    first that exists; the worker then writes the WAVs and says that the AAF is missing."""
    setup = whisper_setup()
    candidates = [setup["python"] if setup else "", str(ROOT / ".venv" / "bin" / "python"), sys.executable]
    candidates = [c for c in candidates if os.path.exists(c)]
    return next((c for c in candidates if has_pyaaf2(c)), candidates[0])


def has_pyaaf2(python: str) -> bool:
    try:
        return subprocess.run([python, "-c", "import aaf2"], capture_output=True, timeout=30).returncode == 0
    except (OSError, subprocess.TimeoutExpired):
        return False


def export_folder(title: str) -> Path:
    """A new folder named after the script and the time."""
    name = re.sub(r"\s*:\s*", " - ", title)
    name = re.sub(r'[\\/*?"<>|\x00-\x1f]+', "-", name).strip(" .")[:80] or "Rough cut"
    base = EXPORTS / f"{name} {time.strftime('%Y-%m-%d %H.%M')}"
    p, n = base, 2
    while p.exists():
        p, n = Path(f"{base} ({n})"), n + 1
    return p
