"""The rough cut export and its folder."""

from __future__ import annotations

from pathlib import Path

import audio
import mac
import rough_cut
from files import EXPORTS
from params import Refused, mac_only, recording_param


def post_export(q: dict) -> dict:
    items = q.get("items") or []
    for item in items:
        if item.get("type") == "clip":
            item["source"] = str(recording_param({"path": item.get("source"), "name": item.get("name")}))
    ffmpeg = audio.ffmpeg()
    if not ffmpeg:
        raise Refused("The export needs ffmpeg. Run 'Setup ScriptToPod.command' once.", 409)
    return {"job": rough_cut.start(str(q.get("title") or "Rough cut"), items, ffmpeg)}


def post_reveal(q: dict) -> dict:
    p = Path(q.get("path") or "").resolve()
    if EXPORTS.resolve() not in [p, *p.parents] or not p.exists():
        raise Refused("Not found", 404)
    mac_only("Show in Finder")
    mac.show_in_finder(p)
    return {"ok": True}
