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
from files import CACHE, ROOT, STATE, read_cache, read_json, write_json
from moved import cache_file
from places import speakers_file
from speaker_names import Clues, Turn, introductions, suggest
from speech_groups import enough, groups
from state_store import nodes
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
    quiet = transcript.pop("quiet")
    if transcript["hidden"] and found.get("voices"):
        words = sustained(words, corrected, quiet)
    guesses = supported(found, [w for w in words if w[1] not in quiet]) if transcript["hidden"] else found.get("names", {})
    names = {speaker: name for speaker, (name, _) in guesses.items()}
    names.update(corrected)
    why = {name: reason for speaker, (name, reason) in guesses.items() if speaker not in corrected}
    return {**transcript, "words": [[*w[:3], names.get(w[3], w[3])] for w in words], "why": why}


def supported(found: dict, clear: list[list]) -> dict:
    """An introduction heard only as bleed cannot identify the person at this microphone."""
    evidence = {(v.speaker, v.why) for v in introductions(turns(clear))}
    return {
        voice: (name, why)
        for voice, (name, why) in found.get("names", {}).items()
        if not why.startswith(("says “", "introduced with “")) or (voice, why) in evidence
    }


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
    script = script_text(read_json(STATE, None), p)
    earlier = recognised(p)
    transcript = load_transcript(p)
    words = [w for w in transcript["words"] if w[1] not in transcript["quiet"]]
    voices = None
    if not any(w[3] for w in words):
        voices = earlier.get("voices") or find_voices(p, pieces(words))
        words = assign(words, voices)
    clues = Clues(file=f"{p.parent.name}/{p.stem}", tags=audio.tags(p), script=script)
    names = supported(earlier, words) if transcript["hidden"] else earlier.get("names", {})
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
    return [[start, end, f"SPEAKER_{voice:02}" if voice is not None else None] for (start, end), voice in zip(spoken, voices)]


# ---------- words, pieces, turns ----------
def pieces(words: list[list]) -> list[list[float]]:
    """[[start, end], …]: stretches that one person speaks, cut at sentences, pauses and after 6 s."""
    return [[g[0][1], g[-1][2]] for g in groups(words)]


def sustained(words: list[list], corrected: dict, quiet: set[float]) -> list[list]:
    """Keep loud words, but do not label isolated fragments as extra people."""
    seconds = Counter()
    for group in groups([w for w in words if w[1] not in quiet and w[3]]):
        seconds[group[0][3]] += group[-1][2] - group[0][1]
    threshold = max(0.01, enough(sum(seconds.values())))
    return [[text, a, b, who if who in corrected or seconds[who] >= threshold else None] for text, a, b, who in words]


def assign(words: list[list], voices: list[list] | None) -> list[list]:
    """Gives every word the speaker of its piece; both are in order of time."""
    if not voices:
        return words
    spoken, at = [], 0
    for text, start, end, _ in words:
        while at + 1 < len(voices) and voices[at + 1][0] <= start:
            at += 1
        since, until, voice = voices[at]
        spoken.append([text, start, end, voice if since <= start <= until else None])
    return spoken


def turns(words: list[list]) -> list[Turn]:
    """What everyone says until someone else speaks."""
    result = []
    end = None
    for speaker, group in itertools.groupby(words, key=lambda w: w[3]):
        part = list(group)
        if end is not None and part[0][1] - end > 8:
            result.append(("", ""))  # a distant response cannot confirm an address
        result.append((speaker or "", " ".join(w[0] for w in part)))
        end = part[-1][2]
    return result


# ---------- corrections ----------
def rename(p: Path, old: str, new: str) -> None:
    """Corrects a name in the whole recording. An empty name brings the recognised one back."""
    found = recognised(p)
    corrected = read_json(speakers_file(p), {})
    transcript = load_transcript(p)
    words = assign(transcript["words"], found.get("voices"))
    guesses = supported(found, [w for w in words if w[1] not in transcript["quiet"]]) if transcript["hidden"] else found.get("names", {})
    names = {speaker: name for speaker, (name, _) in guesses.items()}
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
    return "\n".join(
        "".join("\n" if child.get("type") == "hardBreak" else child.get("text", "") for child in n.get("content", [])) for n in paragraphs
    )
