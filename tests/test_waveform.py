"""The fine waveform for zooming in."""

import array
import base64
import math
import sys
import tempfile
import unittest
import wave
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "server"))
import audio  # noqa: E402

RATE = 8000


@unittest.skipUnless(audio.ffmpeg(), "needs ffmpeg")
class FineWaveform(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        cache = mock.patch.object(audio, "CACHE", Path(folder.name) / "cache")
        cache.start()
        self.addCleanup(cache.stop)
        self.file = Path(folder.name) / "tone.wav"

    def record(self, *parts):
        """Each part is a loudness from 0 to 1 and its length in seconds."""
        tone = (loud * math.sin(2 * math.pi * 440 * i / RATE) for loud, seconds in parts for i in range(round(seconds * RATE)))
        with wave.open(str(self.file), "wb") as w:
            w.setparams((1, 2, RATE, 0, "NONE", ""))
            w.writeframes(array.array("h", (round(32767 * v) for v in tone)).tobytes())

    def fine(self):
        found = audio.fine_peaks(self.file)
        return found["seconds"], [v / 255 * found["top"] for v in base64.b64decode(found["levels"])]

    def test_every_hundredth_of_a_second_has_its_own_value(self):
        self.record((0.5, 1), (0, 0.5), (0.25, 1.5))
        seconds, levels = self.fine()
        self.assertEqual((seconds, len(levels)), (0.01, 300))
        self.assertAlmostEqual(levels[50], 0.5, delta=0.02)
        self.assertAlmostEqual(levels[125], 0, delta=0.02)
        self.assertAlmostEqual(levels[200], 0.25, delta=0.02)

    def test_a_part_comes_without_reading_the_rest(self):
        self.record((0.5, 1), (0, 1), (0.25, 2))
        part = audio.fine_part(self.file, 1.5, 1)
        levels = [v / 255 * part["top"] for v in base64.b64decode(part["levels"])]
        self.assertEqual(len(levels), 100)
        self.assertAlmostEqual(levels[20], 0, delta=0.02)
        self.assertAlmostEqual(levels[80], 0.25, delta=0.02)

    def test_silence_and_an_empty_recording(self):
        self.record((0, 1))
        self.assertEqual(set(self.fine()[1]), {0})
        self.record()
        self.assertEqual(self.fine()[1], [])

    def test_is_read_only_once(self):
        self.record((0.5, 1))
        first = audio.fine_peaks(self.file)
        with mock.patch.object(audio, "ffmpeg", side_effect=AssertionError("read again")):
            self.assertEqual(audio.fine_peaks(self.file), first)

    def test_without_ffmpeg_the_overview_has_to_do(self):
        self.record((0.5, 1))
        with mock.patch.object(audio, "ffmpeg", return_value=None):
            self.assertEqual(self.fine()[1], [])
        self.assertEqual(len(self.fine()[1]), 100)  # nothing empty was kept


if __name__ == "__main__":
    unittest.main()
