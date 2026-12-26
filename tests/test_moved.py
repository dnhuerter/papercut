"""Unit tests: a transcript stays with its recording when the folder is moved.

python3 -m unittest discover -s tests -p "test_*.py"
"""

import hashlib
import json
import shutil
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "server"))
import files  # noqa: E402
import meaning  # noqa: E402
import moved  # noqa: E402
import speakers  # noqa: E402
import transcripts  # noqa: E402


class Moved(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.home = Path(folder.name).resolve()
        self.data = self.home / "data"
        cache = self.data / "cache"
        for module, name, value in [
            (moved, "DATA", self.data),
            (transcripts, "CACHE", cache),
            (speakers, "CACHE", cache),
            (meaning, "INDEX", cache / "meaning"),
        ]:
            patch = mock.patch.object(module, name, value)
            patch.start()
            self.addCleanup(patch.stop)
        moved.earlier_folders.cache_clear()
        self.addCleanup(moved.earlier_folders.cache_clear)
        self.old = self.home / "Episode" / "Audio Files"
        self.old.mkdir(parents=True)
        self.take = self.recording("Take 1.wav")

    def recording(self, name):
        p = self.old / name
        p.write_bytes(b"same length")
        return p

    def move(self):
        """The whole episode goes into another folder; files keep their time."""
        (self.home / "Archive").mkdir()
        shutil.move(str(self.home / "Episode"), str(self.home / "Archive"))
        return self.home / "Archive" / "Episode" / "Audio Files" / self.take.name

    def old_key(self, p):
        st = p.stat()
        return hashlib.sha1(f"{p}|{st.st_size}|{int(st.st_mtime)}".encode()).hexdigest()[:20]

    def write_old_transcript(self):
        file = self.data / "cache" / f"transcript-{self.old_key(self.take)}.json"
        files.write_json(file, {"segments": []})
        return file

    def test_transcript_speakers_and_index_move_along(self):
        for find in (transcripts.cached_transcript, speakers.found_file, meaning.index_file):
            files.write_json(find(self.take), {})
        before = [transcripts.transcript_path(self.take), speakers.found_file(self.take), meaning.index_file(self.take)]
        now = self.move()
        self.assertEqual([transcripts.transcript_path(now), speakers.found_file(now), meaning.index_file(now)], before)

    def test_an_old_transcript_is_found_where_it_was(self):
        old = self.write_old_transcript()
        self.assertEqual(transcripts.transcript_path(self.take), old)

    def test_an_old_transcript_is_found_after_a_move_from_a_remembered_folder(self):
        remembered = {
            "queue.json": {"items": [], "errors": {str(self.old / "Take 9.wav"): "File not found"}},
            "config.json": {"recordings": [str(self.old / "Take 9.wav")]},
            "state.json": {"scripts": [], "sources": {"projects": [str(self.old)]}},
        }
        old = self.write_old_transcript()
        now = self.move()
        self.assertIsNone(transcripts.transcript_path(now), "nothing remembers the folder")
        for name, content in remembered.items():
            with self.subTest(name):
                files.write_json(self.data / name, content)
                moved.earlier_folders.cache_clear()
                self.assertEqual(transcripts.transcript_path(now), old)
                (self.data / name).unlink()

    def test_a_changed_recording_needs_a_new_transcript(self):
        files.write_json(transcripts.cached_transcript(self.take), {})
        self.take.write_bytes(b"another length")
        self.assertIsNone(transcripts.transcript_path(self.take))

    def test_microphones_of_one_session_stay_apart(self):
        """They have the same length and time, only the name differs."""
        other = self.recording("Take 2.wav")
        files.write_json(transcripts.cached_transcript(self.take), {})
        self.assertIsNone(transcripts.transcript_path(other))

    def test_a_damaged_queue_or_state_is_no_obstacle(self):
        (self.data / "cache").mkdir(parents=True)
        (self.data / "queue.json").write_text('{"items": [')
        (self.data / "state.json").write_text(json.dumps(None))
        self.assertIsNone(transcripts.transcript_path(self.take))


if __name__ == "__main__":
    unittest.main()
