"""One writer at a time, including the offline recovery tool. No metadata in state.json."""

from __future__ import annotations

import fcntl
import hashlib
import json
import re
import time
from contextlib import contextmanager

from files import STATE, DamagedFile, write_atomic
from params import Refused

HOURLY = 48


def encode(state: dict) -> bytes:
    return json.dumps(state, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode()


def valid(state) -> bool:
    if not isinstance(state, dict) or not isinstance(state.get("scripts"), list) or not isinstance(state.get("folders", []), list):
        return False
    ids = set()
    for item in state["scripts"]:
        if not isinstance(item, dict) or not isinstance(item.get("id"), str) or not item["id"] or item["id"] in ids:
            return False
        ids.add(item["id"])
        if not isinstance(item.get("title"), str) or not isinstance(item.get("comments", []), list):
            return False
        doc = item.get("doc")
        if doc is not None and (not isinstance(doc, dict) or doc.get("type") != "doc"):
            return False
    return all(isinstance(folder, dict) and isinstance(folder.get("id"), str) for folder in state.get("folders", []))


def reject_constant(value: str):
    raise ValueError(f"Invalid JSON number {value}")


def decode(raw: bytes) -> dict:
    try:
        state = json.loads(raw, parse_constant=reject_constant)
    except ValueError as exc:
        raise DamagedFile("Unreadable script data. Check backups with server/recover.py.") from exc
    if not valid(state):
        raise DamagedFile("Invalid script data. Check backups with server/recover.py.")
    return state


def nodes(node: dict | None):
    """A node of a script and everything inside it."""
    if node:
        yield node
        for child in node.get("content", []):
            yield from nodes(child)


def current() -> bytes | None:
    try:
        return STATE.read_bytes()
    except FileNotFoundError:
        return None


def revision(raw: bytes | None) -> str:
    return "new" if raw is None else hashlib.sha256(raw).hexdigest()


def read(versioned: bool):
    raw = current()
    state = None if raw is None else decode(raw)
    return {"revision": revision(raw), "state": state} if versioned else state


@contextmanager
def locked():
    STATE.parent.mkdir(parents=True, exist_ok=True)
    with (STATE.parent / ".state.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        yield


def backup(previous: bytes | None, new: bytes) -> None:
    folder = STATE.parent / "backups"
    if previous is not None:
        write_atomic(folder / "previous.json", previous, sync=True)
    hourly = folder / time.strftime("state-%Y%m%d-%H.json")
    if not hourly.exists():
        write_atomic(hourly, previous or new, sync=True)
        snapshots = (p for p in folder.iterdir() if re.fullmatch(r"state-\d{8}-\d{2}\.json", p.name))
        for old in sorted(snapshots)[:-HOURLY]:
            old.unlink(missing_ok=True)


def save(request: dict) -> dict:
    if not isinstance(request, dict) or not isinstance(request.get("revision"), str):
        raise Refused("Reload Papercut before saving. The service has changed.", 428)
    state = request.get("state")
    draft = request.get("draft")
    if not valid(state) or not isinstance(draft, str) or not re.fullmatch("[0-9a-f]{32}", draft):
        raise Refused("Invalid script data")
    new = encode(state)
    with locked():
        raw = current()
        if raw == new:  # an acknowledgement may have been lost
            return {"revision": revision(raw)}
        if raw is not None:
            decode(raw)  # never write over a damaged library
        if request["revision"] != revision(raw):
            write_atomic(STATE.parent / "backups" / f"conflict-{draft}.json", new, sync=True)
            raise Refused("Another window saved first. Your copy is in data/backups.", 409)
        backup(raw, new)
        write_atomic(STATE, new, sync=True)
        return {"revision": revision(new)}
