"""Unit tests for the local service: user data is never lost, transcripts, search and byte ranges.

python3 -m unittest discover -s tests -p "test_*.py"
"""

import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "server"))
import files  # noqa: E402
import mac  # noqa: E402
import nearby  # noqa: E402
import quotes  # noqa: E402
import transcripts  # noqa: E402
import web  # noqa: E402
from answers import folders  # noqa: E402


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


class PickRecordings(unittest.TestCase):
    """What the Mac's dialog returns: folders, single recordings, or both."""

    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        tmp = Path(folder.name).resolve()
        self.config = tmp / "config.json"
        files.write_json(self.config, {"roots": [str(tmp / "home")]})
        self.outside = tmp / "drive"
        self.outside.mkdir()
        self.take, self.other = self.outside / "Take 1.wav", self.outside / "Take 2.wav"
        self.take.write_bytes(b"")
        self.other.write_bytes(b"")
        for patch in (mock.patch.object(files, "CONFIG", self.config), mock.patch.object(sys, "platform", "darwin")):
            patch.start()
            self.addCleanup(patch.stop)

    def pick(self, *paths):
        with mock.patch.object(mac, "choose_recordings", return_value=list(paths)):
            return folders.post_pick_recordings({})

    def listed(self):
        return [f["path"] for f in folders.get_list({})["files"]]

    def test_a_picked_file_is_listed_at_the_start_and_nothing_else_is_opened_up(self):
        self.assertEqual(self.pick(self.take), {"folders": [], "files": [str(self.take)]})
        self.assertEqual(self.listed(), [str(self.take)])
        self.assertTrue(files.allowed(self.take))
        self.assertFalse(files.allowed(self.other))
        self.assertFalse(files.allowed(self.outside))

    def test_picking_a_file_again_lists_it_once(self):
        self.pick(self.take)
        self.pick(self.take, self.other)
        self.assertEqual(self.listed(), [str(self.take), str(self.other)])

    def test_a_picked_folder_may_be_browsed(self):
        self.assertEqual(self.pick(self.outside), {"folders": [str(self.outside)], "files": []})
        self.assertTrue(files.allowed(self.other))
        self.assertEqual(self.listed(), [])

    def test_cancelling_changes_nothing(self):
        before = self.config.read_text()
        self.assertEqual(self.pick(), {"folders": [], "files": []})
        self.assertEqual(self.config.read_text(), before)

    def test_a_missing_file_is_not_listed_but_comes_back(self):
        self.pick(self.take)
        self.take.unlink()
        self.assertEqual(self.listed(), [])
        self.take.write_bytes(b"")
        self.assertEqual(self.listed(), [str(self.take)])

    def test_taking_a_file_off_the_list_keeps_the_file(self):
        self.pick(self.take, self.other)
        folders.post_unlist({"path": str(self.take)})
        self.assertEqual(self.listed(), [str(self.other)])
        self.assertTrue(self.take.exists())


class Recordings(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.home = Path(folder.name)
        for name in ("Interviews/Take 1.wav", "Library/Sounds/Ping.wav", "Talk.key/Data/intro.wav"):
            (self.home / name).parent.mkdir(parents=True)
            (self.home / name).write_bytes(b"")

    def in_icloud(self, name):
        """Pretends that one file or folder is in iCloud only."""
        real = os.lstat
        flags = {str(self.home / name): files.ONLY_IN_ICLOUD}
        fake = lambda p: SimpleNamespace(st_flags=flags.get(str(p), 0), st_mode=real(p).st_mode)  # noqa: E731
        return mock.patch.object(files.os, "lstat", fake)

    def names(self, folder):
        return [p.name for p in files.audio_files(folder)]

    def test_the_search_leaves_the_library_of_the_mac_alone(self):
        with mock.patch.object(files.Path, "home", return_value=self.home):
            self.assertEqual(self.names(self.home), ["Take 1.wav", "intro.wav"])
            self.assertEqual(self.names(self.home / "Library"), ["Ping.wav"], "opened on purpose")

    def test_a_link_to_a_deleted_recording_does_not_break_the_rest_of_the_folder(self):
        interviews = self.home / "Interviews"
        (interviews / "Gone.wav").symlink_to(self.home / "deleted.wav")
        (interviews / "Linked.wav").symlink_to(interviews / "Take 1.wav")
        words = {"segments": [{"start": 0, "end": 4, "text": "The whole valley was dark that night"}]}
        (interviews / "Take 1.json").write_text(json.dumps(words))
        (interviews / "Gone.json").write_text(json.dumps(words))
        self.assertEqual(self.names(interviews), ["Linked.wav", "Take 1.wav"])
        self.assertEqual([t["name"] for t in transcripts.list_transcripts(interviews)], ["Take 1.wav"])
        self.assertEqual(len(transcripts.search_transcripts(interviews, "valley")["hits"]), 1)
        line = "The whole valley was dark that night."
        self.assertEqual(quotes.find_quotes(interviews, [line])[0]["name"], "Take 1.wav")
        found = nearby.find_clips(interviews, [{"text": line, "speaker": None}])
        self.assertEqual(found["clips"][0]["clip"]["name"], "Take 1.wav")
        self.assertEqual(found["untranscribed"], 1, "only the link that works")

    def test_the_search_downloads_nothing_from_icloud(self):
        with self.in_icloud("Talk.key"):
            self.assertEqual(self.names(self.home), ["Take 1.wav", "Ping.wav"])

    def test_the_list_does_not_open_a_recording_in_icloud(self):
        take = self.home / "Interviews/Take 1.wav"
        with self.in_icloud("Interviews/Take 1.wav"), mock.patch.object(folders.audio, "wav_info") as opened:
            self.assertIsNone(folders.file_entry(take)["duration"])
            opened.assert_not_called()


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
            self.assertEqual(web.byte_range(header, 100), expected, header)

    def test_part_behind_the_end(self):
        start, end = web.byte_range("bytes=100-", 100)
        self.assertGreater(start, end)


if __name__ == "__main__":
    unittest.main()
