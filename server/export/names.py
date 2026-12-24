"""Times, names and texts as they appear in files, warnings and the cut list."""

from __future__ import annotations

import re


def hms(t: float, ms: bool = True) -> str:
    t = max(0.0, t)
    h, rem = divmod(t, 3600)
    m, s = divmod(rem, 60)
    return f"{int(h):02d}:{int(m):02d}:{s:06.3f}" if ms else f"{int(h):02d}:{int(m):02d}:{int(s):02d}"


def speaker_label(s: str | None) -> str | None:
    if not s:
        return None
    m = re.match(r"^SPEAKER_(\d+)$", s)
    return f"Speaker {int(m[1]) + 1}" if m else s


def safe(name: str) -> str:
    name = re.sub(r"\s*:\s*", " - ", name)
    name = re.sub(r'[\\/*?"<>|\x00-\x1f]+', "-", name)
    return re.sub(r"\s+", " ", name).strip(" .") or "Untitled"


def short(text: str, n: int = 60) -> str:
    text = " ".join((text or "").split())
    return text if len(text) <= n else text[: n - 1] + "…"
