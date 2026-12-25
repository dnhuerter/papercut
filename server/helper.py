"""A process with a model that answers one request after another: the search by meaning, and the voice.

Loading a model takes a moment, so the process stays for the next request and leaves after a while.
"""

from __future__ import annotations

import json
import subprocess
import threading
from collections.abc import Callable
from pathlib import Path

from whisper_setup import worker_error

IDLE = 600  # seconds without a request until the process gives its memory back


class Helper:
    """`command` gives the program, `log` its errors, `what` it does is for the user."""

    def __init__(self, what: str, command: Callable[[], list[str]], log: Callable[[], Path]):
        self.what, self.command, self.log = what, command, log
        self.lock = threading.Lock()  # one request at a time
        self.process: subprocess.Popen | None = None
        self.leave: threading.Timer | None = None

    def ask(self, request: dict):
        """Sends one request, one line of JSON each way."""
        with self.lock:
            if self.leave:
                self.leave.cancel()
            if not self.process or self.process.poll() is not None:
                self.process = self.start()
            answer = self.exchange(self.process, json.dumps(request))
            self.leave = threading.Timer(IDLE, self.stop)
            self.leave.daemon = True
            self.leave.start()
        return json.loads(answer)

    def exchange(self, process: subprocess.Popen, line: str) -> str:
        try:
            process.stdin.write(line + "\n")
            process.stdin.flush()
            answer = process.stdout.readline()
        except BrokenPipeError:
            answer = ""
        if not answer:  # it crashed; the next request starts a new one
            process.wait()
            raise RuntimeError(worker_error(self.log().read_text(errors="replace"), self.what, process.args[0]))
        return answer

    def start(self) -> subprocess.Popen:
        program, log = self.command(), self.log()
        log.parent.mkdir(parents=True, exist_ok=True)
        with open(log, "w") as errors:
            return subprocess.Popen(program, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=errors, text=True, encoding="utf-8")

    def stop(self) -> None:
        """The process ends when nobody can ask it any more."""
        with self.lock:
            if self.process:
                self.process.communicate()
                self.process = None
