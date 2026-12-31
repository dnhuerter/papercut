"""Quotes of a script as clips from the recordings of a folder. The sentences are from the example episode or made up."""

import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "server"))

import nearby  # noqa: E402

NIGHT = "At two in the morning the transmitter just stopped. No alarm, no warning. Nothing. I walked up to the roof with a torch."


class FindClips(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name)

    def record(self, name: str, text: str, speaker=None, start=0.0):
        """A recording with its transcript; every word takes half a second."""
        (self.folder / name).write_bytes(b"")
        segment = {"start": start, "end": start + len(text.split()) / 2, "text": text, "speaker": speaker}
        (self.folder / name).with_suffix(".json").write_text(json.dumps({"segments": [segment]}), "utf-8")

    def find(self, text: str, speaker=None):
        return nearby.find_clips(self.folder, [{"text": text, "speaker": speaker}])["clips"][0]

    def test_same_words_are_certain(self):
        self.record("Night.wav", NIGHT, "Jonas")
        found = self.find("I walked up to the roof with a torch.", "jonas")
        self.assertEqual(found["check"], None)
        self.assertEqual(found["clip"]["text"], "I walked up to the roof with a torch.")
        self.assertEqual([found["clip"]["name"], found["clip"]["speaker"]], ["Night.wav", "Jonas"])

    def test_other_words_get_the_best_place_to_check(self):
        self.record("Night.wav", NIGHT)
        found = self.find("At two in the morning the whole transmitter suddenly broke down without an alarm.")
        self.assertEqual(found["check"], nearby.DIFFERENT)
        self.assertIn("two in the morning", found["clip"]["text"])

    def test_one_other_word_in_a_short_quote(self):
        self.record("Night.wav", NIGHT)
        self.assertEqual(self.find("I walked up to a roof.")["check"], nearby.DIFFERENT)

    def test_nothing_useful_stays_text(self):
        self.record("Night.wav", NIGHT)
        self.assertIsNone(self.find("In the morning the baker opened his shop and sold fresh bread to everyone."))
        self.assertIsNone(self.find("No alarm."))

    def test_said_twice(self):
        self.record("Night.wav", f"{NIGHT} Once more please. {NIGHT}")
        found = self.find("I walked up to the roof with a torch.")
        self.assertEqual(found["check"], nearby.TWICE)

    def test_a_copy_of_the_recording_is_no_second_place(self):
        self.record("Night.mp3", NIGHT)
        self.record("Night_edit.wav", NIGHT)
        self.assertIsNone(self.find("I walked up to the roof with a torch.")["check"])

    def test_the_name_decides_between_two_people(self):
        self.record("A.wav", "I noticed it in the kitchen that night.", "Ruth")
        self.record("B.wav", "Well. Hello. So, I noticed it in the kitchen that night.", "Jonas")
        found = self.find("I noticed it in the kitchen that night.", "jonas reed")
        self.assertEqual([found["clip"]["name"], found["check"]], ["B.wav", None])

    def test_the_name_may_be_in_the_file_name(self):
        self.record("A.wav", "I noticed it in the kitchen that night.", "SPEAKER_00")
        self.record("Interview_Jonas.wav", "Well. Hello. So, I noticed it in the kitchen that night.", "SPEAKER_00")
        self.assertEqual(self.find("I noticed it in the kitchen that night.", "jonas")["clip"]["name"], "Interview_Jonas.wav")

    def test_a_short_quote_of_someone_else(self):
        self.record("A.wav", "I noticed it in the kitchen.", "Ruth")
        self.assertEqual(self.find("I noticed it in the kitchen.", "jonas")["check"], nearby.SOMEONE_ELSE)

    def test_dots_are_cut_out(self):
        self.record("Night.wav", NIGHT)
        found = self.find("At two in the morning the transmitter just stopped… I walked up to the roof with a torch.")
        self.assertEqual([len(found["clip"]["parts"]), found["check"]], [2, None])

    def test_only_a_part_is_there(self):
        self.record("Night.wav", NIGHT)
        found = self.find("The sheep were all asleep by then… I walked up to the roof with a torch.")
        self.assertEqual([found["clip"]["text"], found["check"]], ["I walked up to the roof with a torch.", nearby.PART])

    def test_a_few_words_of_a_long_quote_are_not_enough(self):
        self.record("Night.wav", NIGHT)
        self.assertIsNone(self.find("With a torch in the evening we counted sheep, one after the other, until all slept… no alarm no warning."))

    def test_counts_recordings_without_a_transcript(self):
        self.record("Night.wav", NIGHT)
        (self.folder / "New.wav").write_bytes(b"")
        self.assertEqual(nearby.find_clips(self.folder, [])["untranscribed"], 1)

    def test_home_folder_is_too_large(self):
        with mock.patch.object(nearby, "audio_files", side_effect=AssertionError):
            found = nearby.find_clips(Path.home(), [{"text": NIGHT, "speaker": None}])
        self.assertEqual(found, {"clips": [None], "untranscribed": 0})


if __name__ == "__main__":
    unittest.main()
