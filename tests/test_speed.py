"""Unit tests for fast and accurate: the best Whisper this computer can run, and what steps in when it fails.

python3 -m unittest discover -s tests -p "test_*.py"
"""

import contextlib
import io
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "server"))
import files  # noqa: E402
import params  # noqa: E402
import transcription  # noqa: E402
import transcripts  # noqa: E402
import whisper_speed  # noqa: E402
from answers import transcribing  # noqa: E402

CPU = ("cpu", "small")


class Speed(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name)
        self.gpu_python = self.python("gpu-python", 'echo "chip" > "$3"')
        self.setup = {"python": self.python("python", 'echo "processor" > "$3"'), "models": None, "model": "small"}
        self.replace(files, "CONFIG", self.folder / "config.json")
        self.replace(transcription, "CACHE", self.folder)
        self.replace(transcripts, "CACHE", self.folder)
        self.replace(whisper_speed, "CONFIG", self.folder / "config.json")
        self.replace(whisper_speed, "GPU_PYTHON", Path(self.gpu_python))
        self.replace(whisper_speed, "GPU_MODELS", self.folder)
        self.replace(whisper_speed, "whisper_setup", lambda: self.setup)
        self.replace(whisper_speed, "VOICE_MODEL", self.folder / "voice.onnx")
        self.computer(chip=True, memory=32)
        for model in ("small", "large-v3-turbo"):
            files.write_json(self.folder / model / "config.json", {})

    def replace(self, module, name, value):
        patch = mock.patch.object(module, name, value)
        patch.start()
        self.addCleanup(patch.stop)

    def computer(self, chip, memory):
        self.replace(whisper_speed, "has_apple_chip", lambda: chip)
        self.replace(whisper_speed, "memory_gb", lambda: memory)

    def python(self, name, does):
        """Stands in for a Whisper environment."""
        file = self.folder / name
        file.write_text(f"#!/bin/sh\n{does}\n")
        file.chmod(0o755)
        return str(file)

    def test_a_mac_with_enough_memory_gets_the_large_model(self):
        self.assertEqual(whisper_speed.available("accurate"), [("gpu", "large-v3-turbo"), ("gpu", "small"), CPU])
        self.assertEqual(whisper_speed.available("fast"), [("gpu", "small"), CPU])

    def test_little_memory_gets_a_smaller_model(self):
        self.computer(chip=True, memory=8)
        self.assertEqual(whisper_speed.available("accurate")[0], ("gpu", "small"))

    def test_without_the_chip_or_its_model_the_processor_does_it(self):
        self.computer(chip=False, memory=32)
        self.assertEqual(whisper_speed.available("fast"), [CPU])
        self.computer(chip=True, memory=32)
        self.replace(whisper_speed, "GPU_MODELS", self.folder / "empty")
        self.assertEqual(whisper_speed.available("accurate"), [CPU])

    def test_a_model_set_by_hand_comes_first(self):
        files.write_json(files.CONFIG, {"model": "medium"})
        self.assertEqual(whisper_speed.available("fast"), [("cpu", "medium")])
        files.write_json(files.CONFIG, {"model": "small"})
        self.assertEqual(whisper_speed.available("accurate"), [("gpu", "small"), CPU])

    def test_the_choice_is_kept_beside_the_other_settings(self):
        files.write_json(files.CONFIG, {"roots": ["~/Music"]})
        self.assertEqual(whisper_speed.chosen_speed(), "accurate")
        self.assertEqual(transcribing.put_speed({"speed": "fast"})["chosen"], "fast")
        self.assertEqual(files.config(), {"roots": ["~/Music"], "speed": "fast"})
        with self.assertRaises(params.Refused):
            transcribing.put_speed({"speed": "warp"})

    def transcribe(self):
        recording = self.folder / "Take.wav"
        recording.write_bytes(b"")
        printed = io.StringIO()
        with mock.patch.object(transcription, "refine"), contextlib.redirect_stdout(printed):
            transcription.transcribe(recording)
        return transcription.cached_transcript(recording).read_text().strip(), printed.getvalue()

    def test_the_chip_transcribes(self):
        self.assertEqual(self.transcribe(), ("chip", ""))

    def test_the_processor_steps_in_when_the_chip_fails(self):
        self.python("gpu-python", 'echo "out of memory"; exit 1')
        done, printed = self.transcribe()
        self.assertEqual(done, "processor")
        self.assertIn("out of memory", printed)


if __name__ == "__main__":
    unittest.main()
