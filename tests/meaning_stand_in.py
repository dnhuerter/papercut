"""Stands in for server/meaning_worker.py in the tests: the same requests, without a language model.

Knows only which words belong to the same thought; the more thoughts two texts share, the closer they are.
"""

import json
import re
import sys
from pathlib import Path

THOUGHTS = [{"afraid", "angst", "scared", "fear"}, {"quiet", "silence", "silent"}, {"neighbours", "nachbarn"}]


def thoughts(text):
    words = set(re.findall(r"\w+", text.lower()))
    return [int(bool(words & thought)) for thought in THOUGHTS]


def embed(request):
    Path(request["out"]).write_text(json.dumps([thoughts(text) for text in request["texts"]]))


def closest(request):
    question = thoughts(request["query"])
    files = [json.loads(Path(file).read_text()) for file in request["files"]]
    hits = [[n, i, sum(a * b for a, b in zip(question, row))] for n, rows in enumerate(files) for i, row in enumerate(rows)]
    return sorted(hits, key=lambda hit: -hit[2])[: request["limit"]]


for line in sys.stdin:
    asked = json.loads(line)
    print(json.dumps({"embed": embed, "closest": closest}[asked["do"]](asked)), flush=True)
