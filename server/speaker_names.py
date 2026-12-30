"""Guesses who is speaking: from the conversation, the file's name and tags, and the script.

Every clue is a vote for one name. Clues that people often get wrong ("ich bin Lehrerin") count
less than plain ones ("my name is …"), and a name that the file or the script also knows counts
more. A speaker gets a name from two points on. Text in, names out: nothing here reads files.
"""

from __future__ import annotations

import re
from collections import Counter, defaultdict
from typing import Iterator, NamedTuple

import dialogue

Turn = tuple[str, str]  # speaker, what they say until someone else speaks

ENOUGH = 2  # points for a name
KNOWN = 2  # extra points for a name that the file, the script or a full introduction mentions

WORD = r"[A-ZÄÖÜÀ-ÖØ-Þ][^\W\d_]*(?:[-'’][^\W\d_]+)*"
NAME = rf"({WORD}(?: {WORD})?)"
INTRODUCTION = re.compile(rf"\b(?i:my name is|mein name ist|ich hei(?:ß|ss)e) {NAME}")
MAYBE_INTRODUCTION = re.compile(rf"\b(?i:I['’]m|I am|this is|ich bin(?: die| der)?|hier (?:ist|spricht)) {NAME}")
GREETING = re.compile(r"\b(hello|hi|hey|welcome|hallo|willkommen|moin|servus|guten (tag|morgen|abend))\b", re.I)
GUEST = re.compile(
    r"\b(?i:my guest(?: today)? is|joining me(?: today)? is|zu gast ist(?: heute)?|bei mir ist(?: heute)?|ich begrüße(?: heute)?)"
    rf"(?: die| der| den)? {NAME}"
)
THANKS = re.compile(rf"^(?i:thanks|thank you|danke|vielen dank|danke schön),? {NAME}")
ADDRESSED = re.compile(rf"^{NAME}, |, {NAME}\?")
HOST_TAG = re.compile(rf"\b(?i:host|moderation|moderator(?:in)?|presenter)\s*:\s*{NAME}")
GUEST_TAG = re.compile(rf"\b(?i:guest|gast|interviewpartner(?:in)?)\s*:\s*{NAME}")
SCRIPT_ROLE = re.compile(rf"^(?:O-TON |CLIP )?({WORD}(?: {WORD}){{0,2}})(?: \(({WORD}(?: {WORD})?)\))?:(.*)$", re.M)
HOST_ROLE = re.compile(r"(host|mod|moderation|moderator(in)?|presenter)$", re.I)

NOT_NAMES = set(
    # spoken words that follow the same patterns
    "I Ich Du Er Sie Es Wir Ihr Ihnen Euch Dir You Everyone Everybody All Alle Alles The A An And But So Yes No Well Okay Oh "
    "Und Aber Ja Nein Also Na Genau Gut Heute Hier Today Now Nun Hello Hallo Welcome Willkommen Thanks Danke Sir Madam God Gott "
    "German English American British French Deutscher Deutsche Österreicher Schweizer Radio "
    # parts of file names
    "Interview Interviews Take Track Mix Final Raw Audio Recording Recordings Aufnahme Aufnahmen Episode Folge Teil Part Podcast Ton O-Ton "
    "Voxpop Regie Musik Music Atmo Schnitt SFX Jingle Intro Outro Titel Werbung Gast Guest Cue".lower().split()
)


class Clues(NamedTuple):
    """What is known besides the conversation."""

    file: str = ""  # folder and file name, separated by "/"
    tags: dict[str, str] = {}
    script: str = ""  # one paragraph per line


class Vote(NamedTuple):
    speaker: str
    name: str
    points: float
    why: str


def suggest(turns: list[Turn], clues: Clues) -> dict[str, tuple[str, str]]:
    """{speaker: (name, why)} for everyone with enough votes. No two speakers get the same name."""
    lines = [(name or clean(label).title(), text) for label, name, text in roles(clues.script) if name or not HOST_ROLE.match(label)]
    cast = [(name, text) for name, text in lines if name]
    speakers = list(dict.fromkeys(speaker for speaker, _ in turns if speaker))
    host = find_host(turns) if len(host_names(clues.script)) < 2 else None
    votes = [*introductions(turns), *addresses(turns), *file_votes(speakers, host, clues.tags), *script_votes(host, clues.script)]
    votes.extend(Vote(s, name, 3, why) for s, name, why in dialogue.matches(turns, cast))
    known = names_in_file(clues.file) | names_in_tags(clues.tags) | {name for name, _ in cast}
    known |= {v.name for v in votes if v.points and " " in v.name}
    found = most_votes(votes, known)
    role = host_role(clues.script)
    if host and role and host not in found and not any(v.speaker == host for v in votes):
        found[host] = (role, f"asks the questions, “{role}” in the script")
    return found


def most_votes(votes: list[Vote], known: set[str]) -> dict[str, tuple[str, str]]:
    points: dict[tuple[str, str], float] = defaultdict(float)
    why: dict[tuple[str, str], str] = {}
    for v in votes:
        full = full_name(v.name, known)
        if not v.speaker or (v.points < ENOUGH and not full):
            continue
        points[v.speaker, full or v.name] += v.points + (KNOWN if full else 0)
        why.setdefault((v.speaker, full or v.name), v.why)
    # Do not settle conflicting names or equally strong claims by the order they were heard.
    candidates = Counter(s for s, n in points if points[s, n] >= ENOUGH)
    claims = Counter((n, points[s, n]) for s, n in points)
    found: dict[str, tuple[str, str]] = {}
    for speaker, name in sorted(points, key=lambda k: -points[k]):
        if candidates[speaker] != 1 or claims[name, points[speaker, name]] != 1:
            continue
        taken = name in (n for n, _ in found.values())
        if points[speaker, name] >= ENOUGH and speaker not in found and not taken:
            found[speaker] = (name, why[speaker, name])
    return found


def full_name(name: str, known: set[str]) -> str | None:
    """Only expand a first name when there is a unique match."""
    fits = [k for k in known if k == name or k.split()[0] == name]
    longer = [k for k in fits if k != name]
    return longer[0] if len(longer) == 1 else name if name in fits else None


def clean(name: str | None) -> str:
    """The name up to the first word that cannot be part of one."""
    words = []
    for word in (name or "").split():
        if word.lower() in NOT_NAMES:
            break
        words.append(word)
    return " ".join(words)


def matches(pattern: re.Pattern, text: str) -> Iterator[tuple[str, str]]:
    """Every name that a pattern finds, and the words around it."""
    for m in pattern.finditer(text):
        name = clean(next(filter(None, m.groups()), None))
        if name:
            yield name, m[0].strip(" ,")


# ---------- the conversation ----------
def own_names(text: str) -> Iterator[tuple[str, float, str]]:
    """Names that someone gives themselves: name, points, the words."""
    for name, words in matches(INTRODUCTION, text):
        yield name, 3, words
    greets = GREETING.search(text)
    for name, words in matches(MAYBE_INTRODUCTION, text):
        plain = greets or " " in name or re.match(r"I['’]?m ", words)
        yield name, 2 if plain else 1, words


def introductions(turns: list[Turn]) -> Iterator[Vote]:
    for i, (speaker, text) in enumerate(turns):
        for name, points, words in own_names(text):
            yield Vote(speaker, name, points, f"says “{words}”")
        for name, words in matches(GUEST, text) if i + 1 < len(turns) else ():
            yield Vote(turns[i + 1][0], name, 2, f"introduced with “{words}”")


def addresses(turns: list[Turn]) -> Iterator[Vote]:
    """Thanks go to the speaker before, questions to the one after."""
    for i, (_, text) in enumerate(turns):
        for name, words in matches(THANKS, text) if i > 0 else ():
            yield Vote(turns[i - 1][0], name, 2, f"thanked with “{words}”")
        for name, words in matches(ADDRESSED, text) if i + 1 < len(turns) else ():
            yield Vote(turns[i + 1][0], name, 0, f"addressed as “{words}”")  # counts only for a known name


def find_host(turns: list[Turn]) -> str | None:
    """Who asks the questions: at least two, and at least twice as many as anyone else."""
    asked = Counter()
    for speaker, text in turns:
        if not speaker:
            continue
        asked[speaker] += text.count("?")
    (host, most), (_, second) = [*asked.most_common(2), ("", 0), ("", 0)][:2]
    return host if len(asked) > 1 and most >= 2 and most >= 2 * second else None


# ---------- the file ----------
def names_in_file(file: str) -> set[str]:
    """Every capitalised word and pair of words: "Interview_Jonas_Reed" may be about "Jonas Reed"."""
    names = set()
    for part in file.split("/"):
        words = [w for w in re.findall(WORD, part.replace("_", " ")) if clean(w)]
        names.update(words, map(" ".join, zip(words, words[1:])))
    return names


def names_in_tags(tags: dict[str, str]) -> set[str]:
    return {name for text in tags.values() for pattern in (HOST_TAG, GUEST_TAG) for name, _ in matches(pattern, text)}


def file_votes(speakers: list[str], host: str | None, tags: dict[str, str]) -> Iterator[Vote]:
    others = [s for s in speakers if s != host]
    guest = others[0] if host and len(others) == 1 else None
    for text in tags.values():
        for speaker, pattern in ((host, HOST_TAG), (guest, GUEST_TAG)):
            for name, words in matches(pattern, text) if speaker else ():
                yield Vote(speaker, name, 2, f"file info “{words}”")
    artist = clean(tags.get("artist"))
    if artist and len(speakers) == 1:
        yield Vote(speakers[0], artist, 2, "artist of the file")


# ---------- the script ----------
def roles(script: str) -> Iterator[tuple[str, str, str]]:
    """Label, name in brackets and text of every "HOST (MAYA): …" line."""
    lines = SCRIPT_ROLE.findall(script)
    aliases = defaultdict(set)
    for label, name, text in lines:
        if len(label) == 1 and not name:
            for who, _, _ in own_names(text):
                aliases[label].add(who)
    for label, name, text in lines:
        if len(label) == 1 and not name:
            if len(aliases[label]) != 1:
                continue
            name = next(iter(aliases[label]))
        yield label, clean(name).title(), text


def script_votes(host: str | None, script: str) -> Iterator[Vote]:
    for label, name, text in roles(script) if host else ():
        if not HOST_ROLE.match(label):
            continue
        said = [n for n, points, _ in own_names(text) if points >= ENOUGH]
        for found in filter(None, [name, *said]):
            yield Vote(host, found, 2, f"asks the questions, “{label}” in the script")


def host_names(script: str) -> set[str]:
    return {name for label, name, _ in roles(script) if name and HOST_ROLE.match(label)}


def host_role(script: str) -> str | None:
    """The host's label, for example "MOD", when the script does not name them."""
    return next((label for label, _, _ in roles(script) if HOST_ROLE.match(label)), None)
