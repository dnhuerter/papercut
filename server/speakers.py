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
from pathlib import Path

import audio
import jobs
from files import CACHE, ROOT, STATE, key_for, read_cache, read_json, speakers_file, write_json
from speaker_names import Clues, Turn, suggest
from transcripts import load_transcript
from whisper_setup import whisper_setup

LONGEST = 6  # seconds of a piece, so that it rarely holds two voices
PAUSE = 0.5  # seconds of silence after which someone else may speak
UNNAMED = re.compile(r"SPEAKER_\d+")


def load(p: Path) -> dict | None:
    """The transcript with a speaker for every word, and "why": {name: how it was recognised}."""
    transcript = load_transcript(p)
    if not transcript:
        return None
    found = read_cache(found_file(p), {})
    words = assign(transcript["words"], found.get("voices"))
    corrected = read_json(speakers_file(p), {})
    names = {speaker: name for speaker, (name, _) in found.get("names", {}).items()}
    names.update(corrected)
    why = {name: reason for speaker, (name, reason) in found.get("names", {}).items() if speaker not in corrected}
    return {**transcript, "words": [[*w[:3], names.get(w[3], w[3])] for w in words], "why": why}


def found_file(p: Path) -> Path:
    return CACHE / f"speakers-{key_for(p)}.json"


# ---------- recognising ----------
def start(p: Path) -> str:
    """Recognises the speakers in the background; returns the job."""
    job = jobs.running(str(p))
    return job["id"] if job else jobs.start(lambda _: recognise(p), path=str(p))


def recognise(p: Path) -> None:
    """Finds the voices, unless the transcript or an earlier run has them, and names them."""
    words = load_transcript(p)["words"]
    voices = None
    if not any(w[3] for w in words):
        voices = read_cache(found_file(p), {}).get("voices") or find_voices(p, pieces(words))
        words = assign(words, voices)
    clues = Clues(file=f"{p.parent.name}/{p.stem}", tags=audio.tags(p), script=script_text(read_json(STATE, None), p))
    names = {speaker: found for speaker, found in suggest(turns(words), clues).items() if UNNAMED.fullmatch(speaker)}
    write_json(found_file(p), {"voices": voices, "names": names})


def find_voices(p: Path, spoken: list[list[float]]) -> list[list]:
    """[[start, end, speaker], …] from speakers_worker.py."""
    setup, ffmpeg = whisper_setup(), audio.ffmpeg()
    if not setup or not ffmpeg:
        raise RuntimeError("Recognising speakers needs Whisper and ffmpeg. Run 'Setup ScriptToPod.command' once.")
    with tempfile.TemporaryDirectory() as folder:
        plan, out = Path(folder) / "plan.json", Path(folder) / "out.json"
        write_json(plan, {"audio": str(p), "ffmpeg": ffmpeg, "out": str(out), "pieces": spoken})
        command = [setup["python"], str(ROOT / "server" / "speakers_worker.py"), str(plan)]
        proc = subprocess.run(command, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, errors="replace")
        if proc.returncode:
            raise RuntimeError(worker_error(proc.stdout, setup["python"]))
        voices = json.loads(out.read_text("utf-8"))
    return [[start, end, f"SPEAKER_{voice:02}"] for (start, end), voice in zip(spoken, voices)]


def worker_error(output: str, python: str) -> str:
    last = (output.strip().splitlines() or ["Recognising speakers failed"])[-1]
    if last.startswith("ModuleNotFoundError"):
        return f"The packages for recognising speakers are missing in {python} ({last}). The README says how to install them."
    return last[:400]


# ---------- words, pieces, turns ----------
def pieces(words: list[list]) -> list[list[float]]:
    """[[start, end], …]: stretches that one person speaks, cut at sentences, pauses and after 6 s."""
    found: list[list[float]] = []
    ended = True
    for text, start, end, _ in words:
        if ended or start - found[-1][1] > PAUSE or end - found[-1][0] > LONGEST:
            found.append([start, end])
        else:
            found[-1][1] = end
        ended = text.endswith((".", "?", "!", "…"))
    return found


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
    found = read_cache(found_file(p), {})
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
