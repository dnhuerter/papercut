"""Search in the transcripts of a folder, by words and by meaning."""

from __future__ import annotations

import audio
import linked
import links
import meaning
import meaning_model
import nearby
import quotes
import transcripts
from params import Refused, folder_param


def get_transcripts(q: dict) -> dict:
    return {"items": transcripts.list_transcripts(folder_param(q))}


def get_search(q: dict) -> dict:
    return transcripts.search_transcripts(None if q.get("path") == "*" else folder_param(q), q.get("q", ""))


def post_meaning(q: dict) -> dict:
    """Gets a folder ready for the search by meaning. No job: it is ready."""
    folder = None if q.get("path") == "*" else folder_param(q)
    if not meaning_model.available():
        raise Refused(meaning_model.NO_MODEL, 409)
    return {"job": meaning.start(folder)}


def get_meaning(q: dict) -> dict:
    return meaning.search(None if q.get("path") == "*" else folder_param(q), q.get("q", ""))


def post_quotes(q: dict) -> dict:
    """Which lines of a script were said in the recordings of a folder."""
    return {"found": quotes.find_quotes(folder_param(q), [str(line) for line in q.get("lines", [])])}


def post_nearby(q: dict) -> dict:
    """The quotes of a script as clips from the recordings of a folder."""
    wanted = [{"text": str(quote["text"]), "speaker": quote.get("speaker")} for quote in q.get("quotes", [])]
    return nearby.find_clips(folder_param(q), wanted)


def post_linked(q: dict) -> dict:
    """Gets a quote of a script from the recording behind its link."""
    link = links.web_address(q.get("link") or "")
    if not link:
        raise Refused("This is not a web link")
    if not links.downloader() or not audio.ffmpeg():
        raise Refused(links.NOT_READY, 409)
    return {"job": linked.start(link, [str(line) for line in q.get("lines", [])])}
