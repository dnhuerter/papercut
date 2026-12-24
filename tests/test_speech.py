"""Unit tests for leaving out long pauses: which parts Whisper hears, and the times put back afterwards.

python3 -m unittest discover -s tests -p "test_*.py"
"""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "server"))
import speech  # noqa: E402

SECOND = speech.RATE / speech.STEP  # steps


def chances(*pieces):
    """Each piece is whether someone speaks, and its length in seconds."""
    return [0.9 if speaks else 0.0 for speaks, seconds in pieces for _ in range(round(seconds * SECOND))]


class Speech(unittest.TestCase):
    def parts(self, *pieces):
        return [(round(a, 1), round(b, 1)) for a, b in speech.parts(chances(*pieces), sum(s for _, s in pieces))]

    def test_long_pauses_are_left_out_with_a_margin_around_speech(self):
        self.assertEqual(self.parts((False, 60), (True, 10), (False, 30), (True, 5)), [(59.6, 70.4), (99.6, 105)])

    def test_short_pauses_stay(self):
        self.assertEqual(self.parts((True, 10), (False, 1.5), (True, 10)), [(0, 21.5)])

    def test_silence_has_no_parts(self):
        self.assertEqual(self.parts((False, 60)), [])

    def test_words_go_back_to_their_place_and_stay_out_of_the_pause(self):
        said = [{"word": "one", "start": 1.0, "end": 1.5}, {"word": "two", "start": 9.8, "end": 10.6}, {"word": "three", "start": 12, "end": 13}]
        result = {"segments": [{"start": 0, "end": 13, "words": said}, {"start": 11, "end": 12, "words": []}]}
        speech.put_back(result, [(60, 70), (100, 105)])
        self.assertEqual([(w["start"], w["end"]) for w in said], [(61, 61.5), (100, 100.6), (102, 103)])
        self.assertEqual([(s["start"], s["end"]) for s in result["segments"]], [(61, 103), (101, 102)])


if __name__ == "__main__":
    unittest.main()
