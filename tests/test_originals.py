"""The Word files that scripts were imported from."""

import base64
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "server"))
import originals  # noqa: E402
from params import Refused  # noqa: E402

FILE = originals.ZIP + b"a script"


class Originals(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        patch = mock.patch.object(originals, "ORIGINALS", Path(folder.name) / "originals")
        patch.start()
        self.addCleanup(patch.stop)

    def test_a_file_comes_back_unchanged_and_is_kept_once(self):
        data = base64.b64encode(FILE).decode()
        key = originals.keep(data)
        self.assertEqual(originals.keep(data), key)
        self.assertEqual(originals.find(key).read_bytes(), FILE)
        self.assertEqual(len(list(originals.ORIGINALS.iterdir())), 1)

    def test_only_word_files_are_kept(self):
        for data in (None, 5, "no base64!", base64.b64encode(b"text").decode()):
            with self.assertRaises(Refused):
                originals.keep(data)

    def test_a_key_never_leads_to_another_file(self):
        for key in (None, "", "0" * 64, "../state", "../" * 20 + "etc"):
            with self.assertRaises(Refused):
                originals.find(key)


if __name__ == "__main__":
    unittest.main()
