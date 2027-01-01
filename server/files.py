"""Where things live on disk, which folders the app may read, and reading and writing JSON."""

from __future__ import annotations

import hashlib
import json
import os
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent  # the app's folder
# The tests point these at a temporary folder, so they never touch real scripts or exports.
DATA = Path(os.environ.get("SCRIPTTOPOD_DATA") or ROOT / "data")  # scripts, markers, settings; not the recordings
EXPORTS = Path(os.environ.get("SCRIPTTOPOD_EXPORTS") or ROOT / "exports")  # rough cuts for the audio editor
CACHE = DATA / "cache"
LINKED = DATA / "linked"  # recordings behind the links in scripts, see linked.py
CONFIG = DATA / "config.json"
STATE = DATA / "state.json"  # the scripts and what is open
AUDIO_EXT = {".wav", ".wave", ".mp3", ".m4a", ".aac", ".aif", ".aiff", ".flac", ".ogg", ".opus", ".mp4", ".mov"}
ONLY_IN_ICLOUD = 0x40000000  # macOS marks files and folders that are not downloaded yet (SF_DATALESS)


class DamagedFile(Exception):
    """A file with the user's own data cannot be read. Never replace it with an empty one."""


def read_json(path: Path, default):
    """For the user's own data: a missing file gives the default, a damaged one is an error."""
    try:
        return json.loads(path.read_text("utf-8"))
    except FileNotFoundError:
        return default
    except ValueError as e:
        raise DamagedFile(f"{path} is damaged ({e}). Repair it, or move it away to start fresh.") from e


def read_cache(path: Path, default):
    """For files that can be made again: a damaged one counts as missing."""
    try:
        return json.loads(path.read_text("utf-8"))
    except (OSError, ValueError):
        return default


def write_json(path: Path, value) -> None:
    write_atomic(path, json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode())


def write_atomic(path: Path, raw: bytes, *, sync: bool = False) -> None:
    """Unique sibling so concurrent cache writes can never share a partial file."""
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as file:
        tmp = Path(file.name)
        try:
            file.write(raw)
            file.flush()
            if sync:
                os.fsync(file.fileno())
            os.replace(tmp, path)
        finally:
            tmp.unlink(missing_ok=True)


def config() -> dict:
    return read_json(CONFIG, {})


# ---------- allowed folders ----------
def roots() -> list[Path]:
    """Folders the app may browse. Default: the user's home. Override in data/config.json."""
    return [Path(r).expanduser().resolve() for r in config().get("roots") or [str(Path.home())]]


def add_root(folder: Path) -> None:
    cfg = config()
    write_json(CONFIG, {**cfg, "roots": [*(cfg.get("roots") or [str(Path.home())]), str(folder)]})


def picked() -> list[Path]:
    """Single recordings the user picked. They are allowed without the rest of their folder."""
    return [Path(p) for p in config().get("recordings") or []]


def set_picked(recordings: list[Path]) -> None:
    write_json(CONFIG, {**config(), "recordings": [str(p) for p in recordings]})


def allowed(p: Path) -> bool:
    p = p.resolve()
    always = [ROOT / "examples", LINKED.resolve()]  # the example episode, and what the app downloaded itself
    return any(p == r or r in p.parents for r in [*roots(), *always]) or p in picked()


# ---------- recordings ----------
def key_for(p: Path) -> str:
    """Name for cached results of one version of a file. Without its folder, so that it can be moved."""
    st = p.stat()
    return hashlib.sha1(f"{p.resolve().name}|{st.st_size}|{int(st.st_mtime)}".encode()).hexdigest()[:20]


def is_audio(name: str) -> bool:
    return not name.startswith(".") and os.path.splitext(name)[1].lower() in AUDIO_EXT


def only_in_icloud(p: Path) -> bool:
    """Reading such a file, or looking into such a folder, makes the Mac download it first and wait."""
    return bool(getattr(os.lstat(p), "st_flags", 0) & ONLY_IN_ICLOUD)


def searched(folder: Path) -> bool:
    """Whether a search through the folder above goes into this one. The user can still open it."""
    if folder.name.startswith(".") or folder == Path.home() / "Library":
        return False
    try:
        return not only_in_icloud(folder)  # Keynote and Pages documents are folders, too
    except (FileNotFoundError, PermissionError):  # deleted in the meantime, or closed by macOS
        return False


def audio_files(folder: Path, depth: int = 6):
    """Every recording in a folder and below, in order. A link to a deleted file is none."""
    base = len(folder.parts)
    for dirpath, dirnames, filenames in os.walk(folder):
        deeper = len(Path(dirpath).parts) - base < depth
        dirnames[:] = sorted(d for d in dirnames if deeper and searched(Path(dirpath, d)))
        yield from (Path(dirpath, name) for name in sorted(filenames) if is_audio(name) and os.path.isfile(Path(dirpath, name)))


def own_file(kind: str, recording: Path) -> Path:
    """What the user adds to a recording. It stays when the file changes, unlike the cache.
    places.py brings it along when the recording is moved."""
    return DATA / kind / f"{hashlib.sha1(str(recording).encode()).hexdigest()[:20]}.json"
