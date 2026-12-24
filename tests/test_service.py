"""Unit tests for the local service: user data is never lost, transcripts, search and byte ranges.

python3 -m unittest discover -s tests -p "test_*.py"
"""

import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "server"))
import files  # noqa: E402
import scripttopod  # noqa: E402
import transcripts  # noqa: E402


class Json(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.file = Path(folder.name) / "state.json"

    def test_missing_file_gives_the_default(self):
        self.assertIsNone(files.read_json(self.file, None))

    def test_damaged_user_data_is_an_error_not_an_empty_start(self):
        self.file.write_text('{"scripts": [')
        with self.assertRaises(files.DamagedFile):
            files.read_json(self.file, None)
        self.assertEqual(files.read_cache(self.file, "again"), "again")

    def test_write_then_read(self):
        files.write_json(self.file, {"title": "Größe"})
        self.assertEqual(files.read_json(self.file, None), {"title": "Größe"})


class Transcripts(unittest.TestCase):
    def test_words_without_timings_are_spread_evenly(self):
        words = transcripts.segment_words({"start": 10, "end": 12, "text": " two words", "speaker": "Maya"})
        self.assertEqual(words, [["two", 10, 11, "Maya"], ["words", 11, 12, "Maya"]])

    def test_phrase_may_end_unfinished(self):
        plain = ["the", "night", "shift", "the", "nightmare"]
        self.assertEqual(transcripts.phrase_positions(plain, ["the", "nigh"]), [0, 3])
        self.assertEqual(transcripts.phrase_positions(plain, ["nigh", "shift"]), [])
        self.assertEqual(transcripts.phrase_positions(plain, ["nightmare"]), [4])

    def test_transcript_belongs_to_exactly_one_recording(self):
        with tempfile.TemporaryDirectory() as folder:
            take = Path(folder) / "Take 1.wav"
            take.write_bytes(b"")
            (Path(folder) / "Take 10.json").write_text(json.dumps({"segments": []}))
            self.assertIsNone(transcripts.transcript_path(take))
            own = Path(folder) / "Take 1-0a1b2c3d.json"
            own.write_text("{}")
            self.assertEqual(transcripts.transcript_path(take), own)


class ByteRange(unittest.TestCase):
    def test_parts_of_a_file(self):
        for header, expected in [
            (None, None),
            ("bytes=-", None),
            ("bytes=0-9", (0, 9)),
            ("bytes=90-", (90, 99)),
            ("bytes=90-500", (90, 99)),
            ("bytes=-10", (90, 99)),
        ]:
            self.assertEqual(scripttopod.byte_range(header, 100), expected, header)

    def test_part_behind_the_end(self):
        start, end = scripttopod.byte_range("bytes=100-", 100)
        self.assertGreater(start, end)


if __name__ == "__main__":
    unittest.main()
