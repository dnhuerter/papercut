#!/usr/bin/env python3
"""Papercut local service. Python 3 standard library only.

Starts the web server. web.py takes the requests, routes.py leads each one to its answer.
Binds to 127.0.0.1, and only accepts requests from this machine.

    python3 server/scripttopod.py            # http://127.0.0.1:8790
    python3 server/scripttopod.py --app      # started by the Mac app, ends together with it
"""

from __future__ import annotations

import os
import signal
import subprocess
import sys
import threading
from http.server import ThreadingHTTPServer

import places
import transcription
from files import CACHE, DamagedFile, config
from web import Handler

HOST, PORT = "127.0.0.1", int(os.environ.get("SCRIPTTOPOD_PORT", "8790"))


def end_with_app() -> None:
    """The Mac app holds the other end of our input. When it quits or crashes, everything here stops."""
    if os.getpgrp() != os.getpid():  # a group of our own: the signal reaches Whisper and the other workers, not the app
        os.setpgrp()
    threading.Thread(target=_wait_for_app, daemon=True).start()


def _wait_for_app() -> None:
    sys.stdin.buffer.read()
    os.killpg(0, signal.SIGTERM)


def main() -> None:
    from_app = "--app" in sys.argv
    if from_app:
        end_with_app()
    CACHE.mkdir(parents=True, exist_ok=True)
    try:
        config()
    except DamagedFile as e:
        sys.exit(str(e))
    try:
        httpd = ThreadingHTTPServer((HOST, PORT), Handler)
    except OSError:
        sys.exit(f"Papercut already running? Port {PORT} is busy. Open http://{HOST}:{PORT}/")
    threading.Thread(target=transcription.work, daemon=True).start()
    threading.Thread(target=places.remember_used, daemon=True).start()
    url = f"http://{HOST}:{PORT}/"
    print(f"Papercut running at {url}  (Ctrl+C to stop)", flush=True)
    if not from_app and "--no-browser" not in sys.argv and sys.platform == "darwin":
        subprocess.Popen(["open", url])
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
