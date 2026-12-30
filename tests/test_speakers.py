"""Unit tests for speakers: pieces of speech, voices for words, names and corrections.
The test with real voices needs the packages from the setup script and is skipped without them.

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
import speakers  # noqa: E402
import speech_groups  # noqa: E402
import transcription  # noqa: E402
import transcripts  # noqa: E402
import whisper_speed  # noqa: E402

INTERVIEW = ROOT / "examples" / "demo" / "audio" / "Interview_Jonas_Reed.wav"


def words(text, start=0.0, step=0.5, speaker=None):
    return [[w, start + i * step, start + (i + 1) * step, speaker] for i, w in enumerate(text.split())]


def script(ident, text, source=None):
    clip = [{"type": "clip", "attrs": {"source": source}}] if source else []
    return {"id": ident, "doc": {"type": "doc", "content": [{"type": "paragraph", "content": [{"type": "text", "text": text}, *clip]}]}}


class Pieces(unittest.TestCase):
    def test_a_piece_ends_with_the_sentence(self):
        self.assertEqual(speakers.pieces(words("Were you scared? Honestly? No.")), [[0, 1.5], [1.5, 2], [2, 2.5]])

    def test_a_piece_ends_at_a_pause(self):
        self.assertEqual(speakers.pieces(words("one two") + words("three", 3)), [[0, 1], [3, 3.5]])

    def test_a_piece_is_never_long(self):
        self.assertLessEqual(max(end - start for start, end in speakers.pieces(words("word " * 100))), speech_groups.LONGEST)

    def test_no_words(self):
        self.assertEqual(speakers.pieces([]), [])


class Assigning(unittest.TestCase):
    def test_words_get_the_voice_of_their_piece(self):
        spoken = speakers.assign(words("Were you scared? No."), [[0, 1.5, "SPEAKER_00"], [1.5, 2, "SPEAKER_01"]])
        self.assertEqual([w[3] for w in spoken], ["SPEAKER_00"] * 3 + ["SPEAKER_01"])

    def test_a_gap_in_the_analysis_does_not_inherit_the_last_voice(self):
        found = speakers.assign(words("First missing last"), [[0, 0.4, "A"], [1, 1.5, "B"]])
        self.assertEqual([w[3] for w in found], ["A", None, "B"])

    def test_a_distant_reply_cannot_verify_a_greeting(self):
        conversation = words("Hallo Ben", speaker="A") + words("Hi Anna", 30, speaker="B")
        self.assertIn(("", ""), speakers.turns(conversation))

    def test_turns_join_words_of_one_speaker(self):
        spoken = words("Were you scared?", speaker="A") + words("No. Never.", 2, speaker="B")
        self.assertEqual(speakers.turns(spoken), [("A", "Were you scared?"), ("B", "No. Never.")])


class Recording(unittest.TestCase):
    """A copy of the demo interview whose transcript has numbers instead of names."""

    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name)
        self.audio = self.folder / INTERVIEW.name
        shutil.copy(INTERVIEW, self.audio)
        data = self.folder / "data"
        for name, value in {"DATA": data, "CACHE": data / "cache", "STATE": data / "state.json"}.items():
            for module in (files, speakers, transcription, transcripts):
                if hasattr(module, name):
                    patch = mock.patch.object(module, name, value)
                    patch.start()
                    self.addCleanup(patch.stop)

    def open_script(self, text):
        files.write_json(files.STATE, {"activeId": "1", "scripts": [script("1", text)]})

    def transcript(self, labels):
        raw = json.loads(INTERVIEW.with_suffix(".json").read_text("utf-8"))
        for segment in raw["segments"]:
            segment["speaker"] = labels.get(segment["speaker"])
        self.audio.with_suffix(".json").write_text(json.dumps(raw), "utf-8")

    def spoken_by(self):
        return list(dict.fromkeys(w[3] for w in speakers.load(self.audio)["words"]))


class Names(Recording):
    def setUp(self):
        super().setUp()
        self.transcript({"Maya": "SPEAKER_00", "Jonas": "SPEAKER_01"})

    def test_old_weak_guesses_are_removed_but_corrections_stay(self):
        cache = {"SPEAKER_00": ["Garten", "says “im Garten”"], "SPEAKER_01": ["Diese Lieder", "addressed as “Diese Lieder”"]}
        files.write_json(speakers.found_file(self.audio), {"names": cache})
        self.assertEqual(self.spoken_by(), ["SPEAKER_00", "SPEAKER_01"])
        speakers.rename(self.audio, "SPEAKER_00", "Anna")
        speakers.recognise(self.audio)
        self.assertEqual(self.spoken_by(), ["Anna", "Jonas Reed"])

    def test_numbers_become_names(self):
        self.assertEqual(self.spoken_by(), ["SPEAKER_00", "SPEAKER_01"])
        self.open_script("HOST (MAYA): Welcome.")
        speakers.recognise(self.audio)
        self.assertEqual(self.spoken_by(), ["Maya", "Jonas Reed"])
        self.assertIn("Jonas", speakers.load(self.audio)["why"]["Jonas Reed"])

    def test_a_name_stays_when_its_script_is_no_longer_open(self):
        self.open_script("HOST (MAYA): Welcome.")
        speakers.recognise(self.audio)
        self.open_script("HOST (LENA): Welcome.")
        speakers.recognise(self.audio)
        self.assertEqual(self.spoken_by(), ["Maya", "Jonas Reed"])

    def test_a_correction_wins_and_survives_the_next_recognition(self):
        speakers.recognise(self.audio)
        speakers.rename(self.audio, "Jonas Reed", "Jonas R.")
        speakers.recognise(self.audio)
        self.assertEqual(self.spoken_by(), ["SPEAKER_00", "Jonas R."])

    def test_an_empty_correction_brings_the_recognised_name_back(self):
        speakers.recognise(self.audio)
        speakers.rename(self.audio, "Jonas Reed", "Somebody")
        speakers.rename(self.audio, "Somebody", " ")
        self.assertEqual(self.spoken_by(), ["SPEAKER_00", "Jonas Reed"])

    def test_two_voices_with_one_name_become_one_speaker(self):
        speakers.rename(self.audio, "SPEAKER_00", "Jonas")
        speakers.rename(self.audio, "SPEAKER_01", "Jonas")
        self.assertEqual(self.spoken_by(), ["Jonas"])

    def test_names_from_the_transcript_stay(self):
        self.transcript({"Maya": "Maya", "Jonas": "Jonas"})
        speakers.recognise(self.audio)
        self.assertEqual(self.spoken_by(), ["Maya", "Jonas"])


class AfterTranscription(Recording):
    def test_a_transcript_stays_when_its_speakers_cannot_be_recognised(self):
        """Stands in for a Whisper environment without the speaker packages."""
        python = self.folder / "python"
        transcript = INTERVIEW.with_suffix(".json")
        python.write_text(f"""#!/bin/sh
case "$1" in
  *whisper_worker.py) sed 's/"speaker": "[A-Za-z]*"/"speaker": null/' "{transcript}" > "$3" ;;
  *) echo "ModuleNotFoundError: No module named 'resemblyzer'"; exit 1 ;;
esac
""")
        python.chmod(0o755)
        setup = {"python": str(python), "models": None, "model": "small"}
        files.CACHE.mkdir(parents=True)
        printed = io.StringIO()
        with (
            mock.patch.object(whisper_speed, "whisper_setup", return_value=setup),
            mock.patch.object(speakers, "whisper_setup", return_value=setup),
            contextlib.redirect_stdout(printed),
        ):
            transcription.transcribe(self.audio)
        self.assertEqual(self.spoken_by(), [None])
        self.assertIn("No module named 'resemblyzer'", printed.getvalue())


class Script(unittest.TestCase):
    def test_the_script_that_uses_the_recording_counts(self):
        state = {"activeId": "1", "scripts": [script("1", "MOD: one"), script("2", "MOD: two", "/a.wav"), {"id": "3", "doc": None}]}
        self.assertEqual(speakers.script_text(state, Path("/a.wav")), "MOD: two")
        self.assertEqual(speakers.script_text(state, Path("/b.wav")), "MOD: one")
        self.assertEqual(speakers.script_text(None, Path("/b.wav")), "")


@unittest.skipUnless(importlib.util.find_spec("scipy"), "needs numpy and scipy")
class TellingApart(unittest.TestCase):
    def tell_apart(self, *pieces):
        """Each piece is a direction (its voice) and its length in seconds."""
        import numpy as np

        import speakers_worker

        prints = np.array([[np.cos(np.radians(d)), np.sin(np.radians(d))] for d, _ in pieces])
        return speakers_worker.tell_apart(prints, np.array([seconds for _, seconds in pieces]))

    def test_similar_pieces_are_one_voice(self):
        self.assertEqual(self.tell_apart((80, 4), (0, 4), (85, 4), (5, 4)), [0, 1, 0, 1])

    def test_short_pieces_join_the_closest_voice(self):
        self.assertEqual(self.tell_apart((0, 4), (90, 4), (60, 0.5), (30, 0.5)), [0, 1, 1, 0])

    def test_an_ambiguous_interjection_needs_two_matching_neighbours(self):
        import numpy as np

        import speakers_worker

        prints = np.array([[1, 0], [0.707, 0.707], [1, 0], [0, 1]])
        lengths = np.array([3, 0.4, 3, 3])
        self.assertEqual(speakers_worker.tell_apart(prints, lengths, np.array([0, 0.1, 0])), [0, 0, 0, 1])
        self.assertEqual(speakers_worker.tell_apart(prints, lengths, np.array([0, 2, 0])), [0, None, 0, 1])
        self.assertEqual(self.tell_apart((0, 3), (45, 0.4), (90, 3)), [0, None, 1])

    def test_a_cough_is_not_a_person(self):
        self.assertEqual(self.tell_apart((0, 60), (90, 60), (180, 2)), [0, 1, 1])


@unittest.skipUnless(importlib.util.find_spec("resemblyzer"), "needs resemblyzer from the setup script")
class Voices(Recording):
    def test_the_demo_interview_has_two_voices_in_the_right_places(self):
        self.transcript({})
        self.open_script("HOST (MAYA): Welcome.")
        with mock.patch.object(speakers, "whisper_setup", return_value={"python": sys.executable}):
            speakers.recognise(self.audio)
        truth = transcripts.load_transcript(INTERVIEW)["words"]
        found = speakers.load(self.audio)["words"]
        self.assertEqual([w[3] for w in found], [{"Maya": "Maya", "Jonas": "Jonas Reed"}[w[3]] for w in truth])


if __name__ == "__main__":
    unittest.main()
