"""Transcripts: finding them, reading them as a flat word list, and searching them."""

from __future__ import annotations

import glob
import re
from pathlib import Path

import files
import levels
import tracks
from files import CACHE, audio_files, key_for, read_cache
from moved import cache_file

SEARCH_DEPTH = 4  # folder levels
SEARCH_LIMIT = 200  # hits
CONTEXT = 8  # words around a hit


def cached_transcript(p: Path) -> Path:
    """Where our own transcription of a recording goes."""
    return cache_file(CACHE, "transcript-{}.json", p)


def transcript_path(p: Path) -> Path | None:
    """Our own transcript, or a Whisper JSON next to the recording (same name, or 'name-<hash>.json')."""
    own = cached_transcript(p)
    if own.exists():
        return own
    for c in sorted(p.parent.glob(f"{glob.escape(p.stem)}*.json")):
        if re.fullmatch(r"(-[0-9a-f]{6,64})?", c.stem[len(p.stem) :]):
            return c
    return None


def load_transcript(p: Path, *, unfiltered: bool = False) -> dict | None:
    """{"language", "words": [[text, start, end, speaker], ...], "file"}"""
    path = transcript_path(p)
    raw = read_cache(path, None) if path else None
    if not raw:
        return None
    words = [w for segment in raw.get("segments", []) for w in segment_words(segment)]
    kept, quiet = (words, set()) if unfiltered else levels.separate(p, words)
    return {"language": raw.get("language"), "words": kept, "file": path.name, "hidden": len(words) - len(kept), "quiet": quiet}


def segment_words(segment: dict) -> list[list]:
    speaker = segment.get("speaker")
    if segment.get("words"):
        return [
            [w.get("word", "").strip(), round(w["start"], 3), round(w["end"], 3), speaker] for w in segment["words"] if "start" in w and "end" in w
        ]
    # no word timings: spread the words evenly
    texts = (segment.get("text") or "").split()
    if not texts:
        return []
    start, step = segment["start"], (segment["end"] - segment["start"]) / len(texts)
    return [[t, round(start + i * step, 3), round(start + (i + 1) * step, 3), speaker] for i, t in enumerate(texts)]


# ---------- search ----------
_search_cache: dict[str, tuple[tuple[str, str, str], list, list]] = {}  # path -> (file version, words, plain words)


def searchable(p: Path) -> tuple[list, list]:
    """The words of a recording, and the same words in lower case without punctuation."""
    path = transcript_path(p)
    key = (key_for(p), key_for(path) if path else "", tracks.version(p))
    hit = _search_cache.get(str(p))
    if not hit or hit[0] != key:
        words = (load_transcript(p) or {"words": []})["words"]
        hit = _search_cache[str(p)] = (key, words, [re.sub(r"[^\w']", "", w[0].lower()) for w in words])
    return hit[1], hit[2]


def phrase_positions(plain: list[str], phrase: list[str]) -> list[int]:
    """Where the words follow each other; the last one may be unfinished."""
    *whole, last = phrase
    n = len(whole)
    return [i for i in range(len(plain) - n) if plain[i : i + n] == whole and plain[i + n].startswith(last)]


def search_files(folder: Path | None):
    """At the top, include known files and projects without walking the entire home folder."""
    if folder is not None:
        yield from audio_files(folder, SEARCH_DEPTH)
        return
    state = files.read_cache(files.STATE, {}) or {}
    projects = (state.get("sources") or {}).get("projects", []) or []
    known = files.read_cache(files.DATA / "places.json", {}) or {}
    paths = dict.fromkeys(files.picked())
    paths.update(dict.fromkeys(p for p in map(Path, known) if files.ROOT / "examples" not in p.parents))
    for root in [*files.roots(), *map(Path, projects)]:
        if root != Path.home() and root.is_dir() and files.allowed(root):
            paths.update(dict.fromkeys(audio_files(root, SEARCH_DEPTH)))
    for p in paths:
        if files.is_audio(p.name) and p.is_file() and files.allowed(p) and not files.only_in_icloud(p):
            yield p


def search_transcripts(folder: Path | None, query: str) -> dict:
    """Finds a phrase in the spoken text of every transcribed recording below a folder."""
    phrase = re.findall(r"[\w']+", query.lower())
    hits: list[dict] = []
    scanned = 0
    for p in search_files(folder) if phrase else ():
        if not transcript_path(p):
            continue
        scanned += 1
        words, plain = searchable(p)
        for i in phrase_positions(plain, phrase):
            text = " ".join(w[0] for w in words[max(0, i - CONTEXT) : i + len(phrase) + CONTEXT])
            hits.append({"path": str(p), "name": p.name, "t": words[i][1], "text": text})
            if len(hits) >= SEARCH_LIMIT:
                return {"hits": hits, "scanned": scanned, "more": True}
    return {"hits": hits, "scanned": scanned}


def list_transcripts(folder: Path) -> list[dict]:
    """Every transcribed recording, with its subfolder."""
    return [
        {"path": str(p), "name": p.name, "folder": "" if p.parent == folder else str(p.parent.relative_to(folder))}
        for p in audio_files(folder)
        if transcript_path(p)
    ]
