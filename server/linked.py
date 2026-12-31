"""Quotes with a link: downloads the recording behind the link, transcribes it and finds the quote in it.
Without the words of a quote, all of the recording is the clip.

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

import audio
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
TIME = re.compile(r"[?&#]t=(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?(?=[&#]|$)")  # where to start: t=95, t=1m35s

_download = threading.Lock()  # one after the other, so that no link is downloaded twice


def start(link: str, lines: list[str]) -> str:
    """Looks for a quote in the background; returns the job. `lines` are ways to read the same quote, the best one first; none for all of it."""
    return jobs.start(lambda job: find(link, lines, lambda step: jobs.update(job, step=step)), step="Connecting")


def find(link: str, lines: list[str], on_step) -> dict:
    """{"clip"}, or {"why"} if asking again would not help. Everything else is an error."""
    p = recording(link, on_step)
    if not p:
        return {"why": NO_RECORDING}
    if not lines:
        return {"clip": whole(p, start_time(link))}
    if not transcript_path(p):
        on_step("Transcribing")
        transcribe(p)
    clip = next(filter(None, (cut(p, line) for line in lines)), None)
    return {"clip": clip} if clip else {"why": NOT_SAID}


def recording(link: str, on_step) -> Path | None:
    """The recording behind a link, downloaded the first time. None if there is none, for example behind an article."""
    with _download:
        known = read_json(KNOWN, {})
        name = TIME.sub("", link)  # another start is the same recording
        if name in known and Path(known[name]).is_file():
            return Path(known[name])
        if is_private(link):
            return None
        LINKED.mkdir(parents=True, exist_ok=True)
        try:
            p = links.fetch(link, LINKED, on_step)
        except RuntimeError as e:
            if str(e).startswith(("Unsupported URL", links.NOTHING_FOUND)):
                return None
            raise
        write_json(KNOWN, {**known, name: str(p)})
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


# ---------- the clip ----------
def start_time(link: str) -> int:
    found = TIME.search(link)
    hours, minutes, seconds = (int(n or 0) for n in found.groups()) if found else (0, 0, 0)
    return hours * 3600 + minutes * 60 + seconds


def whole(p: Path, start: int) -> dict:
    """All of a recording, from a time on. It is there at once, the transcript follows."""
    end = audio.duration(p)
    if not end:
        raise RuntimeError(f"Could not read the length of {p.name}")
    if whisper_speed.available(whisper_speed.chosen_speed()):
        transcription.add_files([p])
    part = {"start": start if start < end else 0, "end": end}
    return {"path": str(p), "name": p.name, "parts": [part], "text": f"♪ {p.stem}", "speaker": None}


def cut(p: Path, line: str) -> dict | None:
    """The quote as a clip: what it leaves out with dots is cut out. Dots may also be a pause, then it is one piece."""
    spoken = searchable(p)[1]
    hits = passages(quotes.LEFT_OUT.split(line), spoken) or passages([quotes.LEFT_OUT.sub(" ", line)], spoken)
    if not hits:
        return None
    return quotes.clip(p, hits, speakers.load(p)["words"])


def passages(texts: list[str], spoken: list[str]) -> list[quotes.Hit]:
    """Where the pieces of a quote are said. Empty unless every piece is there, in this order."""
    pieces = [words for words in map(quotes.plain, texts) if words]
    found = quotes.find_pieces(pieces, spoken)
    hits = [found[number] for number in sorted(found)]
    if len(hits) < len(pieces) or any(b.first <= a.last for a, b in zip(hits, hits[1:])):
        return []
    return hits
