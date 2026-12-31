"""Quotes with a link: one download per link, and the quote as a clip. The recording is the example interview."""

import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "server"))
import linked  # noqa: E402
import links  # noqa: E402
import transcription  # noqa: E402

INTERVIEW = Path(__file__).resolve().parent.parent / "examples" / "demo" / "audio" / "Interview_Jonas_Reed.wav"
LINK = "https://example.com/talk"


class Quote(unittest.TestCase):
    def test_the_words_with_their_times(self):
        clip = linked.cut(INTERVIEW, "„I walked up to the roof with a torch“")
        self.assertEqual((clip["name"], clip["speaker"], len(clip["parts"])), (INTERVIEW.name, "Jonas", 1))
        self.assertTrue(clip["text"].startswith("I walked up"), clip["text"])
        self.assertLess(clip["parts"][0]["start"], clip["parts"][0]["end"])

    def test_what_is_left_out_is_cut_out(self):
        clip = linked.cut(INTERVIEW, "I walked up to the roof … the most peaceful silence I have ever heard.")
        first, second = clip["parts"]
        self.assertLess(first["end"], second["start"])
        self.assertNotIn("scared", clip["text"])

    def test_dots_for_a_pause_cut_nothing(self):
        clip = linked.cut(INTERVIEW, "I walked up... to the roof with a torch.")
        self.assertEqual(len(clip["parts"]), 1)

    def test_a_piece_that_was_not_said_makes_no_clip(self):
        self.assertIsNone(linked.cut(INTERVIEW, "I walked up to the roof … and then I called my brother at home."))
        self.assertIsNone(linked.cut(INTERVIEW, "The most peaceful silence I have ever heard … I walked up to the roof."))
        self.assertIsNone(linked.cut(INTERVIEW, ""))


class Whole(unittest.TestCase):
    def test_from_the_time_in_the_link(self):
        for time, start in {"": 0, "?t=5": 5, "?v=x&t=0m7s": 7, "#t=4s": 4, "?t=9h": 0, "?t=1735000000": 0, "?part=5": 0}.items():
            with mock.patch.object(linked, "recording", return_value=INTERVIEW):
                clip = linked.find(LINK + time, [], print)["clip"]
            self.assertEqual(clip["parts"][0]["start"], start, time)
        self.assertAlmostEqual(clip["parts"][0]["end"], linked.audio.duration(INTERVIEW))
        self.assertEqual(clip["text"], "♪ Interview_Jonas_Reed")


class Recording(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name)
        self.file = self.folder / "Talk.wav"
        self.file.touch()
        for name, value in {"KNOWN": self.folder / "links.json", "LINKED": self.folder / "linked"}.items():
            self.patch(linked, name, value)
        self.patch(linked, "is_private", lambda _: False)

    def patch(self, module, name, value):
        patcher = mock.patch.object(module, name, value)
        patcher.start()
        self.addCleanup(patcher.stop)
        return value

    def test_a_link_is_downloaded_once_unless_its_file_is_gone(self):
        fetch = self.patch(links, "fetch", mock.Mock(return_value=self.file))
        for time in ("", "", "?t=90"):
            self.assertEqual(linked.recording(LINK + time, print), self.file)
        self.assertEqual(fetch.call_count, 1)
        self.file.unlink()
        linked.recording(LINK, print)
        self.assertEqual(fetch.call_count, 2)

    def test_an_article_is_an_answer_and_no_internet_an_error(self):
        fetch = self.patch(links, "fetch", mock.Mock(side_effect=RuntimeError(f"Unsupported URL: {LINK}")))
        self.assertEqual(linked.find(LINK, ["Any words at all."], print), {"why": linked.NO_RECORDING})
        fetch.side_effect = RuntimeError("Unable to download webpage")
        with self.assertRaisesRegex(RuntimeError, "Unable"):
            linked.find(LINK, ["Any words at all."], print)

    def test_transcribed_before_the_others(self):
        queue = self.patch(transcription, "QUEUE", self.folder / "queue.json")
        transcription.write_json(queue, {"items": ["/long.wav"], "errors": {}})
        seen = []

        def worker(_):
            seen.extend(transcription._read()["items"])
            transcription.write_json(queue, {"items": ["/long.wav"], "errors": {str(self.file): "No sound"}})

        with mock.patch.object(transcription.time, "sleep", worker):
            self.assertEqual(transcription.finish(self.file), "No sound")
        self.assertEqual(seen, [str(self.file), "/long.wav"])


class Private(unittest.TestCase):
    def test_nothing_in_the_network_at_home(self):
        with mock.patch.dict("os.environ", {"SCRIPTTOPOD_PRIVATE_LINKS": ""}):
            for link in ("http://127.0.0.1:8790/api/state", "http://192.168.0.1/", "http://[::1]/"):
                self.assertTrue(linked.is_private(link), link)
            self.assertFalse(linked.is_private("http://1.1.1.1/talk.mp3"))


if __name__ == "__main__":
    unittest.main()
