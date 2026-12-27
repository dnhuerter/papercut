"""Minimum level, word and speaker counts, and reversibility."""

import base64
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "server"))
import audio  # noqa: E402
import files  # noqa: E402
import levels  # noqa: E402
import meaning  # noqa: E402
import speakers  # noqa: E402
import transcripts  # noqa: E402


def peaks(values):
    return {"levels": base64.b64encode(bytes(values)).decode(), "top": 1.0, "seconds": 0.01}


class Level(unittest.TestCase):
    def test_speech_keeps_quiet_syllables_but_a_click_does_not_count(self):
        words = [["One", 0, 0.5, None], ["two.", 0.5, 1, None], ["Bleed", 1.3, 2, None]]
        sound = peaks([8] * 40 + [1] * 110 + [255] + [1] * 49)
        self.assertEqual(levels.audible(words, sound, -34), words[:2])
        self.assertEqual(levels.audible(words, sound, -20), [])
        self.assertEqual(levels.audible(words, peaks([]), -20), words)

    def test_separate_speakers_and_silent_gaps(self):
        words = [["One", 0, 0.5, "A"], ["Two", 0.5, 1, "B"], ["Three", 2, 3, "B"]]
        self.assertEqual(levels.audible(words, peaks([50] * 40 + [1] * 160 + [50] * 100), -34), words[::2])

    def test_short_fragments_do_not_add_people_or_erase_corrections(self):
        words = [["Main", 0, 5, "A"], ["Once", 7, 7.1, "B"], ["Twice", 9, 9.1, "C"]]
        found = speakers.sustained(words, {"C": "Guest"})
        self.assertEqual([w[3] for w in found], ["A", None, "C"])
        self.assertEqual([w[:3] for w in found], [w[:3] for w in words])

    def test_search_and_recording_agree_and_switch_back_without_rewriting(self):
        with tempfile.TemporaryDirectory() as folder, patch.object(files, "DATA", Path(folder)):
            path = Path(folder) / "test.wav"
            path.touch()
            transcript = path.with_suffix(".json")
            transcript.write_text(json.dumps({"segments": [{"text": "Hi.", "start": 0, "end": 1}, {"text": "Quiet", "start": 2, "end": 3}]}))
            before = transcript.read_bytes()
            original = meaning.index_file(path)
            self.assertEqual(transcripts.searchable(path)[1], ["hi", "quiet"])
            with patch.object(audio, "fine_peaks", return_value=peaks([30] * 100 + [1] * 200)):
                levels.choose(path, -34)
                self.assertEqual(transcripts.searchable(path)[1], ["hi"])
                self.assertEqual(speakers.load(path)["hidden"], 1)
                self.assertNotEqual(meaning.index_file(path), original)
                self.assertEqual(len(speakers.load(path, unfiltered=True)["words"]), 2)
                levels.choose(path, None)
                self.assertEqual(transcripts.searchable(path)[1], ["hi", "quiet"])
                self.assertEqual(meaning.index_file(path), original)
            self.assertEqual(transcript.read_bytes(), before)

    def test_bad_values_and_missing_audio_do_not_save(self):
        with tempfile.TemporaryDirectory() as folder, patch.object(files, "DATA", Path(folder)):
            path = Path(folder) / "test.wav"
            path.touch()
            with patch.object(audio, "fine_peaks", return_value=peaks([])):
                for value in [False, {}, 5, -120, "-34", -34]:
                    with self.assertRaises(ValueError):
                        levels.choose(path, value)
            self.assertFalse(levels.setting(path).exists())
