"""Turns text into numbers that stand for its meaning. Runs in the Whisper environment (numpy, onnxruntime, tokenizers).

    <python> server/meaning_worker.py <model folder>

Reads one request per line from stdin and answers each with one line of JSON, until stdin closes:

    {"do": "embed", "texts": [...], "out": "x.npy"}                    → null
    {"do": "closest", "query": "…", "files": ["x.npy"], "limit": 20}   → [[file, row, similarity], …]

The model is multilingual-e5-small (MIT). It knows about 100 languages, and the same thought gets
similar numbers in all of them.
"""

from __future__ import annotations

import functools
import json
import os
import sys
from pathlib import Path

import numpy as np
import onnxruntime
from tokenizers import Tokenizer

LONGEST = 512  # tokens the model can read at once
BATCH = 16  # texts at a time


class Model:
    def __init__(self, folder: Path):
        self.tokenizer = Tokenizer.from_file(str(folder / "tokenizer.json"))
        self.tokenizer.enable_truncation(LONGEST)
        self.tokenizer.enable_padding(pad_id=self.tokenizer.token_to_id("<pad>"), pad_token="<pad>")
        self.session = onnxruntime.InferenceSession(str(folder / "model.onnx"), providers=["CPUExecutionProvider"])
        self.inputs = {i.name for i in self.session.get_inputs()}

    def embed(self, texts: list[str]) -> np.ndarray:
        """One row of length 1 per text, so that a product of two rows is their similarity."""
        order = np.argsort([len(t) for t in texts])  # similar lengths together: less padding
        rows = np.concatenate([self.embed_batch([texts[i] for i in order[at : at + BATCH]]) for at in range(0, len(texts), BATCH)])
        return rows[np.argsort(order)]

    def embed_batch(self, texts: list[str]) -> np.ndarray:
        encoded = self.tokenizer.encode_batch(texts)
        ids = np.array([e.ids for e in encoded], dtype=np.int64)
        mask = np.array([e.attention_mask for e in encoded], dtype=np.int64)
        given = {"input_ids": ids, "attention_mask": mask, "token_type_ids": np.zeros_like(ids)}
        tokens = self.session.run(None, {name: value for name, value in given.items() if name in self.inputs})[0]
        sums = (tokens * mask[:, :, None]).sum(axis=1)
        return (sums / np.linalg.norm(sums, axis=1, keepdims=True)).astype(np.float32)


# The model was trained with these two words in front: what is searched, and what is asked.
def embed(model: Model, request: dict) -> None:
    rows = model.embed([f"passage: {text}" for text in request["texts"]])
    tmp = f"{request['out']}.tmp"
    with open(tmp, "wb") as f:
        np.save(f, rows)
    os.replace(tmp, request["out"])


def closest(model: Model, request: dict) -> list[list]:
    question = model.embed([f"query: {request['query']}"])[0]
    return best([read_rows(file) @ question for file in request["files"]], request["limit"])


@functools.lru_cache(maxsize=2000)
def read_rows(file: str) -> np.ndarray:
    return np.load(file)


def best(scores: list[np.ndarray], limit: int) -> list[list]:
    """The highest scores of all files: [[file, row, score], …]."""
    every = np.concatenate(scores)
    files = np.repeat(np.arange(len(scores)), [len(s) for s in scores])
    rows = np.concatenate([np.arange(len(s)) for s in scores])
    return [[int(files[i]), int(rows[i]), float(every[i])] for i in np.argsort(-every)[:limit]]


def main(folder: str) -> None:
    model = Model(Path(folder))
    work = {"embed": embed, "closest": closest}
    for line in sys.stdin:
        request = json.loads(line)
        print(json.dumps(work[request["do"]](model, request)), flush=True)


if __name__ == "__main__":
    main(sys.argv[1])
