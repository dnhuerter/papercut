"""Speaks English lines with Phonon. Runs in the Whisper environment (ptts, numpy), on the CPU.

    <python> server/voice_english_worker.py <model folder>

The same requests and answers as voice_worker.py; a voice is a file in the model's folder `voices`.
"""

from __future__ import annotations

import json
import sys

import ptts

from voice_worker import write_wav

THREADS = 4  # more are slower for a single line


def main(folder: str) -> None:
    ptts.set_num_threads(THREADS)
    model = ptts.TTS(folder, lang="en", quant="q8")
    for line in sys.stdin:
        request = json.loads(line)
        sound = model.synth(request["text"], voice=request["voice"])
        write_wav(request["out"], sound, model.sample_rate)
        print(json.dumps({"seconds": round(len(sound) / model.sample_rate, 2)}), flush=True)


if __name__ == "__main__":
    main(sys.argv[1])
