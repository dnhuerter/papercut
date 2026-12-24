#!/usr/bin/env python3
"""ScriptToPod local service: the web server. Python 3 standard library only.

Serves the app and answers its requests; the work itself is in the modules next to this one.
Binds to 127.0.0.1, and only accepts requests from this machine.

    python3 server/scripttopod.py            # http://127.0.0.1:8790
"""

from __future__ import annotations

import json
import mimetypes
import os
import re
import subprocess
import sys
import threading
import time
import urllib.parse
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import audio
import jobs
import links
import mac
import meaning
import meaning_model
import rough_cut
import speakers
import transcription
import transcripts
import whisper_speed
from files import (
    CACHE,
    DATA,
    EXPORTS,
    ROOT,
    STATE,
    DamagedFile,
    add_root,
    allowed,
    config,
    is_audio,
    markers_file,
    only_in_icloud,
    picked,
    read_json,
    roots,
    set_picked,
    write_json,
)
from whisper_setup import whisper_setup

HOST, PORT = "127.0.0.1", int(os.environ.get("SCRIPTTOPOD_PORT", "8790"))
APP = ROOT / "app" / "index.html"
SCANS = ROOT / "assets" / "scans"  # replaceable pictures, see CREDITS.md
BACKUPS = DATA / "backups"
BACKUPS_KEPT = 48  # one per hour
MAX_BODY = 50 * 1024 * 1024
LOCAL = r"(127\.0\.0\.1|localhost)(:\d+)?"


class Refused(Exception):
    """A request that cannot be answered, with the reason for the user."""

    def __init__(self, message: str, status: int = 400):
        super().__init__(message)
        self.status = status


# ---------- answers: each gets the request's parameters and returns JSON ----------
def get_health(_) -> dict:
    return {
        "ok": True,
        "whisper": bool(whisper_setup()),
        "speed": whisper_speed.status(),
        "ffmpeg": bool(audio.ffmpeg()),
        "roots": [str(r) for r in roots()],
        "home": str(ROOT),
        "exports": str(EXPORTS),
    }


def get_state(_):
    return read_json(STATE, None)


def put_state(state: dict) -> dict:
    if not isinstance(state, dict) or not isinstance(state.get("scripts"), list):
        raise Refused("Invalid state")
    write_json(STATE, state)
    backup(state)
    return {"ok": True}


def backup(state: dict) -> None:
    """Keep one backup per hour."""
    file = BACKUPS / time.strftime("state-%Y%m%d-%H.json")
    if file.exists():
        return
    write_json(file, state)
    for old in sorted(BACKUPS.glob("state-*.json"))[:-BACKUPS_KEPT]:
        old.unlink()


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


def get_recording(q: dict) -> dict:
    p = recording_param(q)
    return {
        "path": str(p),
        "name": p.name,
        "job": jobs.running(str(p)),
        "duration": audio.duration(p),
        "transcript": speakers.load(p),
        "markers": read_json(markers_file(p), []),
    }


def get_peaks(q: dict) -> dict:
    return audio.peaks(recording_param(q))


def put_markers(q: dict) -> dict:
    write_json(markers_file(recording_param(q)), q.get("markers", []))
    return {"ok": True}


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


def get_queue(q: dict) -> dict:
    return transcription.status(folder_param(q))


def post_queue(q: dict) -> dict:
    folder = folder_param(q)
    if q.get("action") == "cancel":
        transcription.cancel(folder)
        return transcription.status(folder)
    added = transcription.add(folder)
    return {"added": added, **transcription.status(folder)}


def post_transcribe(q: dict) -> dict:
    p = recording_param(q)
    if not whisper_setup():
        raise Refused('No local Whisper found. Set "whisperPython" in data/config.json.', 409)
    return {"job": transcription.start(p)}


def put_speed(q: dict) -> dict:
    """Fast or accurate, for the next transcriptions. The one that is running goes on as it is."""
    if q.get("speed") not in whisper_speed.CHOICES:
        raise Refused("Unknown speed")
    whisper_speed.choose_speed(q["speed"])
    return whisper_speed.status()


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


def post_speakers(q: dict) -> dict:
    p = recording_param(q)
    if not transcripts.transcript_path(p):
        raise Refused("Transcribe the recording first", 409)
    return {"job": speakers.start(p)}


def put_speakers(q: dict) -> dict:
    speakers.rename(recording_param(q), str(q["from"]), str(q["to"]))
    return {"ok": True}


def post_export(q: dict) -> dict:
    items = q.get("items") or []
    for item in items:
        if item.get("type") == "clip":
            item["source"] = str(recording_param({"path": item.get("source"), "name": item.get("name")}))
    ffmpeg = audio.ffmpeg()
    if not ffmpeg:
        raise Refused("The export needs ffmpeg. Run 'Setup ScriptToPod.command' once.", 409)
    return {"job": rough_cut.start(str(q.get("title") or "Rough cut"), items, ffmpeg)}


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


def post_reveal(q: dict) -> dict:
    p = Path(q.get("path") or "").resolve()
    if EXPORTS.resolve() not in [p, *p.parents] or not p.exists():
        raise Refused("Not found", 404)
    mac_only("Show in Finder")
    mac.show_in_finder(p)
    return {"ok": True}


ROUTES = {
    ("GET", "/api/health"): get_health,
    ("GET", "/api/state"): get_state,
    ("PUT", "/api/state"): put_state,
    ("GET", "/api/list"): get_list,
    ("GET", "/api/recording"): get_recording,
    ("GET", "/api/peaks"): get_peaks,
    ("PUT", "/api/markers"): put_markers,
    ("GET", "/api/transcripts"): get_transcripts,
    ("GET", "/api/search"): get_search,
    ("POST", "/api/meaning"): post_meaning,
    ("GET", "/api/meaning"): get_meaning,
    ("GET", "/api/queue"): get_queue,
    ("POST", "/api/queue"): post_queue,
    ("POST", "/api/transcribe"): post_transcribe,
    ("PUT", "/api/speed"): put_speed,
    ("POST", "/api/import"): post_import,
    ("POST", "/api/speakers"): post_speakers,
    ("PUT", "/api/speakers"): put_speakers,
    ("POST", "/api/export"): post_export,
    ("POST", "/api/pick-recordings"): post_pick_recordings,
    ("POST", "/api/unlist"): post_unlist,
    ("POST", "/api/reveal"): post_reveal,
}


# ---------- parameters ----------
def folder_param(q: dict) -> Path:
    p = Path(q.get("path") or "").expanduser().resolve()
    if not q.get("path") or not allowed(p) or not p.is_dir():
        raise Refused("Folder not found", 404)
    return p


def recording_param(q: dict) -> Path:
    p = Path(q.get("path") or "").expanduser().resolve()
    if not q.get("path") or not allowed(p) or not p.is_file():
        raise Refused(f"Recording not found: {q.get('name') or p.name}", 404)
    return p


def mac_only(what: str) -> None:
    if sys.platform != "darwin":
        raise Refused(f"{what} is available on macOS only", 501)


# ---------- HTTP ----------
class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_):  # quiet
        pass

    def do_GET(self):
        self.answer("GET")

    def do_PUT(self):
        self.answer("PUT")

    def do_POST(self):
        self.answer("POST")

    def answer(self, method: str) -> None:
        url = urllib.parse.urlparse(self.path)
        try:
            self.check_origin()
            if method == "GET" and self.send_known_file(url):
                return
            params = self.query(url) if method == "GET" else self.body()
            if method == "GET" and url.path.startswith("/api/jobs/"):
                return self.send_json(jobs.get(url.path.rsplit("/", 1)[1]))
            route = ROUTES.get((method, url.path))
            if not route:
                raise Refused("Not found", 404)
            self.send_json(route(params))
        except (BrokenPipeError, ConnectionResetError):
            pass  # the browser went on, for example to another place in a recording
        except Refused as e:
            self.send_json({"error": str(e)}, e.status)
        except Exception as e:  # noqa: BLE001 - the app shows the message, the service window the place
            print(f"{method} {url.path} failed: {type(e).__name__}: {e}", flush=True)
            self.send_json({"error": str(e)}, 500)

    def check_origin(self) -> None:
        """Other websites must not reach the service through the user's browser."""
        host, origin = self.headers.get("Host") or "", self.headers.get("Origin")
        if not re.fullmatch(LOCAL, host) or (origin and not re.fullmatch("http://" + LOCAL, origin)):
            raise Refused("Only for the app on this machine", HTTPStatus.FORBIDDEN)

    @staticmethod
    def query(url) -> dict:
        return {k: v[0] for k, v in urllib.parse.parse_qs(url.query).items()}

    def body(self) -> dict:
        n = int(self.headers.get("Content-Length") or 0)
        if n > MAX_BODY:
            raise Refused("Request too large", 413)
        return json.loads(self.rfile.read(n) or b"{}")

    def send_json(self, value, status: int = 200) -> None:
        body = json.dumps(value, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    # ----- files -----
    def send_known_file(self, url) -> bool:
        """The app itself, its pictures, and recordings. False if the address is none of these."""
        if url.path in ("/", "/index.html"):
            if not APP.exists():
                raise Refused("Build missing: run npm run build", 404)
            self.send_file(APP, "text/html; charset=utf-8")
        elif url.path.startswith("/scans/"):
            self.send_picture(url.path[len("/scans/") :])
        elif url.path == "/api/audio":
            p = recording_param(self.query(url))
            self.send_file(p, mimetypes.guess_type(p.name)[0] or "application/octet-stream")
        else:
            return False
        return True

    def send_picture(self, name: str) -> None:
        kind = mimetypes.guess_type(name)[0] or ""
        file = SCANS / name
        if "/" in name or name.startswith(".") or not kind.startswith("image/") or not file.is_file():
            raise Refused("Not found", 404)
        self.send_file(file, kind)

    def send_file(self, p: Path, kind: str) -> None:
        """Whole, or the part the browser asks for: a recording can be hours long."""
        size = p.stat().st_size
        part = byte_range(self.headers.get("Range"), size)
        start, end = part or (0, size - 1)
        if part and start > end:
            self.send_response(HTTPStatus.REQUESTED_RANGE_NOT_SATISFIABLE)
            self.send_header("Content-Range", f"bytes */{size}")
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        self.send_response(HTTPStatus.PARTIAL_CONTENT if part else HTTPStatus.OK)
        if part:
            self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(end - start + 1))
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        with open(p, "rb") as f:
            f.seek(start)
            left = end - start + 1
            while left > 0 and (chunk := f.read(min(1 << 20, left))):
                self.wfile.write(chunk)
                left -= len(chunk)


def byte_range(header: str | None, size: int) -> tuple[int, int] | None:
    """First and last byte of a Range header; first > last means that the file has no such part."""
    m = re.fullmatch(r"bytes=(\d*)-(\d*)", header or "")
    if not m or not (m[1] or m[2]):
        return None
    if not m[1]:  # the last n bytes
        return max(0, size - int(m[2])), size - 1
    return int(m[1]), min(int(m[2] or size), size - 1)


def main() -> None:
    CACHE.mkdir(parents=True, exist_ok=True)
    try:
        config()
    except DamagedFile as e:
        sys.exit(str(e))
    try:
        httpd = ThreadingHTTPServer((HOST, PORT), Handler)
    except OSError:
        sys.exit(f"ScriptToPod already running? Port {PORT} is busy. Open http://{HOST}:{PORT}/")
    threading.Thread(target=transcription.work, daemon=True).start()
    url = f"http://{HOST}:{PORT}/"
    print(f"ScriptToPod running at {url}  (Ctrl+C to stop)", flush=True)
    if "--no-browser" not in sys.argv and sys.platform == "darwin":
        subprocess.Popen(["open", url])
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
