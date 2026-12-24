"""Search in the transcripts of a folder, by words and by meaning."""

from __future__ import annotations

import meaning
import meaning_model
import transcripts
from params import Refused, folder_param


def get_transcripts(q: dict) -> dict:
    return {"items": transcripts.list_transcripts(folder_param(q))}


def get_search(q: dict) -> dict:
    return transcripts.search_transcripts(folder_param(q), q.get("q", ""))


def post_meaning(q: dict) -> dict:
    """Gets a folder ready for the search by meaning. No job: it is ready."""
    folder = folder_param(q)
    if not meaning_model.available():
        raise Refused(meaning_model.NO_MODEL, 409)
    return {"job": meaning.start(folder)}


def get_meaning(q: dict) -> dict:
    return meaning.search(folder_param(q), q.get("q", ""))
