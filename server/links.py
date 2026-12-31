"""Import from public media links: downloads the sound behind a link into a folder and queues its transcript.

yt-dlp does the download. It runs as its own program, because it needs a newer Python than the service.
"""

from __future__ import annotations

import re
import shutil
import subprocess
import tempfile
import urllib.parse
from pathlib import Path

import audio
import jobs
import transcription
from files import ROOT
from whisper_setup import whisper_setup

NOTHING_FOUND = "No finished recording found behind this link"
NOT_READY = "The import needs yt-dlp and ffmpeg. Run 'Setup Papercut.command' once."
PROGRESS = "at "  # marks the lines with the percentage
KEEP = {".wav", ".mp3", ".m4a", ".aac", ".flac", ".aif", ".aiff"}  # every browser plays these; the rest becomes .m4a
OPTIONS = [
    "--ignore-config",
    "--no-playlist",
    *("--playlist-items", "1"),  # of a feed or a list: only the first, which is the newest episode
    *("--match-filters", "!is_live"),  # a live stream has no end
    *("--format", "bestaudio[ext=m4a]/bestaudio/best"),
    *("--output", "%(title).150B.%(ext)s"),
    *("--socket-timeout", "30"),
    *("--js-runtimes", "node"),  # YouTube needs one: Deno from the setup script, which is always allowed, or Node.js
    "--newline",
    *("--progress-template", f"download:{PROGRESS}%(progress._percent_str)s"),
]


def web_address(text: str) -> str | None:
    """The link without spaces around it; None if it is not an http address."""
    link = text.strip()
    try:
        url = urllib.parse.urlparse(link)
        valid = url.scheme in ("http", "https") and url.hostname and not re.search(r"\s", link)
    except ValueError:
        return None
    return link if valid else None


def downloader() -> list[str] | None:
    """The command that starts yt-dlp: the installed program, or the package from the setup script."""
    program = shutil.which("yt-dlp")
    if program:
        return [program]
    setup = whisper_setup()
    pythons = [ROOT / ".venv" / "bin" / "python", *([Path(setup["python"])] if setup else [])]
    for python in pythons:
        if any(python.parent.parent.glob("lib/python*/site-packages/yt_dlp")):
            return [str(python), "-m", "yt_dlp"]
    return None


def runs_javascript() -> bool:
    """Whether yt-dlp finds a program for JavaScript. Without one, some YouTube videos fail."""
    command = downloader()
    if not command:
        return False
    run = subprocess.run([*command, *OPTIONS, "--verbose"], capture_output=True, text=True, errors="replace")
    return bool(re.search(r"JS runtimes: (deno|node)-", run.stderr))


def start(link: str, folder: Path) -> str:
    """Imports in the background; returns the job. It belongs to the folder until it is done."""
    return jobs.start(lambda job: import_link(link, folder, job), path=str(folder), step="Connecting")


def import_link(link: str, folder: Path, job: str) -> dict:
    file = fetch(link, folder, lambda step: jobs.update(job, step=step))
    transcribing = bool(whisper_setup())
    if transcribing:
        transcription.add_files([file])
    return {"path": str(file), "name": file.name, "transcribing": transcribing}


def fetch(link: str, folder: Path, on_step) -> Path:
    """Downloads the sound. It shows up in the folder only when it is complete."""
    with tempfile.TemporaryDirectory(prefix=".import-", dir=folder) as tmp:
        file = download(link, Path(tmp), on_step)
        if file.suffix.lower() not in KEEP:
            on_step("Converting")
            file = to_m4a(file)
        return file.rename(free_name(folder, file.name.lstrip(".")))


def download(link: str, folder: Path, on_step) -> Path:
    command = [*downloader(), *OPTIONS, "--ffmpeg-location", audio.ffmpeg(), "--paths", str(folder), "--", link]
    lines = []
    with subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, errors="replace") as process:
        for line in process.stdout:
            percent = re.match(PROGRESS + r"\s*(\d+)", line)
            if percent:
                on_step(f"Downloading {percent[1]} %")
            else:
                lines.append(line.strip())
    file = next(folder.iterdir(), None)
    if process.returncode or not file:
        raise RuntimeError(reason(lines))
    return file


def reason(lines: list[str]) -> str:
    """What went wrong, from yt-dlp's output, without its hints for bug reports."""
    errors = [line for line in lines if line.startswith("ERROR:")]
    if not errors:
        return NOTHING_FOUND
    text = re.sub(r"^ERROR:\s*(\[[^\]]+\]\s*)?", "", errors[-1])
    return re.split(r"; please report this issue| \(caused by ", text)[0][:300]


def to_m4a(file: Path) -> Path:
    """Only the sound, in a format that every browser plays."""
    out = file.with_name(f"{file.stem}.m4a")
    command = [audio.ffmpeg(), "-nostdin", "-v", "error", "-i", str(file), "-vn", "-c:a", "aac", "-b:a", "192k", str(out)]
    run = subprocess.run(command, capture_output=True, text=True, errors="replace")
    if run.returncode:
        raise RuntimeError(f"Could not read the sound of {file.name}: {run.stderr.strip()[-200:]}")
    return out


def free_name(folder: Path, name: str) -> Path:
    """Adds a number while the name is taken, also by another format: a transcript belongs to the name."""
    stem, suffix = Path(name).stem, Path(name).suffix
    taken = {p.stem for p in folder.iterdir()}
    number = 2
    unique = stem
    while unique in taken:
        unique = f"{stem} {number}"
        number += 1
    return folder / f"{unique}{suffix}"
