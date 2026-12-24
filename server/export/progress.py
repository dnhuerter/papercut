"""Tells the service how far the export is (read by run_worker in rough_cut.py)."""

from __future__ import annotations


def step(msg: str) -> None:
    print("STEP " + msg, flush=True)
