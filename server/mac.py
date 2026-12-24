"""What only macOS can do: its folder dialog and showing a file in the Finder."""

from __future__ import annotations

import subprocess
from pathlib import Path

PROMPT = 'choose folder with prompt "Choose a folder with recordings"'
PLAIN = f"POSIX path of ({PROMPT})"
VIA_SYSTEM_EVENTS = f'tell application "System Events"\nactivate\nset f to {PROMPT}\nend tell\nreturn POSIX path of f'
CANCELLED = "-128"  # AppleScript's error number


def choose_folder() -> Path | None:
    """The folder picked in the Mac's own dialog, None if it was cancelled."""
    error = ""
    for script in (PLAIN, VIA_SYSTEM_EVENTS):
        r = subprocess.run(["osascript", "-e", script], capture_output=True, text=True, timeout=600)
        if r.returncode == 0:
            return Path(r.stdout.strip()).resolve()
        if CANCELLED in r.stderr:
            return None
        error = r.stderr.strip()
        print("Folder dialog failed:", error, flush=True)
    raise RuntimeError("Folder dialog failed: " + (error or "unknown error"))


def show_in_finder(p: Path) -> None:
    subprocess.run(["open", "-R", str(p)], timeout=20)
