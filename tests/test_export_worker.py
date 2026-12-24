"""Unit tests for the rough cut timeline and its WAVs (server/export/). Standard library only.

python3 -m unittest discover -s tests -p "test_*.py"
"""

import struct
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "server"))
from export import names, wav  # noqa: E402
from export.timeline import MIN_GAP, find_repeats, timeline  # noqa: E402

R = wav.RATE
A, B = "/rec/Interview.wav", "/rec/Voxpop.wav"


def srcs(**frames):
    """Sources in order of first use; frames in seconds."""
    names = {"A": A, "B": B}
    return {names[k]: {"name": Path(names[k]).name, "channels": 1, "frames": round(v * R)} for k, v in frames.items()}


def clip(source, *parts, speaker=None, text="words"):
    return {"type": "clip", "source": source, "name": Path(source).name, "speaker": speaker, "text": text, "parts": [list(p) for p in parts]}


def text(t):
    return {"type": "text", "text": t}


class Timeline(unittest.TestCase):
    def test_parts_follow_each_other_without_a_gap(self):
        events, _, _, _, total, _ = timeline([clip(A, (1.0, 2.0), (3.0, 3.5))], srcs(A=10))
        self.assertEqual([(e["pos"], e["start"], e["length"]) for e in events], [(0, 1 * R, 1 * R), (1 * R, 3 * R, R // 2)])
        self.assertEqual(total, round(1.5 * R))

    def test_script_text_becomes_reading_time(self):
        ten_words = " ".join(["word"] * 10)  # 10 words at 150 wpm = 4 s
        events, texts, _, _, total, _ = timeline([text(ten_words), clip(A, (0, 1))], srcs(A=5))
        self.assertEqual(texts[0]["length"], 4 * R)
        self.assertEqual(events[0]["pos"], 4 * R)
        self.assertEqual(total, 5 * R)

    def test_short_text_gets_the_minimum_gap_and_empty_text_none(self):
        _, texts, _, _, total, _ = timeline([text("Hi."), text("   "), clip(A, (0, 1))], srcs(A=5))
        self.assertEqual(len(texts), 1)
        self.assertEqual(texts[0]["length"], round(MIN_GAP * R))
        self.assertEqual(total, round(MIN_GAP * R) + R)

    def test_positions_are_whole_samples_and_do_not_drift(self):
        # 300 parts of 0.1 s: float seconds would add up to 29.999999..., samples must not.
        parts = [(i * 0.1, i * 0.1 + 0.1) for i in range(300)]
        events, _, _, _, total, _ = timeline([clip(A, *parts)], srcs(A=60))
        for e in events:
            self.assertIsInstance(e["pos"], int)
            self.assertIsInstance(e["length"], int)
        for prev, nxt in zip(events, events[1:]):
            self.assertEqual(prev["pos"] + prev["length"], nxt["pos"])
        self.assertEqual(total, sum(e["length"] for e in events))
        self.assertEqual(total, 30 * R)

    def test_clip_past_the_end_is_shortened_with_a_warning(self):
        events, _, _, _, total, warnings = timeline([clip(A, (8.0, 12.0))], srcs(A=10))
        self.assertEqual(events[0]["length"], 2 * R)
        self.assertEqual(total, 2 * R)
        self.assertEqual(len(warnings), 1)
        self.assertIn("shortened", warnings[0])

    def test_empty_parts_are_skipped(self):
        events, _, _, _, _, _ = timeline([clip(A, (2.0, 2.0), (3.0, 1.0), (4.0, 5.0))], srcs(A=10))
        self.assertEqual(len(events), 1)

    def test_no_audio_at_all_is_an_error(self):
        with self.assertRaises(ValueError):
            timeline([text("Only words here."), clip(A, (2.0, 2.0))], srcs(A=10))

    def test_one_track_per_recording_and_speaker_in_order_of_first_use(self):
        items = [clip(B, (0, 1)), clip(A, (0, 1), speaker="SPEAKER_01"), clip(A, (1, 2), speaker="SPEAKER_00"), clip(A, (2, 3), speaker="SPEAKER_01")]
        _, _, lanes, keys, _, _ = timeline(items, srcs(B=10, A=10))
        self.assertEqual([lanes[k]["name"] for k in keys], ["Voxpop", "Interview · Speaker 1", "Interview · Speaker 2"])
        self.assertEqual([lanes[k]["no"] for k in keys], [1, 2, 3])

    def test_clip_numbers_count_clips_not_parts(self):
        events, _, _, _, _, _ = timeline([clip(A, (0, 1), (2, 3)), text("between"), clip(B, (0, 1))], srcs(A=10, B=10))
        self.assertEqual([e["clip"] for e in events], [1, 1, 2])


class Repeats(unittest.TestCase):
    def run_repeats(self, items, **frames):
        s = srcs(**frames)
        events = timeline(items, s)[0]
        return find_repeats(events, s)

    def test_same_passage_used_twice_is_flagged_once(self):
        repeats, warnings = self.run_repeats([clip(A, (4.0, 6.0), (6.5, 8.0)), clip(A, (5.0, 7.0))], A=10)
        self.assertEqual([r[0] for r in repeats], [(1, 2)])
        self.assertEqual(len(warnings), 1)
        self.assertIn("clip 1 and clip 2", warnings[0])

    def test_short_overlap_is_not_flagged(self):
        repeats, _ = self.run_repeats([clip(A, (0.0, 2.0)), clip(A, (1.7, 3.0))], A=10)
        self.assertEqual(repeats, [])

    def test_other_recording_or_same_clip_is_not_flagged(self):
        repeats, _ = self.run_repeats([clip(A, (0.0, 2.0), (0.0, 2.0)), clip(B, (0.0, 2.0))], A=10, B=10)
        self.assertEqual(repeats, [])


def extensible_wav(path, channels=1, rate=48000, frames=480):
    """A 24-bit WAVE_FORMAT_EXTENSIBLE file, the kind ffmpeg writes for 24-bit PCM."""
    width = 3
    pcm_guid = struct.pack("<H", 1) + bytes.fromhex("000000001000800000aa00389b71")
    fmt = (
        struct.pack("<HHLLHHHHL", 0xFFFE, channels, rate, rate * channels * width, channels * width, 24, 22, 24, 4 if channels == 1 else 3) + pcm_guid
    )
    data = bytes(frames * channels * width)
    body = b"WAVE" + b"fmt " + struct.pack("<L", len(fmt)) + fmt + b"data" + struct.pack("<L", len(data)) + data
    Path(path).write_bytes(b"RIFF" + struct.pack("<L", len(body)) + body)


class WavReading(unittest.TestCase):
    def test_reads_24_bit_extensible_wav_on_every_python(self):
        with tempfile.TemporaryDirectory() as d:
            for ch in (1, 2):
                f = Path(d) / f"x{ch}.wav"
                extensible_wav(f, channels=ch)
                with wav._WavRead(str(f)) as w:  # the fallback itself, whatever this Python is
                    self.assertEqual((w.getnchannels(), w.getsampwidth(), w.getframerate(), w.getnframes()), (ch, 3, 48000, 480))
                self.assertEqual(wav.wav_params(f), (48000, 3, ch, 480))


class Helpers(unittest.TestCase):
    def test_hms(self):
        self.assertEqual(names.hms(3723.5), "01:02:03.500")
        self.assertEqual(names.hms(-1, False), "00:00:00")

    def test_safe_file_names(self):
        self.assertEqual(names.safe('Ep 1: "Signal/Noise"?'), "Ep 1 - -Signal-Noise-")
        self.assertEqual(names.safe("  ...  "), "Untitled")

    def test_speaker_label(self):
        self.assertEqual(names.speaker_label("SPEAKER_00"), "Speaker 1")
        self.assertEqual(names.speaker_label("Host"), "Host")
        self.assertIsNone(names.speaker_label(None))


if __name__ == "__main__":
    unittest.main()
