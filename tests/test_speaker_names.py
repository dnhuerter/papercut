"""Unit tests for guessing speaker names from the conversation, the file and the script.

python3 -m unittest discover -s tests -p "test_*.py"
"""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "server"))
import speaker_names  # noqa: E402


def names(turns, **clues):
    return {speaker: name for speaker, (name, _) in speaker_names.suggest(turns, speaker_names.Clues(**clues)).items()}


class Conversation(unittest.TestCase):
    def test_introducing_yourself(self):
        for text, name in [
            ("Welcome to the show. I'm Maya. Today it is about silence.", "Maya"),
            ("Hallo, mein Name ist Ruth Meyer und ich wohne hier.", "Ruth Meyer"),
            ("Ich heiße Jürgen.", "Jürgen"),
            ("Ja, ich bin Leo Brandt aus dem Tal.", "Leo Brandt"),
        ]:
            self.assertEqual(names([("A", text)]), {"A": name}, text)

    def test_ordinary_words_are_not_names(self):
        for text in [
            "Ich bin müde.",
            "Ich bin Lehrerin im Tal.",
            "I'm German.",
            "I'm not sure. This is Radio.",
            "Nineteen, to be exact.",
            "Genau, so war das. Genau, ja.",
            "Danke, Ihnen auch. Thanks, Everyone.",
        ]:
            self.assertEqual(names([("A", text), ("B", "Okay.")]), {}, text)

    def test_german_preposition_and_unconfirmed_addresses_are_not_names(self):
        for text in ["Wir waren im Garten.", "Diese Lieder, kennst du sie?", "Max Müller, wer war das?"]:
            self.assertEqual(names([("A", text), ("B", "Ja.")]), {})

    def test_thanks_name_the_previous_speaker(self):
        self.assertEqual(names([("A", "The lights went out."), ("B", "Thanks, Jonas.")]), {"A": "Jonas"})
        self.assertEqual(names([("A", "Alles war dunkel."), ("B", "Vielen Dank, Jonas.")]), {"A": "Jonas"})

    def test_guest_is_the_next_speaker(self):
        self.assertEqual(names([("A", "Zu Gast ist heute Jonas Reed."), ("B", "Hallo.")]), {"B": "Jonas Reed"})

    def test_a_first_name_grows_to_the_full_name(self):
        turns = [("A", "My guest today is Jonas Reed."), ("B", "Hello."), ("A", "Jonas, were you scared?"), ("B", "No.")]
        self.assertEqual(names(turns), {"B": "Jonas Reed"})

    def test_two_speakers_never_share_a_name(self):
        turns = [("A", "I'm Maya. I'm Maya, really."), ("B", "This is Maya.")]
        self.assertEqual(names(turns), {"A": "Maya"})

    def test_the_reason_is_given(self):
        found = speaker_names.suggest([("A", "Hello, I'm Maya.")], speaker_names.Clues())
        self.assertEqual(found["A"], ("Maya", "says “I'm Maya”"))


INTERVIEW = [
    ("A", "Jonas, you ran the night shift? For how long?"),
    ("B", "Nineteen years."),
    ("A", "What happened?"),
    ("B", "It went quiet."),
]


class FileAndScript(unittest.TestCase):
    def test_letter_labels_need_unambiguous_introductions(self):
        script = "A: Ich bin Anna.\nB: Und ich bin Ben."
        turns = [("1", "Hallo Ben"), ("2", "Hi Anna")]
        self.assertEqual(names(turns, script=script), {"1": "Anna", "2": "Ben"})
        self.assertEqual(names(turns, script=script + "\nB: Ich bin Max."), {})

    def test_mutual_greetings_match_the_other_person_in_the_script(self):
        script = "HOST (ANNA LANG): Willkommen.\nHOST (BEN): Hallo."
        self.assertEqual(names([("A", "Hallo, Ben!"), ("B", "Hi Anna.")], script=script), {"A": "Anna Lang", "B": "Ben"})
        self.assertEqual(names([("A", "Hallo Ben"), ("B", "Hi Ella")], script=script), {})
        self.assertEqual(names([("A", "Hallo Ben"), ("B", "Hi Anna")]), {})

    def test_ambiguous_first_name_and_multiple_hosts(self):
        script = "HOST (ANNA LANG): Test\nHOST (ANNA BERG): Test\nHOST (BEN): Test"
        self.assertEqual(names([("A", "Hallo Ben? Was?"), ("B", "Hi Anna!")], script=script), {})

    def test_a_distinctive_script_line_belongs_to_one_voice_only(self):
        text = "Wir fahren heute zusammen mit dem Zug nach Berlin."
        script = f"HOST (ANNA): {text}\nHOST (BEN): Willkommen."
        self.assertEqual(names([("A", text.lower())], script=script), {"A": "Anna"})
        self.assertEqual(names([("A", text)], script=script + f"\nHOST (BEN): {text}"), {})
        self.assertEqual(names([("A", "Mein Name ist Ben. " + text)], script=script), {})
        self.assertEqual(names([("A", text), ("B", text)], script=script), {})

    def test_someone_addressed_by_a_name_from_the_file_name(self):
        self.assertEqual(names(INTERVIEW, file="Interview_Jonas_Reed"), {"B": "Jonas Reed"})

    def test_roles_in_the_file_info(self):
        tags = {"comment": "Moderation: Maya Lind, Gast: Jonas Reed"}
        self.assertEqual(names(INTERVIEW, tags=tags), {"A": "Maya Lind", "B": "Jonas Reed"})

    def test_artist_names_a_single_voice_only(self):
        self.assertEqual(names([("A", "It was dark.")], tags={"artist": "Ruth Meyer"}), {"A": "Ruth Meyer"})
        self.assertEqual(names(INTERVIEW[2:], tags={"artist": "Ruth Meyer"}), {})

    def test_host_from_the_script_asks_the_questions(self):
        self.assertEqual(names(INTERVIEW, script="HOST (MAYA): Welcome.\nHOST (MAYA): And then?")["A"], "Maya")
        self.assertEqual(names(INTERVIEW, script="MOD: Willkommen, ich bin Maya.")["A"], "Maya")

    def test_a_host_without_a_name_gets_the_role(self):
        self.assertEqual(names(INTERVIEW, script="MOD: Willkommen.")["A"], "MOD")

    def test_nobody_is_host_where_nobody_asks(self):
        self.assertEqual(names([("A", "It was dark."), ("B", "Very dark.")], script="HOST (MAYA): Hi."), {})

    def test_names_of_script_roles_confirm_an_address(self):
        self.assertEqual(names(INTERVIEW, script="JONAS REED: It was dark.")["B"], "Jonas Reed")


if __name__ == "__main__":
    unittest.main()
