"""Transcribing one recording, or a folder one after the other."""

from __future__ import annotations

import transcription
from params import Refused, folder_param, recording_param
from whisper_setup import whisper_setup


def post_transcribe(q: dict) -> dict:
    p = recording_param(q)
    if not whisper_setup():
        raise Refused('No local Whisper found. Set "whisperPython" in data/config.json.', 409)
    return {"job": transcription.start(p)}


def get_queue(q: dict) -> dict:
    return transcription.status(folder_param(q))


def post_queue(q: dict) -> dict:
    folder = folder_param(q)
    if q.get("action") == "cancel":
        transcription.cancel(folder)
        return transcription.status(folder)
    added = transcription.add(folder)
    return {"added": added, **transcription.status(folder)}
