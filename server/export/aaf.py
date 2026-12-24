"""Writes the AAF for the audio editor, and reads it back to check it. Needs pyaaf2."""

from __future__ import annotations

from pathlib import Path

from .wav import RATE


def load_aaf2():
    try:
        import aaf2
    except ImportError:
        return None
    return aaf2


def write_aaf(aaf2, path: Path, title: str, srcs, lanes, lane_keys, events, total) -> None:
    with aaf2.open(str(path), "w") as f:
        comp = f.create.CompositionMob(title)
        f.content.mobs.append(comp)
        slots = {}
        for k in lane_keys:
            slot = comp.create_sound_slot(RATE)
            slot.name = lanes[k]["name"]
            slot["PhysicalTrackNumber"].value = lanes[k]["no"]
            slots[k] = slot
        masters = {}
        for src, s in srcs.items():
            m = f.create.MasterMob(s["name"])
            f.content.mobs.append(m)
            es = m.import_audio_essence(str(s["wav"]), edit_rate=RATE)
            masters[src] = (m, es.slot_id)
        cursor = {k: 0 for k in lane_keys}
        for e in events:
            k = e["lane"]
            if e["pos"] > cursor[k]:
                slots[k].segment.components.append(f.create.Filler("sound", e["pos"] - cursor[k]))
            m, sid = masters[e["source"]]
            slots[k].segment.components.append(m.create_source_clip(sid, e["start"], e["length"], "sound"))
            cursor[k] = e["pos"] + e["length"]
        for k in lane_keys:
            if total > cursor[k]:
                slots[k].segment.components.append(f.create.Filler("sound", total - cursor[k]))
            slots[k].segment.length = total


def aaf_lengths(aaf2, path: Path, recordings: int) -> dict:
    """Reads the finished AAF back: the length of every track in it."""
    with aaf2.open(str(path), "r") as f:
        comp = next(f.content.compositionmobs())
        lengths = {f"AAF \u00b7 {slot.name}": slot.segment.length for slot in comp.slots}
        embedded = len(list(f.content.essencedata))
    if embedded != recordings:
        raise ValueError("AAF check failed: not every recording is embedded.")
    return lengths
