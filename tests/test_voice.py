"""Unit tests for the AI voice: the cache of spoken lines, and what goes wrong.
They run with a stand-in; the last one needs the voice itself and is skipped without it.

python3 -m unittest discover -s tests -p "test_*.py"
"""

import importlib.util
import os
import sys
import tempfile
import time
import unittest
import wave
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "server"))
import voice  # noqa: E402
from answers.voice import post_voice, spoken_line  # noqa: E402
from params import Refused  # noqa: E402

PACKAGES = all(importlib.util.find_spec(name) for name in ("numpy", "torch", "safetensors"))


class Voice(unittest.TestCase):
    program = (sys.executable, str(ROOT / "tests" / "voice_stand_in.py"))

    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        for name, value in {
            "SPOKEN": Path(folder.name) / "voice",
            "LOG": Path(folder.name) / "voice.log",
            "ENGLISH_LOG": Path(folder.name) / "voice-english.log",
            "command": lambda language: self.program and list(self.program),
        }.items():
            patch = mock.patch.object(voice, name, value)
            patch.start()
            self.addCleanup(patch.stop)
        self.addCleanup(voice.stop)

    def speak(self, text="Guten Abend.", name="m22", **language):
        return spoken_line(post_voice({"text": text, "voice": name, **language}))


class Lines(Voice):
    def test_a_line_becomes_a_sound(self):
        with wave.open(str(self.speak())) as sound:
            self.assertGreater(sound.getnframes(), 0)

    def test_a_line_is_spoken_once_per_voice(self):
        first = self.speak()
        written = first.stat().st_ino
        self.assertEqual(self.speak().stat().st_ino, written)
        self.assertNotEqual(self.speak(name="f01"), first)
        self.assertNotEqual(self.speak("Gute Nacht."), first)

    def test_each_language_has_its_own_voices(self):
        german, english = self.speak("Okay."), self.speak("Okay.", language="en")
        self.assertNotEqual(german, english)
        self.assertNotEqual(self.speak("Okay.", "f01", language="en"), english)
        self.assertEqual(self.speak("Okay.", language="de"), german)

    def test_lines_not_used_for_a_month_are_forgotten(self):
        old, used = self.speak("Alt."), self.speak("Neu.")
        month = time.time() - voice.KEPT - 60
        os.utime(old, (month, month))
        os.utime(used, (month, month))
        self.speak("Neu.")
        self.speak("Noch eine.")
        self.assertFalse(old.exists())
        self.assertTrue(used.exists())

    def test_what_cannot_be_spoken_is_refused(self):
        for text, name in [("", "m22"), ("x" * 5001, "m22"), ("Hallo.", "somebody")]:
            with self.assertRaises(Refused):
                post_voice({"text": text, "voice": name})
        with self.assertRaises(Refused):
            post_voice({"text": "Bonsoir.", "voice": "m22", "language": "fr"})

    def test_only_spoken_lines_can_be_read(self):
        for key in ["", "../../state", "0" * 40]:
            with self.assertRaises(Refused):
                spoken_line({"key": key})


class NoVoice(Voice):
    program = None

    def test_a_missing_voice_is_explained(self):
        with self.assertRaisesRegex(Refused, "Setup Papercut.command"):
            self.speak()


class NoPackages(Voice):
    program = (sys.executable, "-c", "import a_missing_package")

    def test_missing_packages_are_named(self):
        with self.assertRaisesRegex(RuntimeError, "needs packages .*a_missing_package.*README"):
            self.speak()


@unittest.skipUnless(PACKAGES and voice.FOLDER.is_dir(), "needs the AI voice from the setup script")
class RealVoice(Voice):
    program = (sys.executable, str(ROOT / "server" / "voice_worker.py"), str(voice.FOLDER))

    def test_speaks_at_a_natural_pace(self):
        for name in voice.VOICES:
            with wave.open(str(self.speak("Um 2:15 Uhr fiel der Sender aus, und das ganze Tal war still.", name))) as sound:
                self.assertTrue(3 < sound.getnframes() / sound.getframerate() < 7)


@unittest.skipUnless(importlib.util.find_spec("ptts") and voice.ENGLISH_FOLDER.is_dir(), "needs the English voices from the setup script")
class RealEnglishVoice(Voice):
    program = (sys.executable, str(ROOT / "server" / "voice_english_worker.py"), str(voice.ENGLISH_FOLDER))

    def test_speaks_at_a_natural_pace(self):
        for name in voice.VOICES:
            line = self.speak("At 2:15 in the morning the station went off air, and the whole valley was silent.", name, language="en")
            with wave.open(str(line)) as sound:
                self.assertTrue(3 < sound.getnframes() / sound.getframerate() < 8)


if __name__ == "__main__":
    unittest.main()
