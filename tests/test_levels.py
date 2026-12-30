"""Signal checks use generated PCM samples. No production audio or names."""

import json
import sys
import tempfile
import unittest
import wave
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "server"))
import files  # noqa: E402
import levels  # noqa: E402
import meaning  # noqa: E402
import speakers  # noqa: E402
import tracks  # noqa: E402
import transcripts  # noqa: E402

SHAPE = [1, 3, 5, 7, 3, 1, 6, 8, 4, 2, 1, 4]


def recording(path, gains, shape=SHAPE, width=2):
    with wave.open(str(path), "wb") as w:
        w.setparams((1, width, 8000, 0, "NONE", ""))
        for gain in gains:
            for volume in shape:
                value = gain * volume * 256 ** (width - 2)
                w.writeframesraw(value.to_bytes(width, "little", signed=True) * 160)


class Bleed(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name).resolve()
        self.first = self.root / "Studio_1#02.wav"
        self.other = self.root / "Studio_2#02.wav"
        self.words = [[f"Word{i}.", i * 0.24, (i + 1) * 0.24, None] for i in range(40)]
        self.gains = [2000] * 20 + [100] * 20
        recording(self.first, self.gains)
        allowed = patch.object(files, "roots", return_value=[self.root])
        allowed.start()
        self.addCleanup(allowed.stop)

    def test_isolated_soft_voice_is_kept(self):
        self.assertEqual(levels.separate(self.first, self.words), (self.words, set()))
        recording(self.other, self.gains[::-1], SHAPE[::-1])
        self.assertEqual(levels.separate(self.first, self.words), (self.words, set()))
        self.assertIsNone(levels.boundary([-21, -25, -28] * 30))

    def test_only_a_louder_synchronised_copy_is_hidden_at_different_gains(self):
        for width, gain in [(2, 2000), (3, 500), (4, 100)]:
            recording(self.first, [gain] * 20 + [gain // 20] * 20, width=width)
            recording(self.other, [gain] * 38 + [1, 1], width=width)
            kept, quiet = levels.separate(self.first, self.words)
            self.assertEqual(kept, self.words[:20] + self.words[-2:])
            self.assertEqual(quiet, {w[1] for w in self.words[-2:]})

    def test_other_takes_wrong_lengths_or_disallowed_paths_are_ignored(self):
        recording(self.other, self.gains[:-1])
        recording(self.root / "Studio_3#03.wav", self.gains)
        self.assertFalse(tracks.parallel(self.first))
        recording(self.other, self.gains)
        with patch.object(files, "allowed", return_value=False):
            self.assertFalse(tracks.parallel(self.first))

    def test_short_fragments_do_not_add_people_or_erase_corrections(self):
        words = [["Main", 0, 5, "A"], ["Once", 7, 7.1, "B"], ["Twice", 9, 9.1, "C"]]
        found = speakers.sustained(words, {"C": "Guest"}, set())
        self.assertEqual([w[3] for w in found], ["A", None, "C"])
        self.assertEqual([w[:3] for w in found], [w[:3] for w in words])

    def test_search_and_recording_agree_and_original_is_available_to_clips(self):
        transcript = self.first.with_suffix(".json")
        transcript.write_text(json.dumps({"segments": [dict(text=t, start=b, end=e) for t, b, e, _ in self.words]}))
        before = transcript.read_bytes()
        original = meaning.index_file(self.first)
        self.assertEqual(len(transcripts.searchable(self.first)[1]), 40)
        recording(self.other, self.gains[::-1])
        self.assertEqual(len(transcripts.searchable(self.first)[1]), 20)
        self.assertNotEqual(meaning.index_file(self.first), original)
        self.assertEqual(speakers.load(self.first)["hidden"], 20)
        self.assertEqual(len(speakers.load(self.first, unfiltered=True)["words"]), 40)
        self.assertEqual(transcript.read_bytes(), before)

    def test_recognition_only_uses_clean_speech_and_respects_supplied_labels(self):
        recording(self.other, self.gains[::-1])
        words = [[*w[:3], "Narrator"] for w in self.words]
        self.assertEqual(levels.separate(self.first, words), (words, set()))
        data = {"words": self.words, "quiet": {w[1] for w in self.words[20:]}, "hidden": 10}
        with patch.object(speakers, "load_transcript", return_value=data), patch.object(speakers, "find_voices", return_value=[]) as find:
            with patch.object(speakers, "write_json"), patch.object(speakers.audio, "tags", return_value={}):
                speakers.recognise(self.first)
            self.assertEqual(len(find.call_args.args[1]), 20)
