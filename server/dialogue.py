"""Cross-check a script's cast against greetings and distinctive lines in the conversation."""

from __future__ import annotations

import re
from collections import defaultdict
from typing import Iterator

HELLO = re.compile(r"^(?:hallo|hi|hey|moin|servus|hello|guten (?:tag|morgen|abend))[,! ]+([\w’'-]+)\b", re.I)
LENGTH = 7


def phrases(text: str) -> Iterator[tuple[str, ...]]:
    words = re.findall(r"[^\W_]+", text.casefold())
    for i in range(len(words) - LENGTH + 1):
        yield tuple(words[i : i + LENGTH])


def matches(turns: list[tuple[str, str]], lines: list[tuple[str, str]]) -> Iterator[tuple[str, str, str]]:
    """One clue per method and voice. Repeated script lines do not add weight."""
    cast = {name for name, _ in lines}
    if not cast:
        return
    owners = defaultdict(set)
    for name, text in lines:
        for phrase in phrases(text):
            owners[phrase].add(name)
    found = set()
    for voice, text in turns:
        for phrase in phrases(text):
            names = owners.get(phrase)
            if names and len(names) == 1:
                found.add((voice, next(iter(names)), "matches a line in the script"))
    for (a, first), (b, second) in zip(turns, turns[1:]):
        if not a or not b or a == b:
            continue
        # The person addressed by A answers as B, and vice versa.
        to_b, to_a = addressed(first, cast), addressed(second, cast)
        if to_a and to_b and to_a != to_b:
            found.add((a, to_a, "greeted by the other speaker, confirmed by the script"))
            found.add((b, to_b, "greeted by the other speaker, confirmed by the script"))
    yield from sorted(found)


def addressed(text: str, cast: set[str]) -> str | None:
    greeting = HELLO.match(text.strip())
    if not greeting:
        return None
    names = [name for name in cast if name.split()[0].casefold() == greeting[1].casefold()]
    return names[0] if len(names) == 1 else None
