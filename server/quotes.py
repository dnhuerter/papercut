"""Finds the lines of a script in the transcripts: what is there word for word was said in a recording.

Three words in a row that a line and a transcript share point to a place. Every place is then compared
word by word. Whisper mishears and editors smooth, so a long line may differ a little, a short one not.
"""

from __future__ import annotations

import re
from collections import Counter, defaultdict
from difflib import SequenceMatcher
from pathlib import Path
from typing import NamedTuple

import speakers
from files import audio_files
from transcripts import SEARCH_DEPTH, searchable, transcript_path

ROW = 3  # words in a row that point to a place
SHORTEST = 4  # words; shorter lines are said everywhere
LONG = 8  # words from which a line may differ
ALIKE = 0.72  # how much of a long line must be the same
SPREAD = 0.3  # how much longer the spoken words may be than the line
BEST = 3  # places compared word by word, the ones with the most rows in common
LABEL = re.compile(r"^[^:]{1,60}:(?!//)\s+")
LEFT_OUT = re.compile(r"[\[(]?\s*(?:\.{3}|…)\s*[\])]?")


class Hit(NamedTuple):
    first: int  # word in the transcript
    last: int
    score: float


def find_quotes(folder: Path, lines: list[str]) -> list[dict | None]:
    """For every line the best place in the transcripts below a folder, or None."""
    if folder == Path.home():
        return [None] * len(lines)  # the app asks while the user writes, and a whole home folder takes too long
    best: dict[int, tuple[Path, Hit]] = {}
    for p in audio_files(folder, SEARCH_DEPTH):
        if not transcript_path(p):
            continue
        for number, hit in find_lines(lines, searchable(p)[1]).items():
            if number not in best or hit.score > best[number][1].score:
                best[number] = (p, hit)
    return [place(*best[i]) if i in best else None for i in range(len(lines))]


def place(p: Path, hit: Hit) -> dict:
    words = speakers.load(p)["words"][hit.first : hit.last + 1]
    speaker, _ = Counter(w[3] for w in words).most_common(1)[0]
    return {"path": str(p), "name": p.name, "start": words[0][1], "end": words[-1][2], "speaker": speaker}


# ---------- one transcript, as words without punctuation ----------
def find_lines(lines: list[str], spoken: list[str]) -> dict[int, Hit]:
    """{number of the line: its best place}. A line that leaves something out counts with its longest piece."""
    return find_pieces([longest_piece(line) for line in lines], spoken)


def find_pieces(pieces: list[list[str]], spoken: list[str]) -> dict[int, Hit]:
    """The same for lines that are words already."""
    found = {}
    for number, starts in places(pieces, spoken).items():
        hits = filter(None, (compare(pieces[number], spoken, start) for start in starts))
        best = max(hits, key=lambda hit: hit.score, default=None)
        if best:
            found[number] = best
    return found


def longest_piece(line: str) -> list[str]:
    return max(map(plain, LEFT_OUT.split(LABEL.sub("", line))), key=len)


def plain(text: str) -> list[str]:
    """The words of a text as they are compared."""
    return re.sub(r"[^\w\s']", "", text.lower()).split()


def places(pieces: list[list[str]], spoken: list[str], most: int = BEST) -> dict[int, list[int]]:
    """Where each line may begin: the transcript is read once for all lines."""
    rows = defaultdict(list)
    for number, piece in enumerate(pieces):
        for at in range(len(piece) - ROW + 1) if len(piece) >= SHORTEST else ():
            rows[tuple(piece[at : at + ROW])].append((number, at))
    starts = defaultdict(Counter)
    for i, row in enumerate(zip(*(spoken[n:] for n in range(ROW)))):
        for number, at in rows.get(row, ()):
            starts[number][max(0, i - at)] += 1
    return {number: [start for start, _ in counts.most_common(most)] for number, counts in starts.items()}


def compare(piece: list[str], spoken: list[str], start: int) -> Hit | None:
    if len(piece) < LONG:
        same = spoken[start : start + len(piece)] == piece
        return Hit(start, start + len(piece) - 1, 1) if same else None
    hit = nearest(piece, spoken, start)
    return hit if hit.score >= ALIKE else None


def nearest(piece: list[str], spoken: list[str], start: int) -> Hit:
    """What comes closest to a piece around a place that shares a row of words with it."""
    room = int(len(piece) * SPREAD)
    start = max(0, start - room)
    around = spoken[start : start + len(piece) + 2 * room]
    blocks = [b for b in SequenceMatcher(None, piece, around, autojunk=False).get_matching_blocks() if b.size]
    first, last = blocks[0].b, blocks[-1].b + blocks[-1].size - 1
    score = sum(b.size for b in blocks) / max(len(piece), last - first + 1)
    return Hit(start + first, start + last, score)


# ---------- a clip ----------
def clip(p: Path, hits: list[Hit], words: list[list]) -> dict:
    """The clip with these passages of a recording. `words` are its words with their speakers."""
    parts = [words[hit.first : hit.last + 1] for hit in joined(hits)]
    voices = {w[3] for part in parts for w in part}
    return {
        "path": str(p),
        "name": p.name,
        "parts": [{"start": part[0][1], "end": part[-1][2]} for part in parts],
        "text": " ".join(w[0] for part in parts for w in part),
        "speaker": voices.pop() if len(voices) == 1 else None,
    }


def joined(hits: list[Hit]) -> list[Hit]:
    """Pieces that follow each other word for word are one: nothing was left out between them."""
    rows: list[Hit] = []
    for hit in hits:
        if rows and hit.first == rows[-1].last + 1:
            rows[-1] = rows[-1]._replace(last=hit.last)
        else:
            rows.append(hit)
    return rows
