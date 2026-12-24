"""Finding the lines of a script in transcripts. The sentences are from the example episode or made up."""

import sys
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "server"))

import quotes  # noqa: E402

SPOKEN = (
    "so what happened that night well at two in the morning the transmitter just stopped no alarm no warning nothing "
    "i walked up to the roof with a torch and the whole valley was dark were you scared honestly no "
    "it was the most peaceful silence i have ever heard"
).split()


def find(line: str, spoken: list = SPOKEN):
    """The words that a line is found in, or None."""
    hit = quotes.find_lines([line], spoken).get(0)
    return " ".join(spoken[hit.first : hit.last + 1]) if hit else None


class FindLines(unittest.TestCase):
    def test_same_words(self):
        self.assertEqual(find("It was the most peaceful silence I have ever heard."), "it was the most peaceful silence i have ever heard")

    def test_label_and_punctuation_do_not_matter(self):
        self.assertEqual(find("O-Ton Jonas: „I walked up to the roof with a torch!“"), "i walked up to the roof with a torch")

    def test_a_few_other_words(self):
        """Whisper mishears, and an editor smooths."""
        self.assertEqual(
            find("At two in the morning the transmitter stopped. No alarm, no warning at all."),
            "at two in the morning the transmitter just stopped no alarm no warning",
        )

    def test_shortened_with_dots(self):
        self.assertIsNotNone(find("At two in the morning the transmitter just stopped (...) the most peaceful silence I have ever heard."))

    def test_host_line_that_only_contains_a_quote(self):
        self.assertIsNone(
            find("Jonas told me about that night, and what he said surprised me: the most peaceful silence, up there in the dark, all alone.")
        )

    def test_other_words_about_the_same(self):
        self.assertIsNone(find("The transmitter broke down in the early morning and nobody noticed."))

    def test_short_lines_need_every_word(self):
        self.assertEqual(find("Were you scared? Honestly? No."), "were you scared honestly no")
        self.assertIsNone(find("Were you there? Honestly? No."))
        self.assertIsNone(find("No, nothing."))  # too common to say anything

    def test_several_lines_at_once(self):
        found = quotes.find_lines(["The whole valley was dark.", "Something else entirely, for sure.", "I have ever heard this before."], SPOKEN)
        self.assertEqual(list(found), [0])


class FindQuotes(unittest.TestCase):
    def test_example_episode(self):
        audio = Path(__file__).resolve().parent.parent / "examples" / "demo" / "audio"
        found = quotes.find_quotes(audio, ["Jonas: I walked up to the roof with a torch.", "The host never said this in any recording."])
        self.assertEqual([found[0]["name"], found[0]["speaker"], found[1]], ["Interview_Jonas_Reed.wav", "Jonas", None])
        self.assertLess(found[0]["start"], found[0]["end"])

    def test_home_folder_is_too_large(self):
        with mock.patch.object(quotes, "audio_files", side_effect=AssertionError):
            self.assertEqual(quotes.find_quotes(Path.home(), ["Any line."]), [None])


if __name__ == "__main__":
    unittest.main()
