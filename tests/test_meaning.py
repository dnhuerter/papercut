"""Unit tests for the search by meaning: passages, the index and the worker.
Most run with a stand-in for the language model; the last ones need it and are skipped without it.

python3 -m unittest discover -s tests -p "test_*.py"
"""

import contextlib
import importlib.util
import io
import json
import shutil
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "server"))
import files  # noqa: E402
import jobs  # noqa: E402
import meaning  # noqa: E402
import meaning_model  # noqa: E402
import transcription  # noqa: E402
import transcripts  # noqa: E402

DEMO = ROOT / "examples" / "demo" / "audio"
PACKAGES = all(importlib.util.find_spec(name) for name in ("numpy", "onnxruntime", "tokenizers"))
MODEL = all((meaning_model.FOLDER / name).is_file() for name in meaning_model.FILES)


def words(text, start=0.0, step=0.5):
    return [[w, start + i * step, start + (i + 1) * step, None] for i, w in enumerate(text.split())]


class Passages(unittest.TestCase):
    def lengths(self, spoken):
        return [len(text.split()) for _, text in meaning.passages(spoken)]

    def test_short_sentences_stay_together(self):
        self.assertEqual(meaning.passages(words("Were you scared? No.", 3)), [[3, "Were you scared? No."]])

    def test_a_long_enough_passage_ends_with_the_sentence(self):
        self.assertEqual(self.lengths(words("word " * 24 + "end. " + "word " * 5)), [25, 5])

    def test_a_question_stays_with_its_answer(self):
        self.assertEqual(self.lengths(words("word " * 14 + "scared? No. " + "word " * 5)), [16, 5])

    def test_a_pause_starts_a_new_one(self):
        self.assertEqual(meaning.passages(words("one two") + words("three", 9)), [[0, "one two"], [9, "three"]])

    def test_speech_without_punctuation_is_cut(self):
        self.assertEqual(self.lengths(words("word " * 130)), [60, 60, 10])

    def test_no_words(self):
        self.assertEqual(meaning.passages([]), [])


class Folder(unittest.TestCase):
    """A copy of the demo recordings with an empty cache, and a worker."""

    command = (sys.executable, str(ROOT / "tests" / "meaning_stand_in.py"))

    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name) / "recordings"
        shutil.copytree(DEMO, self.folder)
        data = Path(folder.name) / "data"
        self.patch(files, "CONFIG", data / "config.json")
        self.patch(transcripts, "CACHE", data / "cache")
        self.patch(transcription, "CACHE", data / "cache")
        self.patch(meaning, "INDEX", data / "cache" / "meaning")
        self.patch(meaning_model, "LOG", data / "meaning.log")
        self.patch(meaning_model, "command", lambda: list(self.command))
        self.addCleanup(meaning_model.stop)

    def patch(self, module, name, value):
        patch = mock.patch.object(module, name, value)
        patch.start()
        self.addCleanup(patch.stop)

    def prepare(self):
        meaning.prepare_all(meaning.missing(self.folder), jobs.new_job())

    def found(self, query):
        return [hit["text"] for hit in meaning.search(self.folder, query)["hits"]]


class Index(Folder):
    def test_only_new_transcripts_are_read(self):
        self.assertEqual(len(meaning.missing(self.folder)), 2)
        self.prepare()
        self.assertEqual(meaning.missing(self.folder), [])
        self.assertIsNone(meaning.start(self.folder))

    def test_a_changed_transcript_is_read_again(self):
        self.prepare()
        transcript = self.folder / "Voxpop_Market.json"
        transcript.write_text(json.dumps({"segments": [{"start": 0, "end": 2, "text": "Something else entirely"}]}))
        self.assertEqual([p.name for p in meaning.missing(self.folder)], ["Voxpop_Market.wav"])

    def test_a_transcript_without_words_counts_as_read(self):
        (self.folder / "Voxpop_Market.json").write_text(json.dumps({"segments": []}))
        self.prepare()
        self.assertEqual(meaning.missing(self.folder), [])
        self.assertEqual(meaning.search(self.folder, "afraid")["scanned"], 2)

    def test_a_new_transcript_is_read_after_the_transcription(self):
        recording = self.folder / "Interview_Jonas_Reed.wav"
        with mock.patch.object(transcription.speakers, "recognise"):
            transcription.refine(recording)
        self.assertEqual([p.name for p in meaning.missing(self.folder)], ["Voxpop_Market.wav"])


class Search(Folder):
    def test_finds_a_thought_in_other_words(self):
        self.prepare()
        hit = meaning.search(self.folder, "Angst")["hits"][0]
        self.assertEqual(hit["name"], "Interview_Jonas_Reed.wav")
        self.assertRegex(hit["text"], "scared|afraid")

    def test_only_what_is_ready_is_searched(self):
        self.assertEqual(meaning.search(self.folder, "Angst"), {"hits": [], "scanned": 0})

    def test_the_worker_comes_back_after_a_break(self):
        self.prepare()
        meaning_model.stop()
        self.assertTrue(self.found("Angst"))


class Trouble(Folder):
    command = (sys.executable, "-c", "import a_missing_package")

    def test_missing_packages_are_named(self):
        with self.assertRaisesRegex(RuntimeError, "needs packages .*a_missing_package.*README"):
            self.prepare()

    def test_a_transcript_stays_without_them(self):
        printed = io.StringIO()
        with mock.patch.object(transcription.speakers, "recognise"), contextlib.redirect_stdout(printed):
            transcription.refine(self.folder / "Interview_Jonas_Reed.wav")
        self.assertIn("a_missing_package", printed.getvalue())


@unittest.skipUnless(PACKAGES, "needs numpy, onnxruntime and tokenizers")
class Ranking(unittest.TestCase):
    def test_the_best_of_all_files_come_first(self):
        import numpy as np

        import meaning_worker

        scores = [np.array([0.25, 0.75]), np.array([]), np.array([0.5])]
        self.assertEqual(meaning_worker.best(scores, 2), [[0, 1, 0.75], [2, 0, 0.5]])


@unittest.skipUnless(PACKAGES and MODEL, "needs the language model from the setup script")
class Meaning(Folder):
    command = (sys.executable, str(ROOT / "server" / "meaning_worker.py"), str(meaning_model.FOLDER))

    def test_finds_moments_by_what_they_mean_also_in_german(self):
        self.prepare()
        for question, expected in [
            ("the moment he talks about being afraid", "scared|afraid"),
            ("Hatte er Angst?", "scared|afraid"),
            ("Weltuntergang", "end of the world"),
            ("Stromausfall", "valley was dark|power cut"),
            ("people meet each other for the first time", "Neighbours"),
        ]:
            self.assertRegex(self.found(question)[0], expected, question)


if __name__ == "__main__":
    unittest.main()
