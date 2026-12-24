"""Folders and the recordings in them: the list, the Mac's open dialog, the import from a link."""

from __future__ import annotations

from pathlib import Path

import audio
import jobs
import links
import mac
import transcripts
from files import add_root, allowed, is_audio, only_in_icloud, picked, roots, set_picked
from params import Refused, folder_param, mac_only


def get_list(q: dict) -> dict:
    """One folder; without a path, the folders the app may browse and the recordings picked one by one."""
    if not q.get("path"):
        dirs = [{"name": str(r), "path": str(r)} for r in roots()]
        return {"path": None, "parent": None, "dirs": dirs, "files": [file_entry(p) for p in picked() if p.is_file()]}
    folder = folder_param(q)
    try:
        entries = sorted((p for p in folder.iterdir() if not p.name.startswith(".")), key=lambda p: p.name.lower())
    except PermissionError as e:
        raise Refused("No permission for this folder", 403) from e
    has_parent = folder not in roots() and allowed(folder.parent)
    return {
        "path": str(folder),
        "parent": str(folder.parent) if has_parent else None,
        "dirs": [{"name": p.name, "path": str(p)} for p in entries if p.is_dir() and not p.is_symlink()],
        "files": [file_entry(p) for p in entries if is_audio(p.name) and p.is_file()],
        "import": jobs.running(str(folder)),
    }


def file_entry(p: Path) -> dict:
    # only the fast way: a folder can hold hundreds of files
    info = None if only_in_icloud(p) else audio.wav_info(p)
    return {
        "name": p.name,
        "path": str(p),
        "modified": p.stat().st_mtime,
        "duration": info["frames"] / info["rate"] if info and info["rate"] else None,
        "transcript": transcripts.transcript_path(p) is not None,
    }


def post_pick_recordings(_) -> dict:
    """The Mac's open dialog. Folders outside the allowed ones are added to them, single files to the list at the start."""
    mac_only("The open dialog")
    chosen = mac.choose_recordings()
    folders = [p for p in chosen if p.is_dir()]
    files = [p for p in chosen if p.is_file() and is_audio(p.name)]
    for folder in folders:
        if not allowed(folder):
            add_root(folder)
    if files:
        known = picked()
        set_picked([*known, *(p for p in files if p not in known)])
    return {"folders": [str(p) for p in folders], "files": [str(p) for p in files]}


def post_unlist(q: dict) -> dict:
    """Takes a picked recording off the list at the start. The file stays."""
    set_picked([p for p in picked() if str(p) != q.get("path")])
    return {"ok": True}


def post_import(q: dict) -> dict:
    """Downloads the sound behind a public link into a folder."""
    folder = folder_param(q)
    link = links.web_address(q.get("link") or "")
    if not link:
        raise Refused("This is not a web link. It should start with https://")
    if not links.downloader() or not audio.ffmpeg():
        raise Refused("The import needs yt-dlp and ffmpeg. Run 'Setup ScriptToPod.command' once.", 409)
    if jobs.running(str(folder)):
        raise Refused("Another import into this folder is still running", 409)
    return {"job": links.start(link, folder)}
