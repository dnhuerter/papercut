"""Long work in the background. The app starts a job and asks for its state until it is done."""

from __future__ import annotations

import threading
import time
import uuid

_jobs: dict[str, dict] = {}
_lock = threading.Lock()


def new_job(**info) -> str:
    job = uuid.uuid4().hex[:12]
    with _lock:
        _jobs[job] = {"state": "running", "started": time.time(), **info}
    return job


def start(work, **info) -> str:
    """Runs work(job) in its own thread."""
    job = new_job(**info)
    threading.Thread(target=run, args=(job, work), daemon=True).start()
    return job


def run(job: str, work) -> str | None:
    """Runs work(job) here. Its return value becomes the result. Returns the error, if any."""
    try:
        end = {"state": "done", "result": work(job)}
    except Exception as e:  # noqa: BLE001 - whatever went wrong belongs in the app and in the service window
        end = {"state": "error", "error": str(e)}
        print(f"Job failed: {e}", flush=True)
    update(job, **end, finished=time.time())
    return end.get("error")


def update(job: str, **info) -> None:
    with _lock:
        _jobs[job].update(info)


def get(job: str) -> dict:
    with _lock:
        return dict(_jobs.get(job) or {"state": "unknown"})


def running(path: str) -> dict | None:
    """The running job for a recording."""
    with _lock:
        return next(({"id": k, **j} for k, j in _jobs.items() if j.get("path") == path and j["state"] == "running"), None)


def busy() -> bool:
    """Whether any job is running, for example a transcription or an export."""
    with _lock:
        return any(j["state"] == "running" for j in _jobs.values())
