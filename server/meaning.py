"""Search by meaning: passages of the transcripts, their index, and finding the ones that fit a question.

Every transcript is cut into passages of a few sentences. The language model turns each into a list of
numbers that stands for its meaning. Both are in the cache, two files per transcript, and can be made again:

    <key>.json   [[start, text], …]
    <key>.npy    one row of numbers per passage, written by meaning_worker.py
"""

from __future__ import annotations

from pathlib import Path

import jobs
import levels
import meaning_model
from files import CACHE, audio_files, read_cache, write_json
from moved import cache_file
from transcripts import SEARCH_DEPTH, load_transcript, transcript_path

INDEX = CACHE / "meaning" / meaning_model.FOLDER.name  # the numbers of one model mean nothing to another
ENOUGH = 12  # words after which a passage ends with the sentence
LONGEST = 60  # words, for speech without punctuation
PAUSE = 2  # seconds of silence after which something new begins
LIMIT = 20  # hits
# Similarity goes from 0 (nothing in common) to 1. Both values come from 60 test questions in English and German.
ALIKE = 0.2  # below it, a passage is about something else
CLOSE = 0.2  # how far a hit may be behind the best one


# ---------- passages ----------
def passages(words: list[list]) -> list[list]:
    """[[start, text], …]: a few sentences each, so that a passage holds one thought."""
    found: list[list[list]] = []
    for word in words:
        if not found or is_complete(found[-1], word):
            found.append([])
        found[-1].append(word)
    return [[passage[0][1], " ".join(w[0] for w in passage)] for passage in found]


def is_complete(passage: list[list], following: list) -> bool:
    text, _, end, _ = passage[-1]
    sentence_ends = text.endswith((".", "!", "…"))  # not "?": a question stays with its answer
    return len(passage) >= LONGEST or following[1] - end > PAUSE or (sentence_ends and len(passage) >= ENOUGH)


# ---------- index ----------
def index_file(p: Path) -> Path | None:
    """The passages of a recording, for this version of its transcript. None without a transcript."""
    transcript = transcript_path(p)
    if not transcript:
        return None
    db = levels.minimum(p)
    folder = INDEX if db is None else INDEX / f"level{db}"
    return cache_file(folder, "{}.json", transcript)


def numbers_file(index: Path) -> Path:
    return index.with_suffix(".npy")


def prepare(p: Path) -> None:
    """Indexes one transcribed recording. The passages come last: once they are there, the index is complete."""
    index = index_file(p)
    found = passages((load_transcript(p) or {"words": []})["words"])
    if found:
        index.parent.mkdir(parents=True, exist_ok=True)
        meaning_model.embed([text for _, text in found], numbers_file(index))
    write_json(index, found)


def missing(folder: Path) -> list[Path]:
    """Transcribed recordings below a folder that have no index yet."""
    files = [(p, index_file(p)) for p in audio_files(folder, SEARCH_DEPTH)]
    return [p for p, index in files if index and not index.exists()]


def start(folder: Path) -> str | None:
    """Indexes what is missing in the background; returns the job, or None if everything is ready."""
    name = f"meaning:{folder}"  # the folder's own name belongs to the import from links
    job = jobs.running(name)
    if job:
        return job["id"]
    todo = missing(folder)
    return jobs.start(lambda job: prepare_all(todo, job), path=name) if todo else None


def prepare_all(recordings: list[Path], job: str) -> None:
    for number, p in enumerate(recordings, 1):
        jobs.update(job, step=f"Reading transcript {number} of {len(recordings)}")
        prepare(p)


# ---------- search ----------
def search(folder: Path, query: str) -> dict:
    """The passages that come closest to a question, best first, from every indexed recording."""
    indexed = []
    for p in audio_files(folder, SEARCH_DEPTH):
        index = index_file(p)
        found = read_cache(index, None) if index else None
        if found is not None:
            indexed.append((p, index, found))
    filled = [entry for entry in indexed if entry[2]]
    hits = []
    if filled and query.strip():
        closest = meaning_model.closest(query, [numbers_file(index) for _, index, _ in filled], LIMIT)
        for number, row, score in closest:
            p, _, found = filled[number]
            if score >= max(ALIKE, closest[0][2] - CLOSE):
                hits.append({"path": str(p), "name": p.name, "t": found[row][0], "text": found[row][1]})
    return {"hits": hits, "scanned": len(indexed)}
