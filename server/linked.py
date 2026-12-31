"""Quotes with a link: downloads the recording behind the link, transcribes it and finds the quote in it.

Nobody clicks for this, the app asks for every quote in a script that has a link. So the recordings go to a
folder of their own, and a link is downloaded only once.
"""

from __future__ import annotations

import ipaddress
import os
import re
import socket
import threading
import urllib.parse
from pathlib import Path

import jobs
import links
import quotes
import speakers
import transcription
import whisper_speed
from files import DATA, LINKED, read_json, write_json
from transcripts import searchable, transcript_path

KNOWN = DATA / "links.json"  # {link: its recording}
NOT_SAID = "these words are not in the recording behind the link"
NO_RECORDING = "there is no recording behind the link"

_download = threading.Lock()  # one after the other, so that no link is downloaded twice


def start(link: str, lines: list[str]) -> str:
    """Looks for a quote in the background; returns the job. `lines` are ways to read the same quote, the best one first."""
    return jobs.start(lambda job: find(link, lines, lambda step: jobs.update(job, step=step)), step="Connecting")


def find(link: str, lines: list[str], on_step) -> dict:
    """{"clip"}, or {"why"} if asking again would not help. Everything else is an error."""
    p = recording(link, on_step)
    if not p:
        return {"why": NO_RECORDING}
    if not transcript_path(p):
        on_step("Transcribing")
        transcribe(p)
    clip = next(filter(None, (cut(p, line) for line in lines)), None)
    return {"clip": clip} if clip else {"why": NOT_SAID}


def recording(link: str, on_step) -> Path | None:
    """The recording behind a link, downloaded the first time. None if there is none, for example behind an article."""
    with _download:
        known = read_json(KNOWN, {})
        if link in known and Path(known[link]).is_file():
            return Path(known[link])
        if is_private(link):
            return None
        LINKED.mkdir(parents=True, exist_ok=True)
        try:
            p = links.fetch(link, LINKED, on_step)
        except RuntimeError as e:
            if str(e).startswith(("Unsupported URL", links.NOTHING_FOUND)):
                return None
            raise
        write_json(KNOWN, {**known, link: str(p)})
        return p


def is_private(link: str) -> bool:
    """A script from someone else must not make this computer call its own services or others in the network at home."""
    if os.environ.get("SCRIPTTOPOD_PRIVATE_LINKS"):  # for the tests, which have their own web server
        return False
    try:
        found = socket.getaddrinfo(urllib.parse.urlparse(link).hostname, None)
    except (OSError, UnicodeError):
        return False  # no such address, or offline: the download says so
    return any(not ipaddress.ip_address(address[0].split("%")[0]).is_global for *_, address in found)


def transcribe(p: Path) -> None:
    """Goes to the front of the queue, so that never two recordings are transcribed at once."""
    if not whisper_speed.available(whisper_speed.chosen_speed()):
        raise RuntimeError(transcription.NO_WHISPER)
    error = transcription.finish(p)
    if error:
        raise RuntimeError(error)


# ---------- the quote ----------
def cut(p: Path, line: str) -> dict | None:
    """The quote as a clip: what it leaves out with dots is cut out. Dots may also be a pause, then it is one piece."""
    spoken = searchable(p)[1]
    hits = passages(quotes.LEFT_OUT.split(line), spoken) or passages([quotes.LEFT_OUT.sub(" ", line)], spoken)
    if not hits:
        return None
    words = speakers.load(p)["words"]
    parts = [words[hit.first : hit.last + 1] for hit in hits]
    voices = {w[3] for part in parts for w in part}
    return {
        "path": str(p),
        "name": p.name,
        "parts": [{"start": part[0][1], "end": part[-1][2]} for part in parts],
        "text": " ".join(w[0] for part in parts for w in part),
        "speaker": voices.pop() if len(voices) == 1 else None,
    }


def passages(texts: list[str], spoken: list[str]) -> list[quotes.Hit]:
    """Where the pieces of a quote are said. Empty unless every piece is there, in this order."""
    pieces = [words for words in (re.sub(r"[^\w\s']", "", text.lower()).split() for text in texts) if words]
    found = quotes.find_pieces(pieces, spoken)
    hits = [found[number] for number in sorted(found)]
    if len(hits) < len(pieces) or any(b.first <= a.last for a, b in zip(hits, hits[1:])):
        return []
    return joined(hits)


def joined(hits: list[quotes.Hit]) -> list[quotes.Hit]:
    """Pieces that follow each other word for word are one: nothing was left out between them."""
    rows: list[quotes.Hit] = []
    for hit in hits:
        if rows and hit.first == rows[-1].last + 1:
            rows[-1] = rows[-1]._replace(last=hit.last)
        else:
            rows.append(hit)
    return rows
