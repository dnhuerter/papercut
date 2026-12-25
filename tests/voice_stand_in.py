"""Stands in for server/voice_worker.py in the tests: the same requests, but it only hums, longer for longer lines."""

import json
import math
import struct
import sys
import wave

RATE = 8000

for line in sys.stdin:
    asked = json.loads(line)
    seconds = 0.3 + len(asked["text"]) / 100
    samples = [int(6000 * math.sin(2 * math.pi * 180 * i / RATE)) for i in range(int(seconds * RATE))]
    with wave.open(asked["out"], "wb") as f:
        f.setnchannels(1)
        f.setsampwidth(2)
        f.setframerate(RATE)
        f.writeframes(struct.pack(f"<{len(samples)}h", *samples))
    print(json.dumps({"seconds": seconds}), flush=True)
