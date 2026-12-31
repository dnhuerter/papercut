"""Unit tests for the import from links, with a small web server on this machine.

The downloads need yt-dlp and ffmpeg; without them those tests are skipped.
"""

import functools
import shutil
import subprocess
import sys
import tempfile
import threading
import unittest
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "server"))
import audio  # noqa: E402
import files  # noqa: E402
import jobs  # noqa: E402
import links  # noqa: E402
import transcription  # noqa: E402

DEMO = Path(__file__).resolve().parent.parent / "examples" / "demo" / "audio"
FEED = """<rss version="2.0"><channel><title>Show</title>
<item><title>Newest: one / two</title><enclosure url="{base}/clip.webm" type="video/webm"/></item>
<item><title>Older</title><enclosure url="{base}/Voxpop.wav" type="audio/wav"/></item></channel></rss>"""


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


class TemporaryFolder(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name)


class Address(unittest.TestCase):
    def test_only_web_addresses(self):
        self.assertEqual(links.web_address("  https://example.com/a?b=1 \n"), "https://example.com/a?b=1")
        for wrong in ("", "example", "file:///etc/passwd", "ytsearch:cats", "--exec=ls", "https://", "https://a.b/c d", "http://[broken"):
            self.assertIsNone(links.web_address(wrong), wrong)


class ErrorText(unittest.TestCase):
    def test_reason_without_the_downloader_s_own_words(self):
        lines = ["[generic] x", "ERROR: [youtube] abc: Private video; please report this issue on  https://github.com/yt-dlp", "at 3%"]
        self.assertEqual(links.reason(lines), "abc: Private video")

    def test_no_error_line(self):
        self.assertEqual(links.reason(["[download] x does not pass filter (!is_live), skipping .."]), links.NOTHING_FOUND)


class FreeName(TemporaryFolder):
    def test_an_existing_recording_is_never_replaced(self):
        self.assertEqual(links.free_name(self.folder, "Talk.m4a").name, "Talk.m4a")
        (self.folder / "Talk.m4a").touch()
        (self.folder / "Talk 2.m4a").touch()
        self.assertEqual(links.free_name(self.folder, "Talk.m4a").name, "Talk 3.m4a")

    def test_a_transcript_of_another_recording_is_not_picked_up(self):
        (self.folder / "Talk.wav").touch()
        (self.folder / "Talk.json").touch()
        self.assertEqual(links.free_name(self.folder, "Talk.m4a").name, "Talk 2.m4a")


@unittest.skipUnless(links.downloader() and audio.ffmpeg(), "yt-dlp or ffmpeg is not installed")
class Download(TemporaryFolder):
    def setUp(self):
        super().setUp()
        web = self.folder / "web"
        web.mkdir()
        self.target = self.folder / "recordings"
        self.target.mkdir()
        handler = functools.partial(QuietHandler, directory=str(web))
        server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.base = f"http://127.0.0.1:{server.server_port}"
        shutil.copy(DEMO / "Voxpop_Market.wav", web / "Voxpop.wav")
        picture_and_sound = ["-f", "lavfi", "-i", "testsrc=d=2", "-f", "lavfi", "-i", "sine=d=2"]
        subprocess.run([audio.ffmpeg(), "-v", "error", *picture_and_sound, str(web / "clip.webm")], check=True)
        (web / "feed.xml").write_text(FEED.format(base=self.base))

    def fetch(self, name: str) -> Path:
        self.steps = []
        return links.fetch(f"{self.base}/{name}", self.target, self.steps.append)

    def test_a_recording_arrives_unchanged(self):
        file = self.fetch("Voxpop.wav")
        self.assertEqual(file, self.target / "Voxpop.wav")
        self.assertEqual(file.read_bytes(), (DEMO / "Voxpop_Market.wav").read_bytes())
        self.assertIn("Downloading 100 %", self.steps)

    def test_a_feed_gives_the_sound_of_its_newest_episode(self):
        file = self.fetch("feed.xml")
        self.assertRegex(file.name, r"^Newest.*\.m4a$")
        self.assertAlmostEqual(audio.duration(file), 2, delta=0.2)
        self.assertEqual([p.name for p in self.target.iterdir()], [file.name])

    def test_a_failure_says_why_and_leaves_nothing_behind(self):
        with self.assertRaisesRegex(RuntimeError, "404"):
            self.fetch("missing.wav")
        self.assertEqual(list(self.target.iterdir()), [])


class JavaScript(unittest.TestCase):
    def found(self, line: str) -> bool:
        with (
            mock.patch.object(links, "downloader", return_value=["yt-dlp"]),
            mock.patch.object(links.subprocess, "run", return_value=mock.Mock(stderr=line)),
        ):
            return links.runs_javascript()

    def test_youtube_needs_a_program_for_javascript(self):
        self.assertTrue(self.found("[debug] JS runtimes: deno-2.9.10\n"))
        self.assertTrue(self.found("[debug] JS runtimes: node-22.1.0\n"))
        self.assertFalse(self.found("[debug] JS runtimes: none\n"))


class Start(TemporaryFolder):
    def import_a_file(self, whisper):
        """Runs an import whose download is replaced by an empty file; returns the job and the queue."""
        queue = self.folder / "queue.json"
        file = self.folder / "Talk.wav"
        file.touch()
        with (
            mock.patch.object(links, "fetch", return_value=file),
            mock.patch.object(links, "whisper_setup", return_value=whisper),
            mock.patch.object(transcription, "QUEUE", queue),
        ):
            job = links.start("https://example.com/talk", self.folder)
            while jobs.get(job)["state"] == "running":
                threading.Event().wait(0.01)
        return jobs.get(job), files.read_json(queue, None)

    def test_the_new_recording_waits_for_its_transcript(self):
        job, queue = self.import_a_file(whisper={"python": "python3"})
        self.assertEqual(job["result"], {"path": str(self.folder / "Talk.wav"), "name": "Talk.wav", "transcribing": True})
        self.assertEqual(queue["items"], [str(self.folder / "Talk.wav")])

    def test_without_whisper_nothing_is_queued(self):
        job, queue = self.import_a_file(whisper=None)
        self.assertFalse(job["result"]["transcribing"])
        self.assertIsNone(queue)


if __name__ == "__main__":
    unittest.main()
