"""HTTP: takes requests from this machine, sends JSON and files. The answers come from routes.py."""

from __future__ import annotations

import json
import mimetypes
import re
import urllib.parse
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler
from pathlib import Path

import jobs
from files import ROOT
from params import Refused, recording_param
from routes import ROUTES

APP = ROOT / "app" / "index.html"
SCANS = ROOT / "assets" / "scans"  # replaceable pictures, see CREDITS.md
MAX_BODY = 50 * 1024 * 1024
LOCAL = r"(127\.0\.0\.1|localhost)(:\d+)?"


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
