"""Speaks lines with Kartoffel-TinyVoca. Runs in the Whisper environment (torch, numpy, safetensors).

    <python> server/voice_worker.py <model folder>

Reads one request per line from stdin and answers each with one line of JSON, until stdin closes:

    {"text": "Guten Abend.", "voice": "m22", "out": "x.wav"}   → {"seconds": 0.9}

A whole paragraph is spoken in one go: that keeps the melody, and takes a fraction of its length.
"""

from __future__ import annotations

import json
import os
import sys
import wave

import numpy as np


def load(folder: str):
    sys.path.insert(0, folder)  # the model brings its own code
    from kartoffel_tinyvoca_v6 import KartoffelTinyVocaV6

    return KartoffelTinyVocaV6.from_pretrained(folder)


def write_wav(path: str, sound: np.ndarray, rate: int) -> None:
    tmp = f"{path}.tmp"
    with wave.open(tmp, "wb") as f:
        f.setnchannels(1)
        f.setsampwidth(2)
        f.setframerate(rate)
        f.writeframes((np.clip(sound, -1, 1) * 32767).astype("<i2").tobytes())
    os.replace(tmp, path)


def main(folder: str) -> None:
    model = load(folder)
    for line in sys.stdin:
        request = json.loads(line)
        # not normalised: a single loud syllable would make the whole line quieter than the one before
        sound = model.synthesize(request["text"], voice=request["voice"], normalize=False)
        write_wav(request["out"], sound, model.sample_rate)
        print(json.dumps({"seconds": round(len(sound) / model.sample_rate, 2)}), flush=True)


if __name__ == "__main__":
    main(sys.argv[1])
