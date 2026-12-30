"""Unit tests: markers, corrected names and clips stay with their recording when the folder is moved.

python3 -m unittest discover -s tests -p "test_*.py"
"""

import os
import shutil
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "server"))
import files  # noqa: E402
import moved  # noqa: E402
import places  # noqa: E402

MARKERS = [{"id": "m1", "t": 2, "note": "Good start"}]


class Places(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.home = Path(folder.name).resolve()
        data = self.home / "data"
        for module, name, value in [
            (files, "DATA", data),
            (files, "CONFIG", data / "config.json"),
            (moved, "DATA", data),
            (places, "DATA", data),
            (places, "CACHE", data / "cache"),
            (places, "PLACES", data / "places.json"),
            (places, "STATE", data / "state.json"),
        ]:
            patch = mock.patch.object(module, name, value)
            patch.start()
            self.addCleanup(patch.stop)
        moved.earlier_folders.cache_clear()
        self.addCleanup(moved.earlier_folders.cache_clear)
        self.data = data
        files.write_json(files.CONFIG, {"roots": [str(self.home / "Desk"), str(self.home / "Archive")]})
        self.old = self.home / "Desk" / "Episode" / "Audio Files"
        self.take = self.recording(self.old / "Take 1.wav")

    def recording(self, p, content=b"same length", time=1_700_000_000):
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(content)
        os.utime(p, (time, time))
        return p

    def move(self, to="Desk/Podcasts"):
        """The whole episode goes into another folder; files keep their time."""
        target = self.home / to
        target.mkdir(parents=True)
        shutil.move(str(self.home / "Desk" / "Episode"), str(target))
        return target / "Episode" / "Audio Files" / self.take.name

    def mark(self, p):
        files.write_json(places.markers_file(p), MARKERS)

    def markers(self, p):
        return files.read_json(places.markers_file(p), [])

    def forget(self):
        """As before places.json: only a cached result under the whole old path shows where the recording was."""
        key = moved.old_key(self.take, self.take.stat())
        places.PLACES.unlink(missing_ok=True)
        files.write_json(places.CACHE / f"peaks-{key}.json", {})

    # ---------- markers and names ----------
    def test_markers_and_names_move_along(self):
        self.mark(self.take)
        files.write_json(places.speakers_file(self.take), {"SPEAKER_00": "Maya"})
        places.remember(self.take)
        now = self.move()
        self.assertEqual(self.markers(now), MARKERS)
        self.assertEqual(files.read_json(places.speakers_file(now), {}), {"SPEAKER_00": "Maya"})

    def test_changes_after_a_move_are_kept_on_the_way_back(self):
        self.mark(self.take)
        places.remember(self.take)
        now = self.move()
        files.write_json(places.markers_file(now), [])
        places.remember(now)
        shutil.move(str(now.parent.parent), str(self.home / "Desk"))
        self.assertEqual(self.markers(self.take), [])

    def test_a_copy_does_not_take_the_markers_away(self):
        self.mark(self.take)
        places.remember(self.take)
        copy = self.home / "Archive" / self.take.name
        copy.parent.mkdir()
        shutil.copy2(self.take, copy)
        self.assertEqual(self.markers(copy), [])
        self.assertEqual(self.markers(self.take), MARKERS)

    def test_another_recording_with_the_same_name_gets_nothing(self):
        """Every session of an audio editor has a folder "Audio Files", and recorders count from 1 again."""
        self.mark(self.take)
        places.remember(self.take)
        self.move()
        other = self.recording(self.home / "Desk" / "Episode 2" / "Audio Files" / "Take 1.wav", b"another length")
        self.assertEqual(self.markers(other), [])

    def test_markers_at_the_new_place_win(self):
        self.mark(self.take)
        places.remember(self.take)
        now = self.move()
        files.write_json(files.own_file("markers", now), [])
        self.assertEqual(self.markers(now), [])
        self.assertTrue(files.own_file("markers", self.take).exists(), "nothing is deleted")

    def test_markers_from_before_a_move_long_ago(self):
        self.mark(self.take)
        self.forget()
        files.write_json(self.data / "queue.json", {"items": [], "errors": {str(self.old / "Take 9.wav"): "File not found"}})
        moved.earlier_folders.cache_clear()  # as after a start
        self.assertEqual(self.markers(self.move()), MARKERS)

    def test_the_latest_markers_come_along(self):
        self.mark(self.take)
        places.remember(self.take)
        second = self.move()
        places.remember(second)
        files.write_json(files.own_file("markers", second), [])
        third = self.home / "Archive"
        third.mkdir()
        shutil.move(str(second), str(third))
        self.assertEqual(self.markers(third / self.take.name), [])

    # ---------- clips ----------
    def test_finds_a_recording_near_its_old_place(self):
        places.remember(self.take)
        now = self.move()
        self.assertEqual(places.find([str(self.take)]), {str(self.take): str(now)})

    def test_finds_a_recording_moved_long_ago(self):
        self.forget()
        now = self.move()
        self.assertEqual(places.find([str(self.take)]), {str(self.take): str(now)})

    def test_finds_a_recording_far_away_once_its_folder_is_opened(self):
        places.remember(self.take)
        now = self.move("Archive/2026")
        self.assertEqual(places.find([str(self.take)]), {})
        self.assertEqual(places.find([str(self.take)], self.home / "Archive"), {str(self.take): str(now)})

    def test_markers_follow_a_recording_that_was_found(self):
        self.mark(self.take)
        self.forget()
        now = self.move()
        places.find([str(self.take)])
        self.assertEqual(self.markers(now), MARKERS)

    def test_a_recording_in_its_place_is_not_looked_for(self):
        places.remember(self.take)
        self.recording(self.home / "Desk" / "Copy" / self.take.name)
        self.assertEqual(places.find([str(self.take)]), {})

    def test_only_the_same_recording_is_found(self):
        places.remember(self.take)
        self.take.unlink()
        self.recording(self.old / "New" / self.take.name, b"another length")
        self.assertEqual(places.find([str(self.take)]), {})

    def test_never_looks_outside_the_allowed_folders(self):
        places.remember(self.take)
        self.move("Private")
        self.assertEqual(places.find([str(self.take)], self.home / "Private"), {})

    # ---------- the start of the service ----------
    def test_the_start_remembers_what_scripts_and_markers_belong_to(self):
        marked = self.recording(self.old / "Take 2.wav")
        self.mark(marked)
        self.recording(self.old / "Take 3.wav")
        clip = {"type": "clip", "attrs": {"source": str(self.take)}}
        doc = {"type": "doc", "content": [{"type": "paragraph", "content": [clip]}]}
        files.write_json(self.data / "state.json", {"scripts": [{"id": "s", "title": "S", "doc": doc}], "sources": {"projects": [str(self.old)]}})
        moved.earlier_folders.cache_clear()
        places.remember_used()
        self.assertEqual(sorted(files.read_json(places.PLACES, {})), [str(self.take), str(marked)])


if __name__ == "__main__":
    unittest.main()
