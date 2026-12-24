#!/usr/bin/env python3
"""ScriptToPod local service. Python 3 standard library only.

Starts the web server. web.py takes the requests, routes.py leads each one to its answer.
Binds to 127.0.0.1, and only accepts requests from this machine.

    python3 server/scripttopod.py            # http://127.0.0.1:8790
"""

from __future__ import annotations

import os
import subprocess
import sys
import threading
from http.server import ThreadingHTTPServer

import transcription
from files import CACHE, DamagedFile, config
from web import Handler

HOST, PORT = "127.0.0.1", int(os.environ.get("SCRIPTTOPOD_PORT", "8790"))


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
