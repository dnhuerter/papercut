"""What the answers share: the error for the user, and the checks of paths in a request."""

from __future__ import annotations

import sys
from pathlib import Path

from files import allowed


class Refused(Exception):
    """A request that cannot be answered, with the reason for the user."""

    def __init__(self, message: str, status: int = 400):
        super().__init__(message)
        self.status = status


def folder_param(q: dict) -> Path:
    p = Path(q.get("path") or "").expanduser().resolve()
    if not q.get("path") or not allowed(p) or not p.is_dir():
        raise Refused("Folder not found", 404)
    return p


def recording_param(q: dict) -> Path:
    p = Path(q.get("path") or "").expanduser().resolve()
    if not q.get("path") or not allowed(p) or not p.is_file():
        raise Refused(f"Recording not found: {q.get('name') or p.name}", 404)
    return p


def mac_only(what: str) -> None:
    if sys.platform != "darwin":
        raise Refused(f"{what} is available on macOS only", 501)
