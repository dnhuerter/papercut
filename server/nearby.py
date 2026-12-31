"""Quotes of a script as clips from the recordings of a folder.

Nobody is asked while the script is written. So every quote gets the place that comes closest, and `check`
says why the user should listen to it. A quote without a useful place gets none.
"""

from __future__ import annotations

import re
from pathlib import Path
from typing import NamedTuple

import quotes
import speakers
from files import audio_files
from quotes import Hit
from transcripts import SEARCH_DEPTH, searchable, transcript_path

LOOSE = 0.55  # how much of a long quote must be the same to be useful at all
LOOSE_SHORT = 0.75  # and of a short one
MOST = 8  # places compared per quote and recording
RIVAL = 0.05  # places this close to the best one are as good
NAMED = 0.15  # what the right speaker counts
ENOUGH = 1 / 3  # of a quote with dots that has to be there
SAME_MOMENT = 2  # seconds between two copies of a recording

DIFFERENT = "The words differ from the script"
PART = "Only a part of the quote was found"
TWICE = "It was said in more than one place"
SOMEONE_ELSE = "Someone else seems to say it"


class Place(NamedTuple):
    path: Path
    hits: list[Hit]  # one for each piece of the quote
    score: float
    check: str | None


def find_clips(folder: Path, wanted: list[dict]) -> dict:
    """`wanted`: [{"text", "speaker"}]. "clips": for each {"clip", "check"} or None; "untranscribed": how many recordings cannot be searched."""
    if folder == Path.home():
        return {"clips": [None] * len(wanted), "untranscribed": 0}  # takes too long, as in quotes.py
    readings = [reading for quote in wanted for reading in read(quote["text"])]
    found: list[list[Place]] = [[] for _ in wanted]
    untranscribed = 0
    for p in audio_files(folder, SEARCH_DEPTH):
        if not transcript_path(p):
            untranscribed += 1
            continue
        hits = find_hits(readings, searchable(p)[1])
        for i, places in enumerate(found):
            places += places_of(p, readings[2 * i], hits[2 * i], hits[2 * i + 1])
    voices = Voices()
    clips = [choose(places, quote["speaker"], voices) for places, quote in zip(found, wanted)]
    return {"clips": clips, "untranscribed": untranscribed}


Pieces = list  # of lists of words


def read(text: str) -> tuple[Pieces, Pieces]:
    """Dots in a quote leave something out, or are only a pause."""
    pieces = [words for words in map(quotes.plain, quotes.LEFT_OUT.split(text)) if words]
    return pieces, [sum(pieces, [])] if len(pieces) > 1 else []


# ---------- one recording ----------
def find_hits(readings: list[Pieces], spoken: list[str]) -> list[list[list[Hit]]]:
    """For every piece of every reading its useful hits, the best one first."""
    pieces = [piece for reading in readings for piece in reading]
    starts = quotes.places(pieces, spoken, MOST)
    found = iter([useful(piece, spoken, starts.get(i, [])) for i, piece in enumerate(pieces)])
    return [[next(found) for _ in reading] for reading in readings]


def useful(piece: list[str], spoken: list[str], starts: list[int]) -> list[Hit]:
    least = LOOSE if len(piece) >= quotes.LONG else LOOSE_SHORT
    hits: list[Hit] = []
    for hit in sorted((quotes.nearest(piece, spoken, start) for start in starts), key=lambda hit: -hit.score):
        if hit.score >= least and all(hit.last < other.first or hit.first > other.last for other in hits):
            hits.append(hit)
    return hits


def places_of(p: Path, pieces: Pieces, hits: list[list[Hit]], whole: list[list[Hit]]) -> list[Place]:
    if len(pieces) == 1:
        return [Place(p, [hit], hit.score, check(pieces[0], hit)) for hit in hits[0]]
    words = sum(pieces, [])
    places = [Place(p, [hit], hit.score, check(words, hit)) for found in whole for hit in found]
    row = [found[0] for found in hits if found]
    if row and len(row) == len(pieces) and all(a.last < b.first for a, b in zip(row, row[1:])):
        reasons = [check(piece, hit) for piece, hit in zip(pieces, row)]
        places.append(Place(p, row, min(hit.score for hit in row), next(filter(None, reasons), None)))
    elif row:
        piece, hit = max(((piece, found[0]) for piece, found in zip(pieces, hits) if found), key=lambda pair: len(pair[0]))
        if len(piece) >= ENOUGH * len(words):
            places.append(Place(p, [hit], hit.score * len(piece) / len(words), PART))
    return places


def check(piece: list[str], hit: Hit) -> str | None:
    return None if hit.score >= (quotes.ALIKE if len(piece) >= quotes.LONG else 1) else DIFFERENT


# ---------- the best place ----------
class Voices(dict):
    """{recording: its words with their speakers}, each read once and only when needed."""

    def __missing__(self, p: Path) -> list[list]:
        self[p] = speakers.load(p)["words"]
        return self[p]


def choose(places: list[Place], name: str | None, voices: Voices) -> dict | None:
    if not places:
        return None
    top = max(place.score for place in places)
    rated = []
    for place in places:
        if place.score >= top - NAMED:
            said_by = speaks(place, name, voices) if name else None
            rated.append((place.score + (NAMED if said_by else 0), said_by, place))
    best, said_by, place = max(rated, key=lambda r: r[0])
    rivals = [other for rating, _, other in rated if rating >= best - RIVAL and not same_moment(place, other, voices)]
    is_short = sum(hit.last - hit.first + 1 for hit in place.hits) < quotes.LONG
    reason = place.check or (TWICE if rivals else SOMEONE_ELSE if said_by is False and is_short else None)
    return {"clip": quotes.clip(place.path, place.hits, voices[place.path]), "check": reason}


def speaks(place: Place, name: str, voices: Voices) -> bool | None:
    """Whether the speaker, or the name of the file, is the name in the script. None: nobody knows."""
    who = {w[3] for hit in place.hits for w in voices[place.path][hit.first : hit.last + 1] if w[3] and not speakers.UNNAMED.fullmatch(w[3])}
    if names(name) & names(" ".join([*who, place.path.stem])):
        return True
    return False if who else None


def names(text: str) -> set[str]:
    return set(re.findall(r"[^\W\d_]{3,}", text.lower()))


def same_moment(a: Place, b: Place, voices: Voices) -> bool:
    """The same place, or the same moment in a copy of the recording or on another microphone."""
    start, other = (voices[place.path][place.hits[0].first][1] for place in (a, b))
    if a.path == b.path:
        return a.hits[0].first <= b.hits[-1].last and b.hits[0].first <= a.hits[-1].last
    return abs(start - other) <= SAME_MOMENT
