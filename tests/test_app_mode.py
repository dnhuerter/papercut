"""The service as part of the Mac app: it ends, with its workers, when the app is gone."""

import json
import os
import signal
import socket
import subprocess
import sys
import tempfile
import time
import unittest
import urllib.request
from pathlib import Path

SERVICE = Path(__file__).resolve().parent.parent / "server" / "scripttopod.py"


class EndsWithTheApp(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        with socket.socket() as s:
            s.bind(("127.0.0.1", 0))
            self.port = s.getsockname()[1]
        env = {**os.environ, "SCRIPTTOPOD_DATA": folder.name, "SCRIPTTOPOD_PORT": str(self.port)}
        self.service = subprocess.Popen([sys.executable, str(SERVICE), "--app"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, env=env)
        self.addCleanup(self.service.stdout.close)
        self.addCleanup(self.service.kill)

    def health(self) -> dict:
        for _ in range(100):
            try:
                with urllib.request.urlopen(f"http://127.0.0.1:{self.port}/api/health", timeout=10) as r:
                    return json.load(r)
            except OSError:
                time.sleep(0.1)
        self.fail("The service did not start")

    def test_runs_while_the_app_does_and_ends_after_it(self):
        self.assertFalse(self.health()["busy"])
        self.service.stdin.close()  # what the Mac does when the app quits or crashes
        self.assertEqual(self.service.wait(10), -signal.SIGTERM)


if __name__ == "__main__":
    unittest.main()
