"""Who speaks in a recording: finds the voices, names them, and keeps the user's corrections.

Recognised voices and names are in the cache and can be made again. Corrections are the user's
own data and always win. In both, speakers are "SPEAKER_00", "SPEAKER_01" … as in the transcript.
"""

from __future__ import annotations

import itertools
import json
import re
import subprocess
import tempfile
from collections import Counter
from pathlib import Path

import audio
import jobs
from files import CACHE, ROOT, STATE, read_cache, read_json, speakers_file, write_json
from moved import cache_file
from speaker_names import Clues, Turn, suggest
from speech_groups import enough, groups
from transcripts import load_transcript
from whisper_setup import whisper_setup, worker_error

UNNAMED = re.compile(r"SPEAKER_\d+")


def load(p: Path, *, unfiltered: bool = False) -> dict | None:
    """The transcript with a speaker for every word, and "why": {name: how it was recognised}."""
    transcript = load_transcript(p, unfiltered=unfiltered)
    if not transcript:
        return None
    found = recognised(p)
    words = assign(transcript["words"], found.get("voices"))
    corrected = read_json(speakers_file(p), {})
    if transcript.get("hidden") and found.get("voices"):
        words = sustained(words, corrected)
    names = {speaker: name for speaker, (name, _) in found.get("names", {}).items()}
    names.update(corrected)
    why = {name: reason for speaker, (name, reason) in found.get("names", {}).items() if speaker not in corrected}
    return {**transcript, "words": [[*w[:3], names.get(w[3], w[3])] for w in words], "why": why}


def found_file(p: Path) -> Path:
    return cache_file(CACHE, "speakers-{}.json", p)


def recognised(p: Path) -> dict:
    """Recheck old automatic guesses that treated German 'im' or any pair of capitalised words as a name."""
    found = read_cache(found_file(p), {})
    if not found or found.get("namesChecked"):
        return found
    found["names"] = {
        voice: (name, why) for voice, (name, why) in found.get("names", {}).items() if not re.match(r"says “(?i:im) |addressed as “[^” ]+ ", why)
    }
    return found


# ---------- recognising ----------
def start(p: Path) -> str:
    """Recognises the speakers in the background; returns the job."""
    job = jobs.running(str(p))
    return job["id"] if job else jobs.start(lambda _: recognise(p), path=str(p))


def recognise(p: Path) -> None:
    """Finds the voices, unless the transcript or an earlier run has them, and names them.

    The app asks for this whenever a recording with unnamed speakers is opened. Names from an earlier
    run stay, because their clue may have been in a script that is no longer open."""
    earlier = recognised(p)
    # Keep voice IDs stable when the level changes or the filter is turned off.
    words = load_transcript(p, unfiltered=True)["words"]
    voices = None
    if not any(w[3] for w in words):
        voices = earlier.get("voices") or find_voices(p, pieces(words))
        words = assign(words, voices)
    clues = Clues(file=f"{p.parent.name}/{p.stem}", tags=audio.tags(p), script=script_text(read_json(STATE, None), p))
    names = earlier.get("names", {})
    taken = {name for name, _ in names.values()}
    for speaker, (name, why) in suggest(turns(words), clues).items():
        if UNNAMED.fullmatch(speaker) and speaker not in names and name not in taken:
            names[speaker] = (name, why)
    write_json(found_file(p), {"voices": voices, "names": names, "namesChecked": True})


def find_voices(p: Path, spoken: list[list[float]]) -> list[list]:
    """[[start, end, speaker], …] from speakers_worker.py."""
    setup, ffmpeg = whisper_setup(), audio.ffmpeg()
    if not setup or not ffmpeg:
        raise RuntimeError("Recognising speakers needs Whisper and ffmpeg. Run 'Setup Papercut.command' once.")
    with tempfile.TemporaryDirectory() as folder:
        plan, out = Path(folder) / "plan.json", Path(folder) / "out.json"
        write_json(plan, {"audio": str(p), "ffmpeg": ffmpeg, "out": str(out), "pieces": spoken})
        command = [setup["python"], str(ROOT / "server" / "speakers_worker.py"), str(plan)]
        proc = subprocess.run(command, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, errors="replace")
        if proc.returncode:
            raise RuntimeError(worker_error(proc.stdout, "Recognising speakers", setup["python"]))
        voices = json.loads(out.read_text("utf-8"))
    return [[start, end, f"SPEAKER_{voice:02}"] for (start, end), voice in zip(spoken, voices)]


# ---------- words, pieces, turns ----------
def pieces(words: list[list]) -> list[list[float]]:
    """[[start, end], …]: stretches that one person speaks, cut at sentences, pauses and after 6 s."""
    return [[g[0][1], g[-1][2]] for g in groups(words)]


def sustained(words: list[list], corrected: dict) -> list[list]:
    """Keep loud words, but do not label isolated fragments as extra people."""
    seconds = Counter()
    for group in groups(words):
        seconds[group[0][3]] += group[-1][2] - group[0][1]
    threshold = enough(sum(seconds.values()))
    return [[text, a, b, who if who in corrected or seconds[who] >= threshold else None] for text, a, b, who in words]


def assign(words: list[list], voices: list[list] | None) -> list[list]:
    """Gives every word the speaker of its piece; both are in order of time."""
    if not voices:
        return words
    spoken, at = [], 0
    for text, start, end, _ in words:
        while at + 1 < len(voices) and voices[at + 1][0] <= start:
            at += 1
        spoken.append([text, start, end, voices[at][2]])
    return spoken


def turns(words: list[list]) -> list[Turn]:
    """What everyone says until someone else speaks."""
    groups = itertools.groupby((w for w in words if w[3]), key=lambda w: w[3])
    return [(speaker, " ".join(w[0] for w in group)) for speaker, group in groups]


# ---------- corrections ----------
def rename(p: Path, old: str, new: str) -> None:
    """Corrects a name in the whole recording. An empty name brings the recognised one back."""
    found = recognised(p)
    corrected = read_json(speakers_file(p), {})
    words = assign(load_transcript(p)["words"], found.get("voices"))
    names = {speaker: name for speaker, (name, _) in found.get("names", {}).items()}
    names.update(corrected)
    for speaker in {w[3] for w in words if w[3] and names.get(w[3], w[3]) == old}:
        corrected[speaker] = new.strip()
    write_json(speakers_file(p), {speaker: name for speaker, name in corrected.items() if name})


# ---------- the script ----------
def script_text(state: dict | None, p: Path) -> str:
    """The scripts that use a recording, otherwise the open one; one paragraph per line."""
    scripts = (state or {}).get("scripts", [])
    using = [s for s in scripts if any(n.get("attrs", {}).get("source") == str(p) for n in nodes(s.get("doc")))]
    chosen = using or [s for s in scripts if s.get("id") == state.get("activeId")]
    paragraphs = [n for s in chosen for n in nodes(s.get("doc")) if n.get("type") in ("paragraph", "heading")]
    return "\n".join("".join(child.get("text", "") for child in n.get("content", [])) for n in paragraphs)


def nodes(node: dict | None):
    """A node of a script and everything inside it."""
    if node:
        yield node
        for child in node.get("content", []):
            yield from nodes(child)
