#!/usr/bin/env python3
"""Stands in for the Python with Whisper in the tests: "transcribes" every recording as the interview of the demo episode."""

import shutil
import sys
from pathlib import Path

DEMO = Path(__file__).resolve().parent.parent / "examples" / "demo" / "audio"

worker, _, out = sys.argv[1:4]
if Path(worker).name != "whisper_worker.py":
    sys.exit("only transcribes")
shutil.copy(DEMO / "Interview_Jonas_Reed.json", out)
