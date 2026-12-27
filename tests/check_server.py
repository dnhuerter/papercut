"""Run the server tests with a private cache and logs, even in a production checkout."""

import os
import tempfile
import unittest
from pathlib import Path

if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as folder:
        os.environ["SCRIPTTOPOD_DATA"] = str(Path(folder) / "data")
        os.environ["SCRIPTTOPOD_EXPORTS"] = str(Path(folder) / "exports")
        suite = unittest.defaultTestLoader.discover(str(Path(__file__).parent), pattern="test_*.py")
        result = unittest.TextTestRunner().run(suite)
        raise SystemExit(0 if result.wasSuccessful() else 1)
