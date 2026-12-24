"""The recordings a script uses: what they are, and a 48 kHz WAV of each."""

from __future__ import annotations

import re
import shutil
import subprocess
from pathlib import Path

from .progress import step
from .wav import RATE, WIDTH, wav_params

SPARE = 2 * 1024**3  # free disk space to keep


def probe(ff: str, path: str) -> dict:
    """Declared duration, sample rate and channels as the file's header states them."""
    err = subprocess.run([ff, "-hide_banner", "-i", path], capture_output=True, text=True).stderr
    d = re.search(r"Duration: (\d+):(\d+):(\d+\.\d+)", err)
    a = re.search(r"Audio: ([^,\n]+), (\d+) Hz, ([^,\n]+)", err)
    if not a:
        raise ValueError(f"No audio found in {Path(path).name}")
    layout = a[3].strip()
    ch = 1 if layout == "mono" else 2 if layout == "stereo" else int((re.match(r"(\d+)", layout) or [0, 2])[1])
    return {
        "codec": a[1].strip(),
        "rate": int(a[2]),
        "channels": ch,
        "declared": int(d[1]) * 3600 + int(d[2]) * 60 + float(d[3]) if d else None,
    }


def convert(ff: str, src: str, dest: Path, channels: int) -> None:
    """48 kHz / 24-bit PCM, same channel count (more than two channels become stereo)."""
    p = wav_params(Path(src))
    if p and p[0] == RATE and p[1] == WIDTH and p[2] == channels:
        shutil.copyfile(src, dest)  # already right: keep it bit for bit
        return
    r = subprocess.run(
        [ff, "-v", "error", "-y", "-i", src, "-vn", "-ar", str(RATE), "-ac", str(channels), "-c:a", "pcm_s24le", "-rf64", "auto", str(dest)],
        capture_output=True,
        text=True,
    )
    if r.returncode:
        raise ValueError(f"Could not convert {Path(src).name}: {r.stderr.strip()[:300]}")


def read_sources(ff: str, clips: list) -> dict:
    """The recordings the script uses, in order of first use."""
    srcs: dict[str, dict] = {}
    for it in clips:
        if it["source"] in srcs:
            continue
        if not Path(it["source"]).is_file():
            raise ValueError(f"Recording not found: {it.get('name') or Path(it['source']).name}")
        info = probe(ff, it["source"])
        info["channels"] = min(2, max(1, info["channels"]))
        srcs[it["source"]] = {"name": it.get("name") or Path(it["source"]).name, "path": it["source"], **info}
    return srcs


def check_space(srcs: dict, out: Path) -> None:
    need = sum((s["declared"] or 0) * RATE * WIDTH * s["channels"] for s in srcs.values()) * 2.2
    free = shutil.disk_usage(out).free
    if need + SPARE > free:
        raise ValueError(f"Not enough disk space: the export needs about {need / 1024**3:.1f} GB, {free / 1024**3:.1f} GB are free.")


def convert_sources(ff: str, srcs: dict, media: Path) -> None:
    """Every recording as a 48 kHz WAV; adds its path and its real length to srcs."""
    for i, s in enumerate(srcs.values(), 1):
        step(f"Converting recording {i} of {len(srcs)}: {s['name']}")
        s["wav"] = media / f"{i:02d}.wav"
        convert(ff, s["path"], s["wav"], s["channels"])
        params = wav_params(s["wav"])
        if not params:
            raise ValueError(f"Could not read the converted audio of {s['name']}.")
        s["frames"] = params[3]
        s["decoded"] = s["frames"] / RATE
