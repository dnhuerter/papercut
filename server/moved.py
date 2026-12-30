"""Finds what was made from a recording again after its folder was moved.

The key of a cached result leaves the folder out, so it stays the same when a folder is moved or renamed.
Up to December 2026 the key contained the whole path. Results from then are still found: at the recording's place
now, and at the places the app remembers from before.
"""

from __future__ import annotations

import functools
import hashlib
import os
from pathlib import Path

from files import DATA, key_for, read_cache


def cache_file(folder: Path, name: str, p: Path) -> Path:
    """The cached result of one version of a file. `name` has a {} where the key goes, like "peaks-{}.json"."""
    own = folder / name.format(key_for(p))
    if own.exists():
        return own
    earlier = (folder / name.format(key) for key in earlier_keys(p))
    return next((f for f in earlier if f.exists()), own)


def earlier_keys(p: Path) -> list[str]:
    """The keys with the whole path. A moved folder kept its name, and the file its name, size and time."""
    p = p.resolve()
    st = p.stat()
    places = [p.parent, *(f for f in earlier_folders(DATA) if f.name == p.parent.name)]
    return [old_key(f / p.name, st) for f in places]


def old_key(place: Path, st: os.stat_result) -> str:
    return hashlib.sha1(f"{place}|{st.st_size}|{int(st.st_mtime)}".encode()).hexdigest()[:20]


@functools.lru_cache(maxsize=1)
def earlier_folders(data: Path) -> list[Path]:
    """Folders with recordings in the queue, the picked recordings and the projects. Read once: old keys are not made any more."""
    queue = read_cache(data / "queue.json", {})
    picked = read_cache(data / "config.json", {}).get("recordings") or []
    projects = ((read_cache(data / "state.json", None) or {}).get("sources") or {}).get("projects") or []
    recordings = [*queue.get("items", []), *queue.get("errors", {}), *picked]
    return list(dict.fromkeys([*(Path(r).parent for r in recordings), *map(Path, projects)]))
