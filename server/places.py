"""Remembers where recordings were, so that markers, corrected names and clips stay with them when a folder is moved.

A moved recording keeps its name, size and time. It is the one from an earlier place if the app remembers exactly this
version there. A name alone is not enough: every session of an audio editor has a folder "Audio Files" with a "Take 1".
"""

from __future__ import annotations

import os
import threading
from collections import defaultdict
from pathlib import Path

from files import CACHE, DATA, STATE, allowed, audio_files, key_for, own_file, picked, read_cache, write_json
from moved import earlier_folders, old_key
from state_store import nodes

PLACES = DATA / "places.json"  # {path: the version of the recording that was there}
RESULTS = ("peaks", "fine", "transcript", "speakers")  # up to December 2026 their names contained the whole path
_lock = threading.Lock()


def remember(*recordings: Path) -> None:
    add({str(p): key_for(p) for p in recordings})


def add(new: dict[str, str]) -> None:
    with _lock:
        known = read_cache(PLACES, {})
        if {**known, **new} != known or not PLACES.exists():
            write_json(PLACES, {**known, **new})


def remember_used() -> None:
    """At every start: what clips point to, and what has markers or corrected names, also from before places.json."""
    state = read_cache(STATE, None) or {}
    clips = {n["attrs"]["source"] for s in state.get("scripts", []) for n in nodes(s.get("doc")) if n.get("attrs", {}).get("source")}
    beside = [p for folder in earlier_folders(DATA) if searchable(folder) for p in audio_files(folder)]
    marked = [p for p in beside if any(own_file(kind, p).exists() for kind in ("markers", "speakers"))]
    remember(*(p for p in {*map(Path, clips), *marked} if os.path.isfile(p)))


def stood_at(p: Path, old: Path, known: dict[str, str]) -> bool:
    """Whether this very recording was at an earlier place."""
    if p.name != old.name:
        return False
    if str(old) in known:
        return known[str(old)] == key_for(p)
    key = old_key(old, p.stat())
    return any((CACHE / f"{result}-{key}.json").exists() for result in RESULTS)


# ---------- what the user adds to a recording ----------
def markers_file(p: Path) -> Path:
    return kept_file("markers", p)


def speakers_file(p: Path) -> Path:
    return kept_file("speakers", p)


def kept_file(kind: str, p: Path) -> Path:
    """The file of a recording. After a move it comes along from the earlier place, unless there is a new one already."""
    own = own_file(kind, p)
    if own.exists():
        return own
    known = read_cache(PLACES, {})
    for old in dict.fromkeys([*map(Path, reversed(known)), *(f / p.name for f in earlier_folders(DATA))]):
        if old.name != p.name or not own_file(kind, old).exists():
            continue
        if not old.exists() and stood_at(p, old, known):  # if it is still there, this one is a copy
            with _lock:
                if own_file(kind, old).exists():  # otherwise another request was faster
                    os.replace(own_file(kind, old), own)
            return own
    return own


# ---------- recordings that clips point to ----------
def find(paths: list[str], opened: Path | None = None) -> dict[str, str]:
    """{old path: new path} for recordings that are no longer there. `opened`: a folder the user is looking at."""
    missing = defaultdict(list)
    for path in map(Path, paths):
        if path.is_absolute() and not os.path.isfile(path):
            missing[path.name].append(path)
    if not missing:
        return {}
    known, found, keys = read_cache(PLACES, {}), {}, {}
    for p in nearby([old for same in missing.values() for old in same], opened):
        for old in missing.get(p.name, ()):
            if str(old) not in found and stood_at(p, old, known):
                found[str(old)] = str(p)
                keys[str(old)] = keys[str(p)] = key_for(p)
    if keys:
        add(keys)
    return found


def nearby(missing: list[Path], opened: Path | None):
    """Recordings in the open folder, in the projects, and around the old places."""
    folders = [opened, *earlier_folders(DATA), *map(nearest_folder, missing)]
    yield from (p for p in picked() if p.is_file())
    for folder in dict.fromkeys(folders):
        if folder and searchable(folder):
            yield from (p for p in audio_files(folder) if p.is_file())


def nearest_folder(p: Path) -> Path:
    """The folder above a missing recording that still exists."""
    return next(folder for folder in p.parents if os.path.isdir(folder))


def searchable(folder: Path) -> bool:
    """A whole home folder takes too long."""
    return folder != Path.home() and folder not in Path.home().parents and folder.is_dir() and allowed(folder)
