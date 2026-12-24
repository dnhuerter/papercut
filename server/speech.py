"""Where someone speaks. Whisper gets only these parts: in long pauses it makes up text or repeats itself.

Used by whisper_worker.py, so it may need numpy and onnxruntime. The rules are pure functions.
"""

from __future__ import annotations

RATE = 16000
STEP = 512  # samples the voice detector (Silero) looks at, 32 ms
BEFORE = 64  # samples it wants to see again from the step before
VOICE = 0.35  # how sure it must be. Low: a missed sentence is worse than a noise too many
PAUSE = 2.0  # seconds; shorter pauses stay, they belong to the rhythm of the sentence
MARGIN = 0.4  # seconds kept around speech, so no word loses its edges


def voice(samples, model: str) -> list[float]:
    """How likely each step holds a voice, 0 to 1."""
    import numpy as np
    import onnxruntime

    options = onnxruntime.SessionOptions()
    options.intra_op_num_threads = 1  # each step is tiny, more threads only wait for each other
    session = onnxruntime.InferenceSession(model, options, providers=["CPUExecutionProvider"])
    state, rate = np.zeros((2, 1, 128), np.float32), np.array(RATE, np.int64)
    padded = np.concatenate([np.zeros(BEFORE, np.float32), samples, np.zeros(-len(samples) % STEP, np.float32)])
    found = []
    for start in range(0, len(padded) - BEFORE, STEP):
        piece = padded[None, start : start + BEFORE + STEP]
        chance, state = session.run(None, {"input": piece, "state": state, "sr": rate})
        found.append(float(chance[0, 0]))
    return found


def parts(chances: list[float], length: float) -> list[tuple[float, float]]:
    """Start and end of every part with speech, in seconds. Long pauses lie between them."""
    found: list[tuple[float, float]] = []
    for i, chance in enumerate(chances):
        if chance < VOICE:
            continue
        start, end = max(0.0, i * STEP / RATE - MARGIN), min(length, (i + 1) * STEP / RATE + MARGIN)
        if found and start - found[-1][1] < PAUSE - 2 * MARGIN:
            found[-1] = (found[-1][0], end)
        else:
            found.append((start, end))
    return found


def cut(samples, speech: list[tuple[float, float]]):
    """Only the parts with speech, one after another."""
    import numpy as np

    return np.concatenate([samples[round(start * RATE) : round(end * RATE)] for start, end in speech])


def put_back(result: dict, speech: list[tuple[float, float]]) -> dict:
    """Moves the times of a transcript of the cut sound to where they are in the recording."""
    for segment in result["segments"]:
        words = segment.get("words", [])
        for word in words:
            word["start"], word["end"] = _in_recording(word["start"], word["end"], speech)
        if words:
            segment["start"], segment["end"] = words[0]["start"], words[-1]["end"]
        else:
            segment["start"], segment["end"] = _in_recording(segment["start"], segment["end"], speech)
    return result


def _in_recording(start: float, end: float, speech: list[tuple[float, float]]) -> tuple[float, float]:
    """A word belongs to the part its middle is in, and never reaches into a pause."""
    middle, before = (start + end) / 2, 0.0
    for first, last in speech:
        length = last - first
        if middle < before + length or (first, last) == speech[-1]:
            break
        before += length
    move = first - before
    return tuple(round(min(last, max(first, t + move)), 3) for t in (start, end))
